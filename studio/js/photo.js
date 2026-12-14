// Tinna — pattern from a photo, made for the phone.
// Take or choose a photo; eight ideas come back at once, each one already a
// crochetable mosaic (the DCs are solved, nothing is left to fix). Tap one,
// then make the pattern — or fine-tune it in the picture studio.
import * as M from './model.js';
import { loadImage } from './image.js';

const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MAXP = 420;

// ---------------- reading the photo ----------------
export function readPhoto(img) {
  const k = Math.min(1, MAXP / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  return { w, h, lum, rgb: d, canvas: c };
}

// the largest rectangle of this aspect (width / height, in photo pixels),
// made smaller by zoom, centred on the focus point
export function cropRect(ph, aspect, zoom, fx, fy) {
  let cw = ph.w, ch = cw / aspect;
  if (ch > ph.h) { ch = ph.h; cw = ch * aspect; }
  cw /= zoom; ch /= zoom;
  return { x0: clamp(fx * ph.w - cw / 2, 0, ph.w - cw), y0: clamp(fy * ph.h - ch / 2, 0, ph.h - ch), cw, ch };
}

// brightness of each cell (row 0 = the bottom row of the chart)
export function sampleGrid(ph, rect, gw, gh) {
  const out = new Float32Array(gw * gh), S = 3;
  for (let r = 0; r < gh; r++) for (let x = 0; x < gw; x++) {
    let s = 0;
    for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
      const px = Math.min(ph.w - 1, Math.floor(rect.x0 + (x + (i + 0.5) / S) / gw * rect.cw));
      const py = Math.min(ph.h - 1, Math.floor(rect.y0 + (gh - 1 - r + (j + 0.5) / S) / gh * rect.ch));
      s += ph.lum[py * ph.w + px];
    }
    out[r * gw + x] = s / (S * S);
  }
  return out;
}

export function otsu(v) {
  const bins = 64, hist = new Float64Array(bins);
  for (const a of v) hist[Math.min(bins - 1, Math.floor(a * bins))]++;
  const n = v.length; let sum = 0;
  for (let i = 0; i < bins; i++) sum += i * hist[i];
  let wB = 0, sB = 0, best = 0, t = bins / 2;
  for (let i = 0; i < bins; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sB += i * hist[i];
    const between = wB * wF * (sB / wB - (sum - sB) / wF) ** 2;
    if (between > best) { best = between; t = i + 1; }
  }
  return t / bins;
}

// is the background (what touches the edges) the dark side?
function darkBackground(lum, gw, gh, t) {
  let dark = 0, n = 0;
  for (let x = 0; x < gw; x++) for (const r of [0, gh - 1]) { n++; if (lum[r * gw + x] < t) dark++; }
  for (let r = 0; r < gh; r++) for (const x of [0, gw - 1]) { n++; if (lum[r * gw + x] < t) dark++; }
  return dark / n > 0.5;
}

function blur(v, gw, gh, R) {
  const I = new Float64Array((gw + 1) * (gh + 1));
  for (let r = 0; r < gh; r++) for (let x = 0; x < gw; x++) I[(r + 1) * (gw + 1) + x + 1] = v[r * gw + x] + I[r * (gw + 1) + x + 1] + I[(r + 1) * (gw + 1) + x] - I[r * (gw + 1) + x];
  const out = new Float32Array(gw * gh);
  for (let r = 0; r < gh; r++) for (let x = 0; x < gw; x++) {
    const a = Math.max(0, r - R), b = Math.min(gh, r + R + 1), c = Math.max(0, x - R), d = Math.min(gw, x + R + 1);
    out[r * gw + x] = (I[b * (gw + 1) + d] - I[a * (gw + 1) + d] - I[b * (gw + 1) + c] + I[a * (gw + 1) + c]) / ((b - a) * (d - c));
  }
  return out;
}

// flip islands smaller than min stitches (both colours)
export function despeck(a, gw, gh, min) {
  const seen = new Uint8Array(a.length), stack = [], part = [];
  for (let s = 0; s < a.length; s++) {
    if (seen[s]) continue;
    const v = a[s]; part.length = 0; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(); part.push(i);
      const r = Math.floor(i / gw), x = i % gw;
      for (const [rr, xx] of [[r + 1, x], [r - 1, x], [r, x + 1], [r, x - 1]]) {
        if (rr < 0 || rr >= gh || xx < 0 || xx >= gw) continue;
        const j = rr * gw + xx;
        if (!seen[j] && a[j] === v) { seen[j] = 1; stack.push(j); }
      }
    }
    if (part.length < min) for (const i of part) a[i] = v ? 0 : 1;
  }
  return a;
}

function shapes(lum, gw, gh, inv) {
  const t = otsu(lum), bgDark = darkBackground(lum, gw, gh, t);
  const out = new Uint8Array(gw * gh);
  for (let i = 0; i < out.length; i++) out[i] = ((lum[i] < t) !== bgDark) !== inv ? 1 : 0;
  return out;
}
function details(lum, gw, gh, inv) {
  const t = otsu(lum), bgDark = darkBackground(lum, gw, gh, t);
  const loc = blur(lum, gw, gh, Math.max(2, Math.round(gw / 10)));
  const out = new Uint8Array(gw * gh);
  for (let i = 0; i < out.length; i++) {
    const d = lum[i] - loc[i];
    out[i] = ((bgDark ? d > 0.025 : d < -0.025)) !== inv ? 1 : 0;
  }
  return out;
}
function outline(a, gw, gh) {
  const out = new Uint8Array(a.length);
  for (let r = 0; r < gh; r++) for (let x = 0; x < gw; x++) {
    if (!a[r * gw + x]) continue;
    const edge = [[r + 1, x], [r - 1, x], [r, x + 1], [r, x - 1]].some(([rr, xx]) => rr < 0 || rr >= gh || xx < 0 || xx >= gw || !a[rr * gw + xx]);
    if (edge) out[r * gw + x] = 1;
  }
  return out;
}
function mirrorX(a, gw, gh) { for (let r = 0; r < gh; r++) for (let x = 0; x < gw >> 1; x++) a[r * gw + gw - 1 - x] = a[r * gw + x]; return a; }
function mirrorY(a, gw, gh) { for (let r = 0; r < gh >> 1; r++) for (let x = 0; x < gw; x++) a[(gh - 1 - r) * gw + x] = a[r * gw + x]; return a; }
function tile(a, mw, gh, n) {
  const out = new Uint8Array(mw * n * gh);
  for (let r = 0; r < gh; r++) for (let k = 0; k < n; k++) for (let x = 0; x < mw; x++) out[r * mw * n + k * mw + x] = a[r * mw + x];
  return out;
}

// two yarn colours from the photo: 2-means on the crop, background first
export function photoColours(ph, rect, bgDark) {
  const pts = [];
  const step = Math.max(1, Math.floor(Math.sqrt(rect.cw * rect.ch / 2500)));
  for (let y = Math.floor(rect.y0); y < rect.y0 + rect.ch; y += step) for (let x = Math.floor(rect.x0); x < rect.x0 + rect.cw; x += step) {
    const i = (Math.min(ph.h - 1, y) * ph.w + Math.min(ph.w - 1, x)) * 4;
    pts.push([ph.rgb[i], ph.rgb[i + 1], ph.rgb[i + 2]]);
  }
  const L = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  pts.sort((a, b) => L(a) - L(b));
  let c = [pts[Math.floor(pts.length * 0.1)].slice(), pts[Math.floor(pts.length * 0.9)].slice()];
  for (let it = 0; it < 8; it++) {
    const s = [[0, 0, 0, 0], [0, 0, 0, 0]];
    for (const p of pts) {
      const k = (p[0] - c[0][0]) ** 2 + (p[1] - c[0][1]) ** 2 + (p[2] - c[0][2]) ** 2 <= (p[0] - c[1][0]) ** 2 + (p[1] - c[1][1]) ** 2 + (p[2] - c[1][2]) ** 2 ? 0 : 1;
      s[k][0] += p[0]; s[k][1] += p[1]; s[k][2] += p[2]; s[k][3]++;
    }
    c = s.map((q, k) => q[3] ? [q[0] / q[3], q[1] / q[3], q[2] / q[3]] : c[k]);
  }
  let [dark, light] = L(c[0]) <= L(c[1]) ? c : [c[1], c[0]];
  // yarn needs contrast: push the two apart if they are close
  const gap = (L(light) - L(dark)) / 255;
  if (gap < 0.35) {
    const f = (0.35 - gap) / 2;
    dark = dark.map(v => v * (1 - f * 1.6)); light = light.map(v => v + (255 - v) * f * 1.6);
  }
  const hex = q => '#' + q.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  return bgDark ? [hex(dark), hex(light)] : [hex(light), hex(dark)];
}

// a project from a design (1 = pattern colour), DCs solved
export function build(want, gw, gh, { rep = 0, colours, name, gauge }) {
  // end on a background row: an even chart ends on a pattern-colour row that
  // nothing covers, a stripe along the top
  if (gh % 2 === 0) { const w2 = new Uint8Array(gw * (gh + 1)); w2.set(want); want = w2; gh++; }
  // In mosaic a stitch that shows its row's OTHER colour is a DC from the row
  // above, and two of those can't sit one on top of the other. Where they
  // would, the pattern colour wins (thin lines thicken instead of breaking).
  want = want.slice();
  for (let r = 0; r + 1 < gh; r++) for (let x = 0; x < gw; x++) {
    const i = r * gw + x, j = i + gw;
    if (want[i] !== r % 2 && want[j] !== (r + 1) % 2) { if (want[i]) want[j] = 1; else want[i] = 1; }
  }
  const p = M.newProject({ name, pre: 0, size: rep || gw, count: rep ? Math.round(gw / rep) : 1, post: 0, rows: gh, plain: true });
  p.yarns[0].hex = colours[0]; p.yarns[1].hex = colours[1];
  if (gauge) p.gauge = { ...gauge };
  p.link = !!rep;
  p.simplified = M.solveLook(p, want);
  return p;
}

// all the ideas for one photo + settings
export const IDEAS = [
  { id: 'shape', name: 'Shapes', note: 'the photo’s light and dark' },
  { id: 'detail', name: 'Detail', note: 'more lines, evens out the light' },
  { id: 'outline', name: 'Outline', note: 'just the edges of the shapes' },
  { id: 'simple', name: 'Simple', note: 'fewer, bigger shapes' },
  { id: 'mirror', name: 'Mirrored', note: 'the left half, mirrored' },
  { id: 'kaleido', name: 'Kaleidoscope', note: 'mirrored four ways' },
  { id: 'repeat', name: 'Border repeat', note: 'a motif ×3 across' },
  { id: 'mrepeat', name: 'Mirrored repeat', note: 'a mirrored motif ×3' },
];
export function makeIdeas(ph, o) {
  const g = o.gauge || { st: 20, rows: 20 };
  const ratio = g.rows / g.st;
  const gw = o.w, gh = clamp(Math.round(gw * (ph.h / ph.w) * ratio), 8, 300);
  const rect = cropRect(ph, ph.w / ph.h, o.zoom, o.fx, o.fy);
  const minSpeck = Math.max(2, Math.round(gw * gh / 500));
  const lum = sampleGrid(ph, rect, gw, gh);
  const base = despeck(shapes(lum, gw, gh, o.inv), gw, gh, minSpeck);
  const t = otsu(lum), bgDark = darkBackground(lum, gw, gh, t) !== o.inv;
  const colours = o.colours === 'photo' ? photoColours(ph, rect, bgDark) : o.mine;
  const out = [];
  const add = (idea, want, w, h, rep = 0) => { const p = build(want, w, h, { rep, colours, gauge: g, name: o.name }); out.push({ ...idea, w: p.w, h: p.h, rep, p }); };
  for (const idea of IDEAS) {
    if (idea.id === 'shape') add(idea, base.slice(), gw, gh);
    else if (idea.id === 'detail') add(idea, despeck(details(lum, gw, gh, o.inv), gw, gh, minSpeck), gw, gh);
    else if (idea.id === 'outline') add(idea, outline(base, gw, gh), gw, gh);
    else if (idea.id === 'simple') {
      const sw = Math.max(12, Math.round(gw * 0.55 / 2) * 2), sh = Math.max(8, Math.round(gh * sw / gw));
      const l2 = sampleGrid(ph, rect, sw, sh);
      add(idea, despeck(shapes(l2, sw, sh, o.inv), sw, sh, Math.max(3, Math.round(sw * sh / 120))), sw, sh);
    } else if (idea.id === 'mirror') add(idea, mirrorX(base.slice(), gw, gh), gw, gh);
    else if (idea.id === 'kaleido') add(idea, mirrorY(mirrorX(base.slice(), gw, gh), gw, gh), gw, gh);
    else {
      const mw = Math.max(8, Math.round(gw / 3)), mh = clamp(Math.round(gh * 0.5), 8, 120);
      const r2 = cropRect(ph, (mw / g.st) / (mh / g.rows), o.zoom, o.fx, o.fy);
      const l2 = sampleGrid(ph, r2, mw, mh);
      let m = despeck(shapes(l2, mw, mh, o.inv), mw, mh, Math.max(2, Math.round(mw * mh / 300)));
      if (idea.id === 'mrepeat') m = mirrorX(m, mw, mh);
      add(idea, tile(m, mw, mh, 3), mw * 3, mh, mw);
    }
  }
  return { ideas: out, rect, colours };
}

// what a project looks like crocheted, one pixel per stitch
export function paintLook(cv, p) {
  const look = M.lookGrid(p);
  cv.width = p.w; cv.height = p.h;
  const g = cv.getContext('2d'), im = g.createImageData(p.w, p.h);
  const rgb = p.yarns.map(y => { const n = parseInt(y.hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; });
  for (let r = 0; r < p.h; r++) for (let x = 0; x < p.w; x++) {
    const c = rgb[look[r * p.w + x]] || rgb[0], i = ((p.h - 1 - r) * p.w + x) * 4;
    im.data[i] = c[0]; im.data[i + 1] = c[1]; im.data[i + 2] = c[2]; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const gg = p.gauge || { st: 20, rows: 20 };
  cv.style.aspectRatio = `${p.w / gg.st} / ${p.h / gg.rows}`;
}

// ---------------- the dialog ----------------
export function initPhoto({ getP, toast, make }) {
  const dlg = $('#dlgPhoto'), pc = $('#phCanvas');
  const T = { ph: null, w: 48, zoom: 1, fx: 0.5, fy: 0.5, inv: false, colours: 'mine', sel: 0, res: null };
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(run, 70); };

  async function setFile(f) {
    let img;
    try { img = await loadImage(f); } catch { toast('That photo could not be opened'); return; }
    T.ph = readPhoto(img); T.zoom = 1; T.fx = T.fy = 0.5; T.inv = false; T.sel = 0;
    $('#phZ').value = 1;
    $('#phEmpty').hidden = true; $('#phMain').hidden = false; $('#phFoot').hidden = false;
    run();
  }
  function run() {
    if (!T.ph) return;
    const p = getP();
    T.res = makeIdeas(T.ph, { w: T.w, zoom: T.zoom, fx: T.fx, fy: T.fy, inv: T.inv, colours: T.colours, mine: [p.yarns[0]?.hex || '#f4efe6', p.yarns[1]?.hex || '#1aa6b7'], gauge: p.gauge, name: 'From a photo' });
    $('#phWv').textContent = T.w;
    drawPhoto();
    const grid = $('#phGrid');
    grid.innerHTML = T.res.ideas.map((d, i) => `<button class="ph-card${i === T.sel ? ' on' : ''}" data-i="${i}"><canvas></canvas><b>${d.name}</b><small>${d.note}</small><small class="n">${d.w} st × ${d.h} rows</small></button>`).join('');
    grid.querySelectorAll('.ph-card').forEach((b, i) => paintLook(b.querySelector('canvas'), T.res.ideas[i].p));
    pick(T.sel);
  }
  function pick(i) {
    T.sel = i;
    $$('#phGrid .ph-card').forEach((b, k) => b.classList.toggle('on', k === i));
    const d = T.res.ideas[i];
    $('#phPick').textContent = `${d.name} · ${d.w} st × ${d.h} rows`;
  }
  function drawPhoto() {
    const ph = T.ph, maxW = pc.parentElement.clientWidth || 300, maxH = 240;
    const k = Math.min(maxW / ph.w, maxH / ph.h);
    pc.width = Math.round(ph.w * k); pc.height = Math.round(ph.h * k);
    const g = pc.getContext('2d');
    g.drawImage(ph.canvas, 0, 0, pc.width, pc.height);
    const r = T.res.rect;
    g.fillStyle = 'rgba(20,16,30,0.55)';
    g.beginPath(); g.rect(0, 0, pc.width, pc.height); g.rect(r.x0 * k, r.y0 * k, r.cw * k, r.ch * k); g.fill('evenodd');
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(r.x0 * k + 1, r.y0 * k + 1, r.cw * k - 2, r.ch * k - 2);
  }
  const $$ = s => document.querySelectorAll(s);
  // tap or drag the photo to choose what is in the middle
  let drag = false;
  const focus = e => {
    const b = pc.getBoundingClientRect();
    T.fx = clamp((e.clientX - b.left) / b.width, 0, 1); T.fy = clamp((e.clientY - b.top) / b.height, 0, 1);
    if (T.zoom === 1) { T.zoom = 1.6; $('#phZ').value = 1.6; }
    later();
  };
  pc.addEventListener('pointerdown', e => { drag = true; pc.setPointerCapture(e.pointerId); focus(e); });
  pc.addEventListener('pointermove', e => { if (drag) focus(e); });
  pc.addEventListener('pointerup', () => { drag = false; });
  $('#phW').addEventListener('input', e => { T.w = +e.target.value; $('#phWv').textContent = T.w; later(); });
  $('#phZ').addEventListener('input', e => { T.zoom = +e.target.value; later(); });
  $('#phSwap').onclick = () => { T.inv = !T.inv; run(); };
  $$('#phCol button').forEach(b => b.onclick = () => {
    T.colours = b.dataset.v; $$('#phCol button').forEach(x => x.classList.toggle('on', x === b)); run();
  });
  $('#phGrid').addEventListener('click', e => { const b = e.target.closest('.ph-card'); if (b) pick(+b.dataset.i); });
  $('#phGrid').addEventListener('dblclick', e => { if (e.target.closest('.ph-card')) finish(false); });
  const choose = () => $('#phFile').click();
  $('#phTake').onclick = choose; $('#phOther').onclick = choose;
  $('#phFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) setFile(f); });
  function finish(tune) {
    const d = T.res && T.res.ideas[T.sel]; if (!d) return;
    dlg.close();
    make(d.p, tune, d);
  }
  $('#phMake').onclick = () => finish(false);
  $('#phTune').onclick = () => finish(true);

  function open(file) {
    if (!T.ph) { $('#phEmpty').hidden = false; $('#phMain').hidden = true; $('#phFoot').hidden = true; }
    T.w = window.innerWidth < 760 ? 40 : 60; $('#phW').value = T.w;
    dlg.showModal();
    if (file) setFile(file); else if (T.ph) run(); else choose();
  }
  return { open };
}
