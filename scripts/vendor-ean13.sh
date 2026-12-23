#!/bin/sh
# Rebuild apps/bookshelf/vendor/ean13.js, the barcode reader for browsers without
# a built-in one. Usage: sh scripts/vendor-ean13.sh 0.23.0
set -e
version="${1:-0.23.0}"
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
cd "$tmp"
npm install --no-audit --no-fund "@zxing/library@$version" esbuild >/dev/null
for m in oned/EAN13Reader BinaryBitmap common/HybridBinarizer common/GlobalHistogramBinarizer RGBLuminanceSource DecodeHintType; do
  echo "export { default as ${m##*/} } from '@zxing/library/esm/core/$m.js';"
done > entry.js
npx esbuild entry.js --bundle --format=esm --minify --platform=browser --legal-comments=none \
  --banner:js="// @zxing/library $version (Apache-2.0, see ean13.LICENSE): only the EAN-13 reader. Do not edit; rebuild with scripts/vendor-ean13.sh." \
  --outfile="$root/apps/bookshelf/vendor/ean13.js"
