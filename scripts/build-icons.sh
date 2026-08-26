# Generate PNG icons from icon.svg using ImageMagick or similar.
# This script is referenced from README/IMPLEMENTATION_PLAN.
# Usage:
#   npm run icons:build
# Or directly:
#   ./scripts/build-icons.sh

#!/usr/bin/env bash
set -euo pipefail
SRC="$(dirname "$0")/../public/icons/icon.svg"
OUT="$(dirname "$0")/../public/icons"
for size in 16 32 48 128; do
  if command -v rsvg-convert >/dev/null 2>&1; then
    rsvg-convert -w "$size" -h "$size" "$SRC" -o "$OUT/icon-$size.png"
  elif command -v convert >/dev/null 2>&1; then
    convert -background none -resize "${size}x${size}" "$SRC" "$OUT/icon-$size.png"
  else
    echo "Neither rsvg-convert nor ImageMagick is installed. Skipping PNG generation." >&2
    exit 1
  fi
done
echo "Generated PNGs in $OUT"
