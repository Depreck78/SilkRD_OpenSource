#!/bin/bash
# Build macOS .icns icon from SVG
# Requires: macOS with sips and iconutil

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
SVG_PATH="$PROJECT_DIR/public/icon.svg"
BUILD_DIR="$PROJECT_DIR/build"
ICONSET_DIR="$BUILD_DIR/icon.iconset"

mkdir -p "$BUILD_DIR"
mkdir -p "$ICONSET_DIR"

# Use sips to convert SVG to PNG at various sizes
# sips cannot read SVG directly, so we use the qlmanage trick or a temporary PNG
# First, create a high-res PNG from the SVG using the built-in macOS tools

# Try using qlmanage to render the SVG
qlmanage -t -s 1024 -o "$BUILD_DIR" "$SVG_PATH" 2>/dev/null || true

# If qlmanage produced the file, rename it
if [ -f "$BUILD_DIR/icon.svg.png" ]; then
  MASTER_PNG="$BUILD_DIR/icon.svg.png"
else
  # Fallback: use sips to create from SVG (macOS 12+)
  sips -s format png -z 1024 1024 "$SVG_PATH" --out "$BUILD_DIR/master_icon.png" 2>/dev/null || true
  MASTER_PNG="$BUILD_DIR/master_icon.png"
fi

if [ ! -f "$MASTER_PNG" ]; then
  echo "Error: Could not convert SVG to PNG. Creating a simple fallback icon."
  # Create a simple 1024x1024 PNG using sips from the SVG
  # As a last resort, we'll just use a solid color icon
  python3 -c "
import struct, zlib

def create_png(width, height, color):
    def make_chunk(chunk_type, data):
        chunk = chunk_type + data
        return struct.pack('>I', len(data)) + chunk + struct.pack('>I', zlib.crc32(chunk) & 0xffffffff)

    header = b'\\x89PNG\\r\\n\\x1a\\n'
    ihdr = make_chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))

    raw = b''
    for y in range(height):
        raw += b'\\x00'
        for x in range(width):
            raw += bytes(color)

    idat = make_chunk(b'IDAT', zlib.compress(raw))
    iend = make_chunk(b'IEND', b'')
    return header + ihdr + idat + iend

with open('$BUILD_DIR/master_icon.png', 'wb') as f:
    f.write(create_png(1024, 1024, (16, 20, 24)))
"
  MASTER_PNG="$BUILD_DIR/master_icon.png"
fi

# Generate all required icon sizes
for SIZE in 16 32 64 128 256 512; do
  sips -z $SIZE $SIZE "$MASTER_PNG" --out "$ICONSET_DIR/icon_${SIZE}x${SIZE}.png" >/dev/null 2>&1
  DOUBLE=$((SIZE * 2))
  if [ $DOUBLE -le 1024 ]; then
    sips -z $DOUBLE $DOUBLE "$MASTER_PNG" --out "$ICONSET_DIR/icon_${SIZE}x${SIZE}@2x.png" >/dev/null 2>&1
  fi
done

# Also create the 512@2x (1024x1024)
cp "$MASTER_PNG" "$ICONSET_DIR/icon_512x512@2x.png"
sips -z 1024 1024 "$ICONSET_DIR/icon_512x512@2x.png" --out "$ICONSET_DIR/icon_512x512@2x.png" >/dev/null 2>&1

# Generate .icns
iconutil -c icns "$ICONSET_DIR" -o "$BUILD_DIR/icon.icns"

# Clean up
rm -rf "$ICONSET_DIR"
rm -f "$BUILD_DIR/icon.svg.png" "$BUILD_DIR/master_icon.png"

echo "✅ Icon generated at $BUILD_DIR/icon.icns"
