// The website editor. Same password as the studio.
// Saving needs a GitHub key; the site keeps it only encrypted with her password
// (data/admin.key.json, made with tools/seal_token.py). Once opened, each computer remembers it.
const REPO = 'gunnitynes/lykkja', FILE = 'data/site.json', API = 'https://api.github.com';
const GATE = { salt: 'tinna-studio-v1', rounds: 200000, key: 'ad577c72321ca121c220b638feab526423dd75964485d0d813c2ca7d497adc45' };
const STORE = 'tinna.edit.token';
const $ = s => document.querySelector(s);
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64utf8 = s => { let bin = ''; enc.encode(s).forEach(b => bin += String.fromCharCode(b)); return btoa(bin); };

async function pbkdf2(pw, salt, rounds, bits = 256) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: rounds, hash: 'SHA-256' }, k, bits);
}
async function unseal(pw, sealed) {
  const raw = await pbkdf2(pw, sealed.salt, sealed.rounds);
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(sealed.iv) }, key, unb64(sealed.ct)));
}

// The key is pasted into a prompt that shows nothing, so it can end up in there more than once: keep one.
const oneKey = s => { const m = /github_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59}|gh[a-z]_[A-Za-z0-9]{36}/.exec(s || ''); return m ? m[0] : (s || '').trim() || null; };
let token = oneKey(localStorage.getItem(STORE));
const gh = (path, opts = {}) => fetch(API + path, {
  ...opts, cache: 'no-store',
  headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
});

function status(text, err = false, ms = 5000) {
  $('#status').innerHTML = text ? `<span class="${err ? 'err' : ''}"></span>` : '';
  if (text) $('#status span').textContent = text;
  clearTimeout(status.t);
  if (text && ms) status.t = setTimeout(() => status(''), ms);
}

// ---------------- the door ----------------
let fromDoor = false;
if (token) start();
else {
  const form = $('#gateForm'), input = $('#gatePw'), msg = $('#gateMsg');
  $('#gate').hidden = false; input.focus();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    msg.textContent = ''; form.classList.add('busy');
    try {
      if (hex(await pbkdf2(input.value, GATE.salt, GATE.rounds)) !== GATE.key) throw 'pw';
      const r = await fetch('../data/admin.key.json', { cache: 'no-store' });
      if (!r.ok) throw 'nokey';
      token = oneKey(await unseal(input.value, await r.json()));
      fromDoor = true;
      localStorage.setItem(STORE, token);
      $('#gate').hidden = true;
      start();
    } catch (err) {
      msg.textContent = err === 'pw' ? 'That’s not it — try again.'
        : err === 'nokey' ? 'Saving isn’t set up yet (no key on the site).' : 'Could not open the editor.';
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
      input.select();
    } finally { form.classList.remove('busy'); }
  });
}

// ---------------- the editor ----------------
let data = null, sha = null, patterns = [], dirty = false;
const RAV = 'https://www.ravelry.com/patterns/library/';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function load() {
  const [r, p] = await Promise.all([gh(`/repos/${REPO}/contents/${FILE}`), fetch(`../data/portfolio.json?t=${Date.now()}`)]);
  if (r.status === 401) throw 'auth';
  if (!r.ok) throw `load ${r.status}`;
  const j = await r.json();
  sha = j.sha;
  data = JSON.parse(dec.decode(unb64(j.content.replace(/\s/g, ''))));
  patterns = (await p.json()).patterns;
}

async function start() {
  $('#app').hidden = false;
  try { await load(); }
  catch (e) {
    if (e === 'auth') { localStorage.removeItem(STORE); status(fromDoor ? 'GitHub no longer accepts the saving key. Gunnar needs to make a new one.' : 'The saved key no longer works. Reload the page and enter the password again.', true, 0); return; }
    status('Could not load the website’s text. Check the internet connection and reload.', true, 0); return;
  }
  document.querySelectorAll('[data-f]').forEach(el => {
    el.value = data[el.dataset.f] || '';
    el.addEventListener('input', () => { data[el.dataset.f] = el.value; changed(); });
  });
  drawPicks(); drawPatterns();
}

function changed() { dirty = true; $('#save').disabled = false; }
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

function drawPicks() {
  data.heroPicks = data.heroPicks || [];
  const opts = [...patterns].sort((a, b) => a.title.localeCompare(b.title, 'is'));
  $('#picks').innerHTML = [0, 1, 2].map(i => {
    const cur = patterns.find(p => p.slug === data.heroPicks[i]) || patterns[i];
    return `<div class="pick"><img src="${esc(cur.img)}" alt="">
      <select data-i="${i}" aria-label="Photo ${i + 1}">${opts.map(p => `<option value="${esc(p.slug)}"${p === cur ? ' selected' : ''}>${esc(p.title)}</option>`).join('')}</select></div>`;
  }).join('');
  $('#picks').querySelectorAll('select').forEach(s => s.onchange = () => {
    const picks = [0, 1, 2].map(i => $(`#picks select[data-i="${i}"]`).value);
    data.heroPicks = picks; changed(); drawPicks();
  });
}

function drawPatterns() {
  const hidden = new Set(data.hidden = data.hidden || []);
  $('#pats').innerHTML = patterns.map(p => `<button class="pat${hidden.has(p.slug) ? ' off' : ''}" data-s="${esc(p.slug)}" title="${hidden.has(p.slug) ? 'Show on the website' : 'Hide from the website'}">
    <img src="${esc(p.img)}" alt="" loading="lazy"><span>${esc(p.title)}</span></button>`).join('');
  $('#pats').querySelectorAll('.pat').forEach(b => b.onclick = () => {
    const s = b.dataset.s;
    data.hidden = hidden.has(s) ? data.hidden.filter(x => x !== s) : [...data.hidden, s];
    changed(); drawPatterns();
  });
}

$('#save').onclick = async () => {
  const btn = $('#save'); btn.disabled = true; btn.textContent = 'Saving…';
  const body = s => JSON.stringify({ message: 'Website text edited', content: b64utf8(JSON.stringify(data, null, 1) + '\n'), sha: s });
  try {
    let r = await gh(`/repos/${REPO}/contents/${FILE}`, { method: 'PUT', body: body(sha) });
    if (r.status === 409 || r.status === 422) { // changed elsewhere: take the newest version's id and save over it
      const cur = await (await gh(`/repos/${REPO}/contents/${FILE}`)).json();
      r = await gh(`/repos/${REPO}/contents/${FILE}`, { method: 'PUT', body: body(cur.sha) });
    }
    if (!r.ok) throw r.status;
    sha = (await r.json()).content.sha; dirty = false;
    status('Saved. The website shows it in about a minute.');
  } catch (e) {
    btn.disabled = false;
    status(e === 401 ? 'The saving key has expired — ask Gunnar for a new one.' : 'Could not save. Check the internet connection and try again.', true, 0);
  } finally { btn.textContent = 'Save to website'; }
};

$('#refresh').onclick = async () => {
  const b = $('#refresh'); b.disabled = true;
  const r = await gh(`/repos/${REPO}/actions/workflows/refresh.yml/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) }).catch(() => null);
  $('#refreshMsg').textContent = r && r.ok ? 'Checking now. New patterns show on the website within a few minutes.' : 'Could not start the check. Try again later.';
  setTimeout(() => { b.disabled = false; }, 60000);
};

$('#forget').onclick = () => { localStorage.removeItem(STORE); location.reload(); };
