import type { Relation } from "@domain/types";
import { isValidUsername, normalizeUsername, usernameFromProfileUrl } from "@domain/normalize";

export class FollowerImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FollowerImportError";
  }
}

export interface FollowerImportResult {
  usernames: string[];
  skipped: number;
  format: "csv" | "xlsx" | "html";
  label: string;
}

const USERNAME_HEADERS = new Set([
  "username",
  "user",
  "user_name",
  "user name",
  "handle",
  "account",
  "account_name",
  "follower",
  "followers",
  "instagram",
  "ig",
  "ig_username",
  "profile",
]);

const URL_HEADERS = new Set(["profile_url", "profile url", "url", "link", "profile_link", "href"]);
const RELATION_HEADERS = new Set(["relation", "type", "list", "kind"]);
const FOLLOWER_RELATIONS = new Set(["", "followers", "follower", "followed_by", "followed by"]);
const FOLLOWING_RELATIONS = new Set(["following", "follows", "follow", "following_list"]);
const HEADER_NOISE = new Set([
  "name",
  "full",
  "fullname",
  "full_name",
  "score",
  "points",
  "count",
  "id",
  "date",
  "email",
  "phone",
  "status",
  "note",
  "notes",
  "rank",
  "index",
  "number",
  "n",
  "yes",
  "no",
  "true",
  "false",
  "value",
  "total",
  "percent",
  "ratio",
  "title",
  "label",
  "text",
  "description",
]);

export async function parseFollowerImportFile(
  file: File,
  relation: Relation = "followers",
): Promise<FollowerImportResult> {
  const label = file.name || "import";
  const bytes = new Uint8Array(await file.arrayBuffer());
  return parseFollowerImportBytes(bytes, label, relation);
}

export async function parseFollowerImportBytes(
  bytes: Uint8Array,
  label: string,
  relation: Relation = "followers",
): Promise<FollowerImportResult> {
  if (bytes.byteLength === 0) {
    throw new FollowerImportError("That file is empty.");
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const usernames = await parseXlsxUsernames(bytes, relation);
    return finalize(usernames, label, "xlsx");
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new FollowerImportError(
      "Old .xls files are not supported. Save as .xlsx or CSV and try again.",
    );
  }
  const text = decodeText(bytes);
  const trimmed = text.trimStart();
  if (/<html|<table/i.test(trimmed.slice(0, 512))) {
    return finalize(extractFromGrid(htmlTableToGrid(text), relation), label, "html");
  }
  return finalize(extractFromGrid(parseDelimited(text), relation), label, "csv");
}

function finalize(
  usernames: string[],
  label: string,
  format: FollowerImportResult["format"],
): FollowerImportResult {
  const unique = uniqueUsernames(usernames);
  if (unique.length === 0) {
    throw new FollowerImportError("No Instagram usernames found in that file.");
  }
  return {
    usernames: unique,
    skipped: Math.max(0, usernames.length - unique.length),
    format,
    label,
  };
}

export function parseDelimited(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const firstLine = source.split("\n").find((line) => line.trim().length > 0) ?? "";
  const delimiter = detectDelimiter(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = "";
      continue;
    }
    if (ch === "\n") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      continue;
    }
    field += ch;
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

export function extractFromGrid(grid: string[][], relation: Relation = "followers"): string[] {
  if (grid.length === 0) return [];
  const header = grid[0]!.map((cell) => cell.trim().toLowerCase());
  const usernameCol = findHeaderIndex(header, USERNAME_HEADERS);
  const urlCol = findHeaderIndex(header, URL_HEADERS);
  const relationCol = findHeaderIndex(header, RELATION_HEADERS);
  const namedHeader = usernameCol >= 0 || urlCol >= 0 || relationCol >= 0;
  const firstRowIsNoise =
    header.some((cell) => cell.trim() !== "") && header.every((cell) => !usernameFromCell(cell));
  const hasHeader = namedHeader || firstRowIsNoise;

  const rows = hasHeader ? grid.slice(1) : grid;
  const collected: string[] = [];

  if (namedHeader) {
    for (const row of rows) {
      if (relationCol >= 0 && !isMatchingRelation(row[relationCol] ?? "", relation)) continue;
      const fromName = usernameCol >= 0 ? usernameFromCell(row[usernameCol] ?? "") : "";
      const fromUrl = urlCol >= 0 ? usernameFromProfileUrl(row[urlCol] ?? "") : "";
      const username = fromName || fromUrl;
      if (username) collected.push(username);
    }
    if (collected.length > 0) return collected;
  }

  const columnScores = scoreUsernameColumns(rows);
  const bestCol = columnScores.find((col) => col.ratio >= 0.5 && col.hits >= 1);
  if (!bestCol) return collected;
  for (const row of rows) {
    const username = usernameFromCell(row[bestCol.index] ?? "");
    if (username) collected.push(username);
  }
  return collected;
}

function detectDelimiter(line: string): string {
  const counts = {
    ",": countUnquoted(line, ","),
    ";": countUnquoted(line, ";"),
    "\t": countUnquoted(line, "\t"),
  };
  if (counts["\t"] > 0 && counts["\t"] >= counts[","] && counts["\t"] >= counts[";"]) return "\t";
  if (counts[";"] > counts[","]) return ";";
  return ",";
}

function countUnquoted(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && ch === delimiter) count += 1;
  }
  return count;
}

function findHeaderIndex(header: string[], aliases: Set<string>): number {
  return header.findIndex((cell) => aliases.has(cell));
}

function isMatchingRelation(value: string, relation: Relation): boolean {
  const normalized = value.trim().toLowerCase();
  if (relation === "following") return FOLLOWING_RELATIONS.has(normalized);
  return FOLLOWER_RELATIONS.has(normalized);
}

function looksLikeProfileUrl(value: string): boolean {
  return /instagram\.com/i.test(value) || value.startsWith("http://") || value.startsWith("https://") || value.startsWith("/");
}

function usernameFromCell(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (looksLikeProfileUrl(trimmed)) {
    const fromUrl = usernameFromProfileUrl(trimmed);
    if (fromUrl) return fromUrl;
  }
  const normalized = normalizeUsername(trimmed);
  if (!isValidUsername(normalized)) return "";
  if (HEADER_NOISE.has(normalized)) return "";
  if (!/[a-z]/.test(normalized)) return "";
  return normalized;
}

function scoreUsernameColumns(
  rows: string[][],
): { index: number; ratio: number; hits: number }[] {
  let width = 0;
  for (const row of rows) width = Math.max(width, row.length);
  const scores: { index: number; ratio: number; hits: number }[] = [];
  for (let index = 0; index < width; index++) {
    let hits = 0;
    let filled = 0;
    for (const row of rows) {
      const cell = (row[index] ?? "").trim();
      if (!cell) continue;
      filled += 1;
      if (usernameFromCell(cell)) hits += 1;
    }
    scores.push({ index, ratio: filled === 0 ? 0 : hits / filled, hits });
  }
  return scores.sort((a, b) => b.ratio - a.ratio || b.hits - a.hits);
}

function uniqueUsernames(usernames: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const username of usernames) {
    if (!username || seen.has(username)) continue;
    seen.add(username);
    result.push(username);
  }
  return result;
}

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

function htmlTableToGrid(html: string): string[][] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const tables = Array.from(doc.querySelectorAll("table"));
  const grid: string[][] = [];
  for (const table of tables) {
    for (const tr of Array.from(table.querySelectorAll("tr"))) {
      const cells = Array.from(tr.querySelectorAll("th,td")).map((cell) => cell.textContent ?? "");
      if (cells.some((cell) => cell.trim() !== "")) grid.push(cells);
    }
  }
  return grid;
}

async function parseXlsxUsernames(bytes: Uint8Array, relation: Relation): Promise<string[]> {
  const files = await unzip(bytes);
  const sharedStrings = parseSharedStrings(findXml(files, /xl\/sharedStrings\.xml$/i));
  const sheetNames = [...files.keys()]
    .filter((name) => /xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort();
  if (sheetNames.length === 0) {
    throw new FollowerImportError("That spreadsheet has no worksheets.");
  }
  const collected: string[] = [];
  for (const name of sheetNames) {
    const xml = files.get(name);
    if (!xml) continue;
    const grid = sheetToGrid(decodeText(xml), sharedStrings);
    collected.push(...extractFromGrid(grid, relation));
  }
  return collected;
}

function findXml(files: Map<string, Uint8Array>, pattern: RegExp): string | null {
  for (const [name, data] of files) {
    if (pattern.test(name)) return decodeText(data);
  }
  return null;
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) return [];
  const values: string[] = [];
  for (const si of elementsByLocalName(doc, "si")) {
    const parts = elementsByLocalName(si, "t").map((node) => node.textContent ?? "");
    values.push(parts.join(""));
  }
  return values;
}

function sheetToGrid(xml: string, sharedStrings: string[]): string[][] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) return [];
  const rows = new Map<number, Map<number, string>>();
  let maxCol = 0;
  let maxRow = 0;
  for (const cell of elementsByLocalName(doc, "c")) {
    const ref = cell.getAttribute("r") ?? "";
    const { row, col } = cellRef(ref);
    const value = cellValue(cell, sharedStrings);
    if (!value) continue;
    const rowMap = rows.get(row) ?? new Map<number, string>();
    rowMap.set(col, value);
    rows.set(row, rowMap);
    maxCol = Math.max(maxCol, col);
    maxRow = Math.max(maxRow, row);
  }
  const grid: string[][] = [];
  for (let r = 1; r <= maxRow; r++) {
    const rowMap = rows.get(r);
    if (!rowMap) continue;
    const line: string[] = [];
    for (let c = 0; c <= maxCol; c++) line.push(rowMap.get(c) ?? "");
    if (line.some((cell) => cell.trim() !== "")) grid.push(line);
  }
  return grid;
}

function cellValue(cell: Element, sharedStrings: string[]): string {
  const type = cell.getAttribute("t") ?? "";
  if (type === "inlineStr") {
    return elementsByLocalName(cell, "t")
      .map((node) => node.textContent ?? "")
      .join("");
  }
  const raw = elementsByLocalName(cell, "v")[0]?.textContent ?? "";
  if (type === "s") {
    const index = Number.parseInt(raw, 10);
    return Number.isFinite(index) ? (sharedStrings[index] ?? "") : "";
  }
  return raw;
}

function cellRef(ref: string): { row: number; col: number } {
  const match = ref.toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!match) return { row: 1, col: 0 };
  let col = 0;
  for (const ch of match[1]!) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { row: Number.parseInt(match[2]!, 10), col: col - 1 };
}

function elementsByLocalName(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagName("*")).filter((el) => el.localName === localName);
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

async function unzip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes, view);
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      throw new FollowerImportError("That spreadsheet is not a valid .xlsx file.");
    }
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOff = view.getUint32(offset + 42, true);
    const name = decodeText(bytes.subarray(offset + 46, offset + 46 + nameLen)).replace(/\\/g, "/");
    const localNameLen = view.getUint16(localOff + 26, true);
    const localExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? compressed.slice() : await inflateRaw(compressed);
    files.set(name, data);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function findEocd(bytes: Uint8Array, view: DataView): number {
  const min = Math.max(0, bytes.byteLength - 22 - 0xffff);
  for (let i = bytes.byteLength - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  throw new FollowerImportError("That spreadsheet is not a valid .xlsx file.");
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new FollowerImportError("This browser cannot read compressed Excel files. Use CSV instead.");
  }
  const stream = new Blob([toArrayBuffer(data)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
