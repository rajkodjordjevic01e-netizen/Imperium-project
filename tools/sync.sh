#!/bin/sh
# Mirror the working tree (including .git) to the persistent project folder.
set -e
SRC=/home/user/imperium
DST=/mnt/project-files/imperium
mkdir -p "$DST"
cd "$SRC" && tar --exclude=./test-output -cf - . | (cd "$DST" && tar -xf -)
echo "synced to $DST"
