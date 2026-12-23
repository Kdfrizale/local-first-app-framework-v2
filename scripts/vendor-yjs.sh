#!/bin/sh
# Rebuild framework/lib/vendor/yjs.js (only needed to upgrade Yjs). Usage: sh scripts/vendor-yjs.sh 13.6.33
set -e
version="${1:-13.6.33}"
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
cd "$tmp"
npm install --no-audit --no-fund "yjs@$version" esbuild >/dev/null
echo "export { Doc, applyUpdate, encodeStateAsUpdate, mergeUpdates, createRelativePositionFromTypeIndex, createAbsolutePositionFromRelativePosition } from 'yjs';" > entry.js
npx esbuild entry.js --bundle --format=esm --minify --platform=browser --legal-comments=none \
  --banner:js="// Yjs $version (MIT, see yjs.LICENSE), bundled with lib0. Do not edit; rebuild with scripts/vendor-yjs.sh." \
  --outfile="$root/framework/lib/vendor/yjs.js"
