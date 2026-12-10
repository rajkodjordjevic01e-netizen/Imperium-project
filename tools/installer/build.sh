#!/bin/sh
# Build the Windows installer from the exported game (godot --export-release "Windows Desktop" build/windows/Imperium.exe).
# Needs NSIS (apt-get install nsis). Usage: tools/installer/build.sh 2.0.1 [out.exe]
set -e
V=${1:-2.0.1}; ROOT=$(cd "$(dirname "$0")/../.." && pwd); OUT=${2:-$ROOT/build/Imperium-$V-Setup.exe}
makensis -V2 -DVERSION="$V" -DSRC="$ROOT/build/windows" -DOUT="$OUT" "$ROOT/tools/installer/imperium.nsi"
echo "$OUT"
