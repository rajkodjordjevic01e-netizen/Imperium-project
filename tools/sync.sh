#!/bin/bash
# Mirror the 2.0 working tree to the project files (the container disk is temporary) and keep a git bundle.
set -e
cd "$(dirname "$0")/.."
mkdir -p /mnt/project-files/imperium2 /mnt/project-files/imperium-wip
rsync -a --delete --exclude bin --exclude obj --exclude .git --exclude .godot --exclude build --exclude test-output --exclude preview ./ /mnt/project-files/imperium2/
git bundle create /tmp/imperium2.bundle --all >/dev/null 2>&1
cp /tmp/imperium2.bundle /mnt/project-files/imperium-wip/imperium2.bundle
echo synced $(git rev-parse --short HEAD)
