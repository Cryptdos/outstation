#!/bin/sh
# Builds outstation-itch.zip for uploading to itch.io as an HTML game.
set -e
cd "$(dirname "$0")/.."
rm -f outstation-itch.zip
zip -qr outstation-itch.zip index.html css js fonts
echo "Created outstation-itch.zip ($(du -h outstation-itch.zip | cut -f1))"
