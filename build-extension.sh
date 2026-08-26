#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUTPUT_DIR="$ROOT_DIR/circledrop-chrome"
STAGING_DIR="$ROOT_DIR/.circledrop-chrome.tmp"
WXT_OUTPUT="$ROOT_DIR/.output/chrome-mv3"

cd "$ROOT_DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is not installed. Install Node.js 20 or newer." >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm is not installed." >&2
  exit 1
fi

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js 20 or newer is required. Current: $(node --version)" >&2
  exit 1
fi

if [ ! -d "$ROOT_DIR/node_modules" ]; then
  echo "Installing dependencies..."
  if [ -f "$ROOT_DIR/package-lock.json" ]; then
    npm ci
  else
    npm install
  fi
fi

echo "Building CircleDrop..."
npm run build

if [ ! -f "$WXT_OUTPUT/manifest.json" ]; then
  echo "Error: build finished without manifest.json." >&2
  exit 1
fi

rm -rf "$STAGING_DIR"
mkdir -p "$STAGING_DIR"
cp -R "$WXT_OUTPUT/." "$STAGING_DIR/"

# Chrome on macOS can occasionally reject otherwise-valid text files when
# copied with quarantine/provenance metadata. Remove all extended attributes.
if command -v xattr >/dev/null 2>&1; then
  xattr -cr "$STAGING_DIR"
fi

# Normalize every manifest/JS file to strict UTF-8 and fail before publishing
# the folder if any text asset is malformed.
STAGING_DIR="$STAGING_DIR" node <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const { TextDecoder } = require("node:util");

const root = process.env.STAGING_DIR;
const decoder = new TextDecoder("utf-8", { fatal: true });

function visit(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      visit(file);
    } else if (/\.(?:js|json|svg)$/.test(entry.name)) {
      const bytes = fs.readFileSync(file);
      const text = decoder.decode(bytes).replace(/^\uFEFF/, "");
      fs.writeFileSync(file, text, { encoding: "utf8" });
    }
  }
}

visit(root);
NODE

# Chrome's extension loader rejects Unicode noncharacters (notably U+FFFF
# emitted by Dexie) and misleadingly reports "isn't UTF-8 encoded". The
# production bundle must therefore be ASCII-only, with Unicode escaped.
STAGING_DIR="$STAGING_DIR" node <<'NODE'
const fs = require("node:fs");
const path = require("node:path");

const root = process.env.STAGING_DIR;
function visit(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) visit(file);
    else if (entry.name.endsWith(".js")) {
      const bytes = fs.readFileSync(file);
      for (const byte of bytes) {
        if (byte > 0x7f) {
          throw new Error(`Non-ASCII byte remains in JavaScript bundle: ${file}`);
        }
      }
    }
  }
}
visit(root);
NODE

# Source maps are unnecessary for an unpacked production install.
find "$STAGING_DIR" -type f -name '*.map' -delete
find "$STAGING_DIR" -type f -name '*.js' -exec sed -i.bak '/^\/\/# sourceMappingURL=/d' {} \;
find "$STAGING_DIR" -type f -name '*.bak' -delete

node --check "$STAGING_DIR/background.js"
node --check "$STAGING_DIR/content-scripts/instagram.js"

rm -rf "$OUTPUT_DIR"
mv "$STAGING_DIR" "$OUTPUT_DIR"
if command -v xattr >/dev/null 2>&1; then
  xattr -cr "$OUTPUT_DIR"
fi

echo
echo "Build successful."
echo "Chrome extension folder:"
echo "$OUTPUT_DIR"
echo
echo "Install:"
echo "1. Open chrome://extensions"
echo "2. Enable Developer mode"
echo "3. Click Load unpacked"
echo "4. Select: $OUTPUT_DIR"

if [ "${1:-}" = "--zip" ]; then
  if ! command -v zip >/dev/null 2>&1; then
    echo "Error: zip is required for --zip." >&2
    exit 1
  fi
  VERSION="$(node -p 'require("./package.json").version')"
  ZIP_PATH="$ROOT_DIR/circledrop-chrome-v${VERSION}.zip"
  rm -f "$ZIP_PATH"
  (
    cd "$OUTPUT_DIR"
    zip -r "$ZIP_PATH" .
  )
  echo
  echo "Zip archive:"
  echo "$ZIP_PATH"
fi
