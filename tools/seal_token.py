#!/usr/bin/env python3
"""Seal a GitHub key for the website editor with the studio password.
Writes data/admin.key.json: the key encrypted (AES-GCM, PBKDF2 600k), never the key itself.
Nothing typed is shown; it publishes the sealed file. Run:  python3 tools/seal_token.py"""
import base64, getpass, hashlib, json, os, re, urllib.request
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GATE = 'ad577c72321ca121c220b638feab526423dd75964485d0d813c2ca7d497adc45'
token = getpass.getpass('GitHub key (paste, then Enter): ').strip()
# Nothing shows while pasting, so a key is easily pasted two or three times: keep one.
m = re.search(r'github_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59}|gh[a-z]_[A-Za-z0-9]{36}', token)
if not m: raise SystemExit('That does not look like a GitHub key - nothing written.')
token = m.group(0)
try:
    urllib.request.urlopen(urllib.request.Request('https://api.github.com/repos/gunnitynes/lykkja/contents/data/site.json',
        headers={'Authorization': f'Bearer {token}', 'User-Agent': 'seal-token'}), timeout=20)
except Exception as err:
    raise SystemExit(f'GitHub did not accept that key ({err}) - nothing written.')
print('GitHub accepts the key.')
pw = getpass.getpass('Studio password: ')
if hashlib.pbkdf2_hmac('sha256', pw.encode(), b'tinna-studio-v1', 200000).hex() != GATE:
    raise SystemExit('That is not the studio password - nothing written.')
salt, rounds, iv = 'tinna-edit-' + os.urandom(8).hex(), 600000, os.urandom(12)
key = hashlib.pbkdf2_hmac('sha256', pw.encode(), salt.encode(), rounds)
ct = AESGCM(key).encrypt(iv, token.encode(), None)
b = lambda x: base64.b64encode(x).decode()
json.dump({'salt': salt, 'rounds': rounds, 'iv': b(iv), 'ct': b(ct)}, open(os.path.join(ROOT, 'data', 'admin.key.json'), 'w'), indent=1)
print('Sealed into data/admin.key.json - publishing...')
import subprocess
subprocess.run(['git', '-C', ROOT, 'add', 'data/admin.key.json'], check=True)
subprocess.run(['git', '-C', ROOT, 'commit', '-q', '-m', 'Website editor: sealed saving key', '--', 'data/admin.key.json'], check=True)
subprocess.run(['git', '-C', ROOT, 'pull', '-q', '--rebase'], check=True)
subprocess.run(['git', '-C', ROOT, 'push', '-q'], check=True)
print('Done. In a minute or two, tinna.art/edit/ can save.')
