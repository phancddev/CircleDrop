import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public/icons/icon.svg");
const outDir = path.join(root, "public/icons");
const svg = await readFile(source);

await Promise.all(
  [16, 32, 48, 128].map((size) =>
    sharp(svg).resize(size, size).png().toFile(path.join(outDir, `icon-${size}.png`)),
  ),
);
