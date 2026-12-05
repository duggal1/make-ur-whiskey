#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p dist
cp index.html app.webmanifest mark.svg dist/
cp -R src vendor dist/
# Publish only runtime assets, not repository metadata or local server scripts.
