import { describe, expect, it } from "vitest";
import {
  FollowerImportError,
  extractFromGrid,
  parseDelimited,
  parseFollowerImportBytes,
} from "@/storage/followerImport";

describe("parseDelimited", () => {
  it("parses RFC 4180 quotes and commas", () => {
    expect(parseDelimited('username,note\r\n"user,name","a ""quote"""\n')).toEqual([
      ["username", "note"],
      ["user,name", 'a "quote"'],
    ]);
  });

  it("detects tabs and semicolons", () => {
    expect(parseDelimited("username\talice\n")).toEqual([["username", "alice"]]);
    expect(parseDelimited("username;alice\n")).toEqual([["username", "alice"]]);
  });
});

describe("extractFromGrid", () => {
  it("reads a username column and skips following rows", () => {
    const usernames = extractFromGrid([
      ["username", "relation"],
      ["alice", "followers"],
      ["bob", "following"],
      ["carol", "followers"],
    ]);
    expect(usernames).toEqual(["alice", "carol"]);
  });

  it("reads following rows when asked for following", () => {
    const usernames = extractFromGrid(
      [
        ["username", "relation"],
        ["alice", "followers"],
        ["bob", "following"],
        ["carol", "followers"],
      ],
      "following",
    );
    expect(usernames).toEqual(["bob"]);
  });

  it("extracts usernames from profile URLs", () => {
    const usernames = extractFromGrid([
      ["profile_url"],
      ["https://www.instagram.com/alice/"],
      ["https://www.instagram.com/bob"],
    ]);
    expect(usernames).toEqual(["alice", "bob"]);
  });

  it("treats a headerless column of usernames as the list", () => {
    expect(extractFromGrid([["alice"], ["@Bob"], ["carol.ig"]])).toEqual([
      "alice",
      "bob",
      "carol.ig",
    ]);
  });

  it("ignores non-username score tables", () => {
    expect(
      extractFromGrid([
        ["Full Name", "Points"],
        ["Alice Smith", "1"],
      ]),
    ).toEqual([]);
  });
});

describe("parseFollowerImportBytes", () => {
  it("imports CircleDrop snapshot CSV followers only", async () => {
    const csv = [
      "username,profile_url,relation,full_name",
      "alice,https://www.instagram.com/alice/,followers,",
      "bob,https://www.instagram.com/bob/,following,Bob",
      "carol,https://www.instagram.com/carol/,followers,",
      "",
    ].join("\r\n");
    const result = await parseFollowerImportBytes(encode(csv), "circledrop.csv");
    expect(result.format).toBe("csv");
    expect(result.usernames).toEqual(["alice", "carol"]);
  });

  it("imports CircleDrop snapshot CSV following only", async () => {
    const csv = [
      "username,profile_url,relation,full_name",
      "alice,https://www.instagram.com/alice/,followers,",
      "bob,https://www.instagram.com/bob/,following,Bob",
      "carol,https://www.instagram.com/carol/,followers,",
      "",
    ].join("\r\n");
    const result = await parseFollowerImportBytes(encode(csv), "circledrop.csv", "following");
    expect(result.usernames).toEqual(["bob"]);
  });

  it("imports an HTML table exported as Excel", async () => {
    const html = `<table><tr><th>username</th></tr><tr><td>alice</td></tr><tr><td>@bob</td></tr></table>`;
    const result = await parseFollowerImportBytes(encode(html), "list.xls");
    expect(result.format).toBe("html");
    expect(result.usernames).toEqual(["alice", "bob"]);
  });

  it("imports an xlsx worksheet with inline strings", async () => {
    const xlsx = buildStoredXlsx({
      "xl/worksheets/sheet1.xml": `<?xml version="1.0"?>
        <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
          <sheetData>
            <row r="1">
              <c r="A1" t="inlineStr"><is><t>username</t></is></c>
            </row>
            <row r="2">
              <c r="A2" t="inlineStr"><is><t>alice</t></is></c>
            </row>
            <row r="3">
              <c r="A3" t="inlineStr"><is><t>@bob</t></is></c>
            </row>
          </sheetData>
        </worksheet>`,
    });
    const result = await parseFollowerImportBytes(xlsx, "old-followers.xlsx");
    expect(result.format).toBe("xlsx");
    expect(result.usernames).toEqual(["alice", "bob"]);
  });

  it("imports shared-string xlsx cells", async () => {
    const xlsx = buildStoredXlsx({
      "xl/sharedStrings.xml": `<?xml version="1.0"?>
        <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
          <si><t>username</t></si>
          <si><t>dana</t></si>
        </sst>`,
      "xl/worksheets/sheet1.xml": `<?xml version="1.0"?>
        <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
          <sheetData>
            <row r="1"><c r="A1" t="s"><v>0</v></c></row>
            <row r="2"><c r="A2" t="s"><v>1</v></c></row>
          </sheetData>
        </worksheet>`,
    });
    const result = await parseFollowerImportBytes(xlsx, "shared.xlsx");
    expect(result.usernames).toEqual(["dana"]);
  });

  it("rejects empty and username-less files", async () => {
    await expect(parseFollowerImportBytes(encode(""), "empty.csv")).rejects.toBeInstanceOf(
      FollowerImportError,
    );
    await expect(
      parseFollowerImportBytes(encode("Full Name,Points\nAlice Smith,1\n"), "scores.csv"),
    ).rejects.toThrow(/No Instagram usernames/);
  });

  it("rejects OLE .xls files", async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(parseFollowerImportBytes(ole, "legacy.xls")).rejects.toThrow(/xlsx or CSV/i);
  });
});

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function buildStoredXlsx(files: Record<string, string>): Uint8Array {
  const chunks: { name: string; data: Uint8Array; offset: number }[] = [];
  const parts: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = encode(content);
    const crc = crc32(data);
    const nameBytes = encode(name);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, data.length, true);
    view.setUint32(22, data.length, true);
    view.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    chunks.push({ name, data, offset });
    parts.push(local);
    offset += local.length;
  }
  const centralParts: Uint8Array[] = [];
  let centralSize = 0;
  for (const chunk of chunks) {
    const nameBytes = encode(chunk.name);
    const header = new Uint8Array(46 + nameBytes.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint32(16, crc32(chunk.data), true);
    view.setUint32(20, chunk.data.length, true);
    view.setUint32(24, chunk.data.length, true);
    view.setUint16(28, nameBytes.length, true);
    view.setUint32(42, chunk.offset, true);
    header.set(nameBytes, 46);
    centralParts.push(header);
    centralSize += header.length;
  }
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, chunks.length, true);
  eocdView.setUint16(10, chunks.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);
  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

function crc32(data: Uint8Array): number {
  let crc = ~0;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i]!;
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return ~crc >>> 0;
}
