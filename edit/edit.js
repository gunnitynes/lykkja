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
  drawPicks(); drawSingles(); drawPatterns();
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

// The wide photo above the videos and the one beside About. The same first choices as in site.js.
function drawSingles() {
  const shape = p => p.big ? p.big[1] / p.big[2] : 0;
  const all = patterns.filter(p => p.big).sort((a, b) => a.title.localeCompare(b.title, 'is'));
  $('#singles').innerHTML = [['widePick', 'terrazzo-afghan', 'Wide photo', p => shape(p) > 1.3], ['aboutPick', 'islands-cal', 'Photo beside About', p => shape(p) < 1.1]].map(([k, first, label, fits]) => {
    const list = all.filter(fits), cur = list.find(p => p.slug === (data[k] || first)) || list[0];
    if (!cur) return '';
    return `<div class="pick"><img src="${esc(cur.img)}" alt="">
      <select data-k="${k}" aria-label="${label}">${list.map(p => `<option value="${esc(p.slug)}"${p === cur ? ' selected' : ''}>${esc(p.title)}</option>`).join('')}</select></div>`;
  }).join('');
  $('#singles').querySelectorAll('select').forEach(s => s.onchange = () => { data[s.dataset.k] = s.value; changed(); drawSingles(); });
}

// Her own order, saved as data.order. Without one: newest first, as on the website.
// Patterns that are not in her order yet (new on Ravelry) come first.
const newest = (a, b) => (b.year || 0) - (a.year || 0) || (b.created || '').localeCompare(a.created || '');
function ordered() {
  const at = new Map((data.order || []).map((s, i) => [s, i]));
  return [...patterns].sort((a, b) => (at.get(a.slug) ?? -1) - (at.get(b.slug) ?? -1) || newest(a, b));
}
function setOrder(slugs) { data.order = slugs; changed(); drawPatterns(); }

function drawPatterns() {
  const hidden = new Set(data.hidden = data.hidden || []);
  $('#newest').hidden = !(data.order || []).length;
  $('#pats').innerHTML = ordered().map(p => `<button class="pat${hidden.has(p.slug) ? ' off' : ''}" data-s="${esc(p.slug)}" title="Drag to move. Click to ${hidden.has(p.slug) ? 'show on' : 'hide from'} the website.">
    <img src="${esc(p.img)}" alt="" loading="lazy" draggable="false"><span>${esc(p.title)}</span></button>`).join('');
}
$('#newest').onclick = () => { delete data.order; changed(); drawPatterns(); };

// ---------------- moving patterns ----------------
// Mouse: drag at once. Touch: hold a moment first, so a swipe still scrolls the page.
// The tiles change place with CSS `order` while dragging; the list is rebuilt on drop.
{
  const box = $('#pats');
  let d = null, dropped = 0;
  const slugs = () => [...box.children].map(x => x.dataset.s);
  const begin = () => {
    clearTimeout(d.hold);
    const tiles = [...box.children], r = d.el.getBoundingClientRect();
    Object.assign(d, {
      on: true, tiles, list: [...tiles], from: tiles.indexOf(d.el), to: tiles.indexOf(d.el), dx: d.x - r.left, dy: d.y - r.top,
      slots: tiles.map(t => { const q = t.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + scrollY + q.height / 2 }; }),
    });
    d.ghost = d.el.cloneNode(true);
    d.ghost.className += ' ghost'; d.ghost.style.width = `${r.width}px`;
    document.body.append(d.ghost);
    d.el.classList.add('gap'); document.body.classList.add('moving');
    tick();
  };
  const place = () => {
    d.ghost.style.transform = `translate(${d.x - d.dx}px, ${d.y - d.dy}px) scale(1.06)`;
    let to = 0, best = Infinity;
    d.slots.forEach((s, i) => { const v = Math.hypot(s.x - d.x, s.y - d.y - scrollY); if (v < best) { best = v; to = i; } });
    if (to === d.to) return;
    const was = d.tiles.map(t => [t.offsetLeft, t.offsetTop]);
    d.to = to;
    d.list = d.tiles.filter(t => t !== d.el); d.list.splice(to, 0, d.el);
    d.list.forEach((t, i) => { t.style.order = i; });
    d.tiles.forEach((t, i) => {
      const x = was[i][0] - t.offsetLeft, y = was[i][1] - t.offsetTop;
      if (x || y) t.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    });
  };
  const tick = () => {
    if (!d || !d.on) return;
    const up = 150 - d.y, down = d.y - (innerHeight - 90); // near the top or bottom edge the page scrolls along
    if (up > 0) scrollBy(0, -Math.min(18, up / 5)); else if (down > 0) scrollBy(0, Math.min(18, down / 5));
    place();
    requestAnimationFrame(tick);
  };
  const end = keep => {
    if (!d) return;
    clearTimeout(d.hold);
    const was = d; d = null;
    if (!was.on) return;
    dropped = performance.now();
    was.ghost.remove(); document.body.classList.remove('moving');
    if (keep && was.to !== was.from) setOrder(was.list.map(t => t.dataset.s)); else drawPatterns();
  };
  box.addEventListener('pointerdown', e => {
    const el = e.target.closest('.pat');
    if (!el || e.button !== 0 || d) return;
    d = { el, id: e.pointerId, touch: e.pointerType !== 'mouse', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
    if (d.touch) d.hold = setTimeout(() => { if (d) { begin(); navigator.vibrate?.(12); } }, 320);
  });
  addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    d.x = e.clientX; d.y = e.clientY;
    if (d.on) return;
    const far = Math.hypot(d.x - d.x0, d.y - d.y0);
    if (d.touch ? far > 10 : far > 6) { if (d.touch) end(false); else begin(); }
  });
  addEventListener('pointerup', e => { if (d && e.pointerId === d.id) end(true); });
  addEventListener('pointercancel', e => { if (d && e.pointerId === d.id) end(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && d) end(false); });
  box.addEventListener('touchmove', e => { if (d && d.on) e.preventDefault(); }, { passive: false });
  box.addEventListener('contextmenu', e => { if (d && d.touch) e.preventDefault(); });

  box.addEventListener('click', e => {
    const el = e.target.closest('.pat');
    if (!el || performance.now() - dropped < 300) return;
    const s = el.dataset.s;
    data.hidden = data.hidden.includes(s) ? data.hidden.filter(x => x !== s) : [...data.hidden, s];
    changed(); drawPatterns();
    box.querySelector(`[data-s="${CSS.escape(s)}"]`).focus({ preventScroll: true });
  });
  // with the keyboard: the arrow keys move the chosen pattern
  box.addEventListener('keydown', e => {
    const el = e.target.closest('.pat'); if (!el || d) return;
    const cols = getComputedStyle(box).gridTemplateColumns.split(' ').length;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    if (!by) return;
    e.preventDefault();
    const list = slugs(), i = list.indexOf(el.dataset.s), to = Math.max(0, Math.min(list.length - 1, i + by));
    if (to === i) return;
    list.splice(to, 0, list.splice(i, 1)[0]);
    setOrder(list);
    box.querySelector(`[data-s="${CSS.escape(el.dataset.s)}"]`).focus();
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
