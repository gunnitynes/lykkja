// Tinna — the ideas box: from the phone to the computer without a file.
// Each idea kept on the phone is locked with her studio password (AES-GCM, the
// key made from the password with PBKDF2) and put in a box: the 'ideas' branch
// of the site's repository, which the website never shows (Pages is built from
// main). The computer's studio looks in the box while it is open, takes out
// what is new, unlocks it and adds it to its Sketchbook. Nobody without the
// password can read what is in the box.
//
// Each device is opened once with the password: that unseals the site's
// saving key (data/admin.key.json, the same one the website editor uses) and
// makes the box key. Neither the password nor anything made from it leaves
// the device; both are kept in this browser like the editor's key is.

const REPO = 'gunnitynes/lykkja', BRANCH = 'ideas', DIR = 'box', API = 'https://api.github.com';
const GATE = { salt: 'tinna-studio-v1', rounds: 200000, key: 'ad577c72321ca121c220b638feab526423dd75964485d0d813c2ca7d497adc45' };
const BOX = { salt: 'tinna-ideas-v1', rounds: 200000 };
const TOKEN = 'tinna.edit.token', BOXKEY = 'tinna.box.key', SENT = 'tinna.box.sent';
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = s => Uint8Array.from(s.match(/../g), h => parseInt(h, 16));
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
const oneKey = s => { const m = /github_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59}|gh[a-z]_[A-Za-z0-9]{36}/.exec(s || ''); return m ? m[0] : (s || '').trim() || null; };

async function pbkdf2(pw, salt, rounds) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: rounds, hash: 'SHA-256' }, k, 256);
}
const aes = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

export function initLink({ seeds, onIdeas }) {
  const token = () => oneKey(localStorage.getItem(TOKEN));
  const ready = () => !!(token() && localStorage.getItem(BOXKEY));
  const gh = (path, opts = {}) => fetch(API + path, {
    ...opts, cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token()}`, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  const fail = r => { throw new Error(r.status === 401 ? 'key' : r.status === 403 || r.status === 429 ? 'busy' : 'offline'); };

  // once on each device: the password opens the saving key and makes the box key
  async function unlock(pw) {
    if (hex(await pbkdf2(pw, GATE.salt, GATE.rounds)) !== GATE.key) throw new Error('pw');
    if (!token()) {
      const r = await fetch(new URL('../../data/admin.key.json', import.meta.url), { cache: 'no-store' }).catch(() => null);
      if (!r?.ok) throw new Error('offline');
      const s = await r.json();
      const key = await crypto.subtle.importKey('raw', await pbkdf2(pw, s.salt, s.rounds), 'AES-GCM', false, ['decrypt']);
      localStorage.setItem(TOKEN, oneKey(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv) }, key, unb64(s.ct)))));
    }
    localStorage.setItem(BOXKEY, hex(await pbkdf2(pw, BOX.salt, BOX.rounds)));
  }
  async function lock(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), k = await aes(unhex(localStorage.getItem(BOXKEY)));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(JSON.stringify(obj))));
    return { v: 1, iv: b64(iv), ct: b64(ct) };
  }
  async function unlockIdea(box) {
    const k = await aes(unhex(localStorage.getItem(BOXKEY)));
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, k, unb64(box.ct))));
  }

  // the box (a branch of its own), made the first time it is needed
  let branchOk = false;
  async function ensureBranch() {
    if (branchOk) return;
    let r = await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
    if (r.status === 404) {
      const m = await gh(`/repos/${REPO}/git/ref/heads/main`); if (!m.ok) fail(m);
      r = await gh(`/repos/${REPO}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha: (await m.json()).object.sha }) });
      if (!r.ok && r.status !== 422) fail(r);
    } else if (!r.ok) fail(r);
    branchOk = true;
  }
  const sent = () => new Set(JSON.parse(localStorage.getItem(SENT) || '[]'));
  const markSent = id => { const s = sent(); s.add(id); localStorage.setItem(SENT, JSON.stringify([...s].slice(-500))); };

  // ----- the phone: put ideas in the box
  let putting = null;
  async function send({ only = null } = {}) {
    if (!ready()) throw new Error('locked');
    if (putting) await putting.catch(() => {});
    putting = (async () => {
      await ensureBranch();
      const done = sent();
      let list = (await seeds.all()).filter(s => !done.has(s.id));
      if (only) list = list.filter(s => only.includes(s.id));
      let n = 0;
      for (const s of list) {
        const body = JSON.stringify({ message: 'An idea from the phone', branch: BRANCH, content: b64(enc.encode(JSON.stringify(await lock(s)))) });
        const r = await gh(`/repos/${REPO}/contents/${DIR}/${encodeURIComponent(s.id)}.json`, { method: 'PUT', body });
        if (!r.ok && r.status !== 422) fail(r);          // 422: it is in the box already
        markSent(s.id); n++;
      }
      return n;
    })();
    try { return await putting; } finally { putting = null; }
  }

  // ----- the computer: take new ideas out of the box
  let taking = null;
  async function take() {
    if (!ready()) throw new Error('locked');
    if (taking) return taking;
    taking = (async () => {
      const r = await gh(`/repos/${REPO}/contents/${DIR}?ref=${BRANCH}`);
      if (r.status === 404) return 0;                   // no box yet, or empty
      if (!r.ok) fail(r);
      const files = (await r.json()).filter(f => f.type === 'file' && f.name.endsWith('.json'));
      const have = new Set((await seeds.all()).map(s => s.id));
      let n = 0;
      for (const f of files) {
        const id = decodeURIComponent(f.name.slice(0, -5));
        if (!have.has(id)) {
          const g = await gh(`/repos/${REPO}/contents/${DIR}/${encodeURIComponent(f.name)}?ref=${BRANCH}`);
          if (!g.ok) continue;
          const j = await g.json();
          const raw = j.content;
          const text = raw ? dec.decode(unb64(raw)) : await (await gh(`/repos/${REPO}/git/blobs/${f.sha}`, { headers: { Accept: 'application/vnd.github.raw+json' } })).text();
          let s; try { s = await unlockIdea(JSON.parse(text)); } catch { continue; }   // another password: left in the box
          if (!s?.id || !s.thumb || !s.photo) continue;
          await seeds.put(s); n++;
        }
        // taken: out of the box
        await gh(`/repos/${REPO}/contents/${DIR}/${encodeURIComponent(f.name)}`, { method: 'DELETE', body: JSON.stringify({ message: 'Idea taken by the computer', sha: f.sha, branch: BRANCH }) });
      }
      return n;
    })();
    try { return await taking; } finally { taking = null; }
  }

  // the computer looks in the box by itself while the studio is open
  const computer = !matchMedia('(pointer: coarse)').matches;
  async function look() {
    if (!computer || !ready() || document.hidden || navigator.onLine === false) return;
    try { const n = await take(); if (n) onIdeas(n); } catch { /* next time */ }
  }
  if (computer) {
    setTimeout(look, 2500);
    setInterval(look, 45000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
  }

  return { ready, unlock, send, take, look, computer, unsent: async () => { const d = sent(); return (await seeds.all()).filter(s => !d.has(s.id)).length; } };
}
