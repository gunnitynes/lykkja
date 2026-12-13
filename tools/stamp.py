#!/usr/bin/env python3
"""Write the offline file list and a version (hash of the app's files) into sw.js.
Run before every publish, or installed copies won't pick up the change."""
import hashlib, json, os, re
root = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'studio')
os.chdir(root)
files = ['index.html', 'manifest.webmanifest']
for d in ('css', 'js', 'fonts', 'icons'):
    for dp, _, fs in os.walk(d):
        files += sorted(os.path.join(dp, f) for f in fs if not f.startswith('.'))
h = hashlib.sha256()
for f in files:
    h.update(f.encode()); h.update(open(f, 'rb').read())
version = h.hexdigest()[:12]
sw = open('sw.js').read()
sw = re.sub(r"const VERSION = '.*?';", f"const VERSION = '{version}';", sw)
sw = re.sub(r"const FILES = \[.*?\];", 'const FILES = ' + json.dumps(['./'] + files) + ';', sw, flags=re.S)
open('sw.js', 'w').write(sw)
print('sw.js version', version, '-', len(files), 'files')
