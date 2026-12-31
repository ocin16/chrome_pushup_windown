#!/bin/sh
# Copies the shared workout code into the extension and packs it.
set -e
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist && cp -R extension dist/rep-counter-extension
cp -R app.js counter.js style.css vendor dist/rep-counter-extension/
python3 - <<'P'
import re
room=re.search(r'<svg id="room".*?</svg>',open('index.html').read(),re.S).group(0)
p='dist/rep-counter-extension/workout.html'; s=open(p).read(); assert '<!--ROOM-->' in s
open(p,'w').write(s.replace('<!--ROOM-->',room))
P
cd dist && python3 -m zipfile -c rep-counter-extension.zip rep-counter-extension
