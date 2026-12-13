// Lykkja — the picture studio. Start from a picture (or the chart, or a
// blank page), develop the design — paint, clean up, mirror, repeat — see
// it as it will be crocheted, and only then make the chart from it.
//
// The design is a grid of roles: 0 = colour A shows, 1 = colour B shows.
// Flat patterns: w × h cells (row 0 at the bottom, x = visual column).
// Squares and stars: the cells of the current shape, round by round.
import * as M from './model.js';
import { loadImage } from './image.js';
import { drawFabric } from './fabric.js';
import { shapeGeometry, polyHit, drawPolyFabric } from './poly.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function initStudio({ getP, commit, toast }) {
  const T = {
    img: null, px: null, pw: 0, ph: 0,           // picture + its pixels
    src: 'picture',                               // picture | chart | blank
    pic: { t: 0.5, inv: false, outline: false, fit: 'cover', zoom: 1, ox: 0, oy: 0, show: false },
    poly: false, q: null, w: 60, h: 40,
    want: null, edited: false,
    tool: 'paint', brush: 1, size: 1,
    sym: { mx: false, my: false, rep: 0, keepX: 'right', keepY: 'bottom', sides: true, mside: false },
    view: 'design', marks: true, zoom: 1, reps: 0, tiles: 1,
    hist: [], redo: [],
    solved: null,
  };
  const dlg = $('#dlgStudio'), stage = $('#stStage'), cv = $('#stCanvas'), fab = $('#stFabric');
  const ctx = cv.getContext('2d');

  // ---------------- the template project (shape, size, colours) ----------------
  function template() {
    const p = getP();
    let q;
    if (T.poly) {
      q = M.clone(p);
      if (q.h !== T.h) M.relayoutPoly(q, { n: q.poly.n, s1: q.poly.s1, rounds: T.h });
    } else {
      const rep = T.sym.rep && T.sym.rep <= T.w ? T.sym.rep : 0;
      const count = rep ? Math.floor(T.w / rep) : 1;
      q = M.newProject({ pre: 0, size: rep || T.w, count, post: rep ? T.w - rep * count : 0, rows: T.h });
      q.yarns = p.yarns.map(y => ({ ...y }));
      q.border = p.border; q.mode = p.mode; q.fpdc = p.fpdc; q.gauge = { ...p.gauge };
      q.rowYarn = Array.from({ length: T.h }, (_, r) => r < p.h ? p.rowYarn[r] : r % 2);
      for (let r = p.h; r < T.h; r++) q.rowYarn[r] = r >= 2 ? q.rowYarn[r - 2] : r % 2;
    }
    q.cells.fill(0);
    q.fpOv = {};
    return q;
  }
  const cellsOf = function* (q) { for (let r = 0; r < q.h; r++) { const c = M.count(q, r); for (let x = 0; x < c; x++) yield [r, x]; } };
  function nbrs(q, r, x, eight) {
    if (!T.poly) {
      const out = [[r + 1, x], [r - 1, x], [r, x + 1], [r, x - 1]];
      if (eight) out.push([r + 1, x + 1], [r + 1, x - 1], [r - 1, x + 1], [r - 1, x - 1]);
      return out.filter(([a, b]) => a >= 0 && a < q.h && b >= 0 && b < q.w);
    }
    const out = [[r, M.beside(q, r, x, 1)], [r, M.beside(q, r, x, -1)]];
    const b = M.below(q, r, x); if (b >= 0) out.push([r - 1, b]);
    for (const a of M.above(q, r, x)) out.push([r + 1, a]);
    return out;
  }

  // ---------------- the picture ----------------
  async function setPicture(file) {
    try { T.img = await loadImage(file); } catch { toast('That picture could not be opened'); return; }
    const k = Math.min(1, 700 / Math.max(T.img.width, T.img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(T.img.width * k)); c.height = Math.max(1, Math.round(T.img.height * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(T.img, 0, 0, c.width, c.height);
    T.px = g.getImageData(0, 0, c.width, c.height).data; T.pw = c.width; T.ph = c.height;
    T.src = 'picture'; T.pic.zoom = 1; T.pic.ox = 0; T.pic.oy = 0;
    if (!T.poly && $('#stKeep').checked) fitRows();
    syncForm();
    resample(true);
    $('#stPicBox').hidden = false;
  }
  // design frame in "physical" units, and where a cell's centre sits in it
  function frame() {
    if (T.poly) { const g = shapeGeometry(T.q); return { W: 2 * g.ext, H: 2 * g.ext }; }
    const g = getP().gauge;
    return { W: T.w / g.st, H: T.h / g.rows };
  }
  function placement() {
    const F = frame(), P = T.pic;
    const base = P.fit === 'cover' ? Math.max(F.W / T.pw, F.H / T.ph) : Math.min(F.W / T.pw, F.H / T.ph);
    const s = base * P.zoom;
    return { F, s, cx: F.W / 2 + P.ox * F.W, cy: F.H / 2 + P.oy * F.H };
  }
  function darkAt(pl, fx, fy) {
    const ix = Math.floor((fx - pl.cx) / pl.s + T.pw / 2), iy = Math.floor((fy - pl.cy) / pl.s + T.ph / 2);
    if (ix < 0 || iy < 0 || ix >= T.pw || iy >= T.ph) return 0;
    const i = (iy * T.pw + ix) * 4, d = T.px;
    return 1 - (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
  }
  const geo = () => (T.poly ? shapeGeometry(T.q) : null);
  function cellFrame(r, x, du = 0, dv = 0) { // a point of the cell in frame units
    if (T.poly) {
      const g = geo(), c = g.rounds[r].cells[x];
      return [c.cx + du * 0.8 + g.ext, g.ext - (c.cy + dv * 0.8)];
    }
    const F = frame();
    return [(x + 0.5 + du) / T.w * F.W, (T.h - 1 - r + 0.5 - dv) / T.h * F.H];
  }
  function fromPicture() {
    const q = T.q, want = new Uint8Array(q.w * q.h), pl = placement(), P = T.pic;
    const off = [-0.33, 0, 0.33];
    for (const [r, x] of cellsOf(q)) {
      let d = 0;
      for (const a of off) for (const b of off) d += darkAt(pl, ...cellFrame(r, x, a, b));
      want[r * q.w + x] = ((d / 9) >= P.t) !== P.inv ? 1 : 0;
    }
    if (P.outline) {
      const out = new Uint8Array(want.length);
      for (const [r, x] of cellsOf(q)) {
        if (!want[r * q.w + x]) continue;
        if (nbrs(q, r, x, true).some(([a, b]) => !want[a * q.w + b]) || (!T.poly && (r === 0 || r === q.h - 1 || x === 0 || x === q.w - 1))) out[r * q.w + x] = 1;
      }
      return out;
    }
    return want;
  }
  function fromChart() {
    const p = getP(), q = T.q, want = new Uint8Array(q.w * q.h);
    const look = M.lookGrid(p);
    for (const [r, x] of cellsOf(q)) {
      if (T.poly) { if (r < p.h && x < M.count(p, r)) want[r * q.w + x] = look[r * p.w + x] === 1 ? 1 : 0; }
      else {
        const sx = Math.floor(x * p.w / q.w), sr = Math.floor(r * p.h / q.h);
        want[r * q.w + x] = look[sr * p.w + sx] === 1 ? 1 : 0;
      }
    }
    return want;
  }
  // rebuild the design from the source (after a size or picture change)
  function resample(push = true) {
    if (push && T.want) snap();
    T.q = template();
    T.want = T.src === 'picture' && T.img ? fromPicture() : T.src === 'chart' ? fromChart() : new Uint8Array(T.q.w * T.q.h);
    T.edited = false;
    changed();
  }
  // a new size keeps her edits: the design is stretched, not re-read
  function rescale() {
    const old = T.q, oldWant = T.want;
    snap();
    T.q = template();
    const q = T.q, want = new Uint8Array(q.w * q.h);
    if (!T.poly) {
      for (let r = 0; r < q.h; r++) for (let x = 0; x < q.w; x++) want[r * q.w + x] = oldWant[Math.floor(r * old.h / q.h) * old.w + Math.floor(x * old.w / q.w)];
    } else {
      for (const [r, x] of cellsOf(q)) if (r < old.h) want[r * q.w + x] = oldWant[r * old.w + x];
    }
    T.want = want;
    changed();
  }

  // ---------------- history ----------------
  function snap() {
    T.hist.push({ want: T.want.slice(), w: T.w, h: T.h, rep: T.sym.rep, edited: T.edited });
    if (T.hist.length > 120) T.hist.shift();
    T.redo.length = 0;
  }
  function restore(s) { T.w = s.w; T.h = s.h; T.sym.rep = s.rep; T.q = template(); T.want = s.want; T.edited = s.edited; syncForm(); changed(); }
  function undo() { if (!T.hist.length) return; T.redo.push({ want: T.want.slice(), w: T.w, h: T.h, rep: T.sym.rep, edited: T.edited }); restore(T.hist.pop()); }
  function redo() { if (!T.redo.length) return; T.hist.push({ want: T.want.slice(), w: T.w, h: T.h, rep: T.sym.rep, edited: T.edited }); restore(T.redo.pop()); }

  // ---------------- symmetry ----------------
  // every cell that mirrors / repeats with (r, x)
  function orbit(r, x) {
    const q = T.q, S = T.sym, out = new Set();
    if (T.poly) {
      const { side, j, corner } = M.polyPos(q, r, x), s = M.sideLen(q, r), n = q.poly.n;
      const places = [[side, corner ? s : j]];
      if (S.mside) places.push(corner ? [side - 1, s] : [side, s - 1 - j]);
      for (const [k, jj] of places) {
        if (S.sides) for (let kk = 0; kk < n; kk++) out.add(M.polyIndex(q, r, kk, jj));
        else out.add(M.polyIndex(q, r, k, jj));
      }
      return [...out].map(xx => [r, xx]);
    }
    const w = q.w, sx = w - 1 - x; // working order from the right
    let ss = [sx];
    const rep = S.rep && S.rep < w ? S.rep : 0;
    if (S.mx) ss.push(rep ? Math.floor(sx / rep) * rep + (rep - 1 - sx % rep) : w - 1 - sx);
    if (rep) { const os = new Set(ss.map(v => v % rep)); ss = []; for (const o of os) for (let k = 0; k * rep + o < w; k++) ss.push(k * rep + o); }
    const rs = S.my ? [r, q.h - 1 - r] : [r];
    for (const rr of rs) for (const s2 of ss) if (s2 >= 0 && s2 < w) out.add(rr * w + (w - 1 - s2));
    return [...out].map(i => [Math.floor(i / w), i % w]);
  }
  const symOn = () => T.poly ? (T.sym.sides || T.sym.mside) : (T.sym.mx || T.sym.my || T.sym.rep > 0);
  // is (r, x) in the part she keeps when the design is made to match?
  function isSource(r, x) {
    const q = T.q, S = T.sym;
    if (T.poly) {
      const { side, j, corner } = M.polyPos(q, r, x), s = M.sideLen(q, r);
      if (S.sides && side !== 0) return false;
      if (!S.mside || corner) return true;
      return S.keepX === 'right' ? j <= (s - 1) / 2 : j >= (s - 1) / 2;
    }
    const w = q.w, sx = w - 1 - x, rep = S.rep && S.rep < w ? S.rep : 0;
    if (rep && sx >= rep) return false;
    if (S.mx) { const L = rep || w, o = rep ? sx % rep : sx; if (S.keepX === 'right' ? o > (L - 1) / 2 : o < (L - 1) / 2) return false; }
    if (S.my && (S.keepY === 'bottom' ? r > (q.h - 1) / 2 : r < (q.h - 1) / 2)) return false;
    return true;
  }
  function matchSymmetry() {
    if (!symOn()) { toast('Turn on a mirror, a repeat or "every side" first'); return; }
    snap();
    const q = T.q, src = T.want.slice();
    for (const [r, x] of cellsOf(q)) if (isSource(r, x)) for (const [a, b] of orbit(r, x)) T.want[a * q.w + b] = src[r * q.w + x];
    T.edited = true; changed();
  }

  // ---------------- painting & tools ----------------
  function setCell(r, x, v) {
    for (const [a, b] of symOn() ? orbit(r, x) : [[r, x]]) T.want[a * T.q.w + b] = v;
  }
  function paintAt(h) {
    const q = T.q, rad = T.size - 1;
    if (!T.poly) {
      for (let dr = -rad; dr <= rad; dr++) for (let dx = -rad; dx <= rad; dx++) {
        const r = h.r + dr, x = h.x + dx;
        if (r >= 0 && r < q.h && x >= 0 && x < q.w) setCell(r, x, T.brush);
      }
    } else {
      let ring = [[h.r, h.x]]; const seen = new Set([h.r * q.w + h.x]);
      for (let i = 0; i < rad; i++) {
        const nx = [];
        for (const [r, x] of ring) for (const [a, b] of nbrs(q, r, x)) if (!seen.has(a * q.w + b)) { seen.add(a * q.w + b); nx.push([a, b]); }
        ring = nx;
      }
      for (const i of seen) setCell(Math.floor(i / q.w), i % q.w, T.brush);
    }
  }
  function fill(h) {
    const q = T.q, from = T.want[h.r * q.w + h.x];
    if (from === T.brush) return;
    const seen = new Uint8Array(q.w * q.h), st = [[h.r, h.x]];
    while (st.length) {
      const [r, x] = st.pop(), i = r * q.w + x;
      if (seen[i] || T.want[i] !== from) continue;
      seen[i] = 1;
      st.push(...nbrs(q, r, x));
    }
    for (let i = 0; i < seen.length; i++) if (seen[i]) setCell(Math.floor(i / q.w), i % q.w, T.brush);
  }

  // ---------------- cleanup ----------------
  function components() { // same-colour areas, 4-connected
    const q = T.q, id = new Int32Array(q.w * q.h).fill(-1), list = [];
    for (const [r, x] of cellsOf(q)) {
      const i0 = r * q.w + x; if (id[i0] >= 0) continue;
      const v = T.want[i0], cells = [], st = [[r, x]]; id[i0] = list.length;
      while (st.length) {
        const [a, b] = st.pop(); cells.push(a * q.w + b);
        for (const [c, d] of nbrs(q, a, b)) { const j = c * q.w + d; if (id[j] < 0 && T.want[j] === v) { id[j] = list.length; st.push([c, d]); } }
      }
      list.push({ v, cells });
    }
    return list;
  }
  const clean = {
    specks() {
      const n = clamp(+$('#stSpeck').value || 3, 1, 50);
      let k = 0;
      for (const c of components()) if (c.cells.length <= n) { for (const i of c.cells) T.want[i] = 1 - c.v; k++; }
      return k ? `${k} small spot${k > 1 ? 's' : ''} removed` : 'No spots that small';
    },
    smooth() {
      const q = T.q, src = T.want.slice(); let k = 0;
      for (const [r, x] of cellsOf(q)) {
        const nb = nbrs(q, r, x, true), v = src[r * q.w + x];
        const diff = nb.filter(([a, b]) => src[a * q.w + b] !== v).length;
        if (diff * 2 > nb.length + (T.poly ? 0 : 1)) { T.want[r * q.w + x] = 1 - v; k++; }
      }
      return k ? `${k} stitch${k > 1 ? 'es' : ''} smoothed` : 'Already smooth';
    },
    grow() { return morph(1); },
    shrink() { return morph(0); },
    lines() { // a one-stitch line can't be crocheted well — thicken them
      const q = T.q, src = T.want.slice(); let k = 0;
      for (const [r, x] of cellsOf(q)) {
        if (src[r * q.w + x] !== 1) continue;
        const nb = nbrs(q, r, x).filter(([a, b]) => src[a * q.w + b] === 1).length;
        if (nb <= 1) for (const [a, b] of nbrs(q, r, x)) if (!T.want[a * q.w + b]) { T.want[a * q.w + b] = 1; k++; break; }
      }
      return k ? `${k} thin bits thickened` : 'No thin bits';
    },
    crochet() { // take the crocheted look as the design
      const q = T.q, { look } = solve(); let k = 0;
      for (const [r, x] of cellsOf(q)) {
        const i = r * q.w + x, v = roleOfYarn(q, r, look[i], T.want[i]);
        if (T.want[i] !== v) { T.want[i] = v; k++; }
      }
      return k ? `${k} stitch${k > 1 ? 'es' : ''} changed to what can be crocheted` : 'Everything can already be crocheted';
    },
    invert() { for (const [r, x] of cellsOf(T.q)) T.want[r * T.q.w + x] ^= 1; return 'Colours swapped'; },
    clear() { T.want.fill(0); return 'Cleared'; },
  };
  function morph(grow) {
    const q = T.q, src = T.want.slice(); let k = 0;
    for (const [r, x] of cellsOf(q)) {
      const v = src[r * q.w + x];
      if (v === grow) continue;
      if (nbrs(q, r, x).some(([a, b]) => src[a * q.w + b] === grow)) { T.want[r * q.w + x] = grow; k++; }
    }
    return k ? `${k} stitch${k > 1 ? 'es' : ''} changed` : 'Nothing to change';
  }

  // ---------------- crochet it ----------------
  // the role (A/B) a yarn stands for in row r: own-row yarn or the next row's
  function roleOfYarn(q, r, y, fallback) {
    const own = q.rowYarn[r], next = r + 1 < q.h ? q.rowYarn[r + 1] : own;
    if (y === own && y !== next) return r % 2 === 0 ? 0 : 1;
    if (y === next && y !== own) return r % 2 === 0 ? 1 : 0;
    return fallback;
  }
  function targetYarn(q, r, role) { return (r % 2 === role) ? q.rowYarn[r] : (r + 1 < q.h ? q.rowYarn[r + 1] : q.rowYarn[r]); }
  function solve() {
    if (T.solved) return T.solved;
    const q = T.q, target = new Uint8Array(q.w * q.h);
    for (const [r, x] of cellsOf(q)) target[r * q.w + x] = targetYarn(q, r, T.want[r * q.w + x]);
    q.cells.fill(0);
    M.solveLook(q, target);
    const look = M.lookGrid(q);
    let bad = 0;
    const miss = new Uint8Array(q.w * q.h);
    for (const [r, x] of cellsOf(q)) if (look[r * q.w + x] !== target[r * q.w + x]) { miss[r * q.w + x] = 1; bad++; }
    T.solved = { look, miss, bad, cells: q.cells.slice() };
    return T.solved;
  }

  // ---------------- drawing ----------------
  let vw = 0, vh = 0, cell = 8, ox = 0, oy = 0;
  function layout() {
    const rc = stage.getBoundingClientRect();
    vw = rc.width; vh = rc.height;
    const q = T.q;
    if (T.poly) {
      const g = geo(), box = 2 * g.ext + 1;
      cell = Math.max(2, Math.min((vw - 24) / box, (vh - 24) / box) * T.zoom);
      const size = box * cell;
      cv.width = Math.ceil(Math.max(size, vw - 2) * devicePixelRatio); cv.height = Math.ceil(Math.max(size, vh - 2) * devicePixelRatio);
      cv.style.width = cv.width / devicePixelRatio + 'px'; cv.style.height = cv.height / devicePixelRatio + 'px';
      ox = cv.width / devicePixelRatio / 2; oy = cv.height / devicePixelRatio / 2;
    } else {
      cell = Math.max(1.5, Math.min((vw - 24) / q.w, (vh - 24) / q.h) * T.zoom);
      const W = q.w * cell, H = q.h * cell;
      cv.width = Math.ceil(Math.max(W + 24, vw - 2) * devicePixelRatio); cv.height = Math.ceil(Math.max(H + 24, vh - 2) * devicePixelRatio);
      cv.style.width = cv.width / devicePixelRatio + 'px'; cv.style.height = cv.height / devicePixelRatio + 'px';
      ox = (cv.width / devicePixelRatio - W) / 2; oy = (cv.height / devicePixelRatio - H) / 2;
    }
  }
  function draw() {
    if (!dlg.open || !T.q) return;
    const fabricView = T.view === 'fabric';
    cv.hidden = fabricView; $('#stFabricBox').hidden = !fabricView;
    if (fabricView) { drawFab(); return; }
    layout();
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const q = T.q, hex = getP().yarns.map(y => y.hex);
    const res = T.view === 'result' ? solve() : null;
    const colour = (r, x) => res ? (hex[res.look[r * q.w + x]] || '#ccc') : (hex[T.want[r * q.w + x]] || '#ccc');
    if (!T.poly) {
      // one pixel per stitch, scaled up crisp
      const im = new ImageData(q.w, q.h), d = im.data;
      const rgb = hex.map(h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; });
      for (let r = 0; r < q.h; r++) for (let x = 0; x < q.w; x++) {
        const y = res ? res.look[r * q.w + x] : T.want[r * q.w + x], c = rgb[y] || [200, 200, 200], i = ((q.h - 1 - r) * q.w + x) * 4;
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
      }
      const tmp = document.createElement('canvas'); tmp.width = q.w; tmp.height = q.h; tmp.getContext('2d').putImageData(im, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, ox, oy, q.w * cell, q.h * cell);
      if (cell >= 6) {
        ctx.strokeStyle = 'rgba(30,28,40,0.13)'; ctx.lineWidth = 1; ctx.beginPath();
        for (let x = 0; x <= q.w; x++) { ctx.moveTo(ox + x * cell + 0.5, oy); ctx.lineTo(ox + x * cell + 0.5, oy + q.h * cell); }
        for (let r = 0; r <= q.h; r++) { ctx.moveTo(ox, oy + r * cell + 0.5); ctx.lineTo(ox + q.w * cell, oy + r * cell + 0.5); }
        ctx.stroke();
      }
      // mirror axes and repeat lines
      const S = T.sym, rep = S.rep && S.rep < q.w ? S.rep : 0;
      ctx.strokeStyle = '#6d4ad6'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.beginPath();
      if (rep) for (let k = 1; k * rep < q.w; k++) { const X = ox + (q.w - k * rep) * cell; ctx.moveTo(X, oy - 6); ctx.lineTo(X, oy + q.h * cell + 6); }
      if (S.mx) {
        const L = rep || q.w;
        for (let k = 0; k * L < q.w; k++) { const X = ox + (q.w - k * L - L / 2) * cell; if (X > ox) { ctx.moveTo(X, oy - 6); ctx.lineTo(X, oy + q.h * cell + 6); } }
      }
      if (S.my) { const Y = oy + q.h * cell / 2; ctx.moveTo(ox - 6, Y); ctx.lineTo(ox + q.w * cell + 6, Y); }
      ctx.stroke(); ctx.setLineDash([]);
      if (T.marks && cell >= 3) {
        const sv = solve();
        ctx.fillStyle = '#e0263e';
        for (let r = 0; r < q.h; r++) for (let x = 0; x < q.w; x++) if (sv.miss[r * q.w + x]) {
          ctx.beginPath(); ctx.arc(ox + (x + 0.5) * cell, oy + (q.h - 1 - r + 0.5) * cell, Math.max(1.2, cell * 0.18), 0, 7); ctx.fill();
        }
      }
    } else {
      const g = geo();
      const S = ([x, y]) => [ox + x * cell, oy - y * cell];
      const sv = T.marks ? solve() : null;
      for (let r = 0; r < q.h; r++) g.rounds[r].cells.forEach((c, x) => {
        ctx.beginPath(); c.pts.forEach((pt, i) => { const [X, Y] = S(pt); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath();
        ctx.fillStyle = colour(r, x); ctx.fill();
        if (cell >= 6) { ctx.strokeStyle = 'rgba(30,28,40,0.15)'; ctx.lineWidth = 1; ctx.stroke(); }
        if (sv && sv.miss[r * q.w + x] && cell >= 3) { const [X, Y] = S([c.cx, c.cy]); ctx.fillStyle = '#e0263e'; ctx.beginPath(); ctx.arc(X, Y, Math.max(1.2, cell * 0.18), 0, 7); ctx.fill(); }
      });
      // side lines (every side / mirror)
      ctx.strokeStyle = '#6d4ad6'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.beginPath();
      const last = g.rounds[q.h - 1];
      for (let i = 0; i < g.n; i++) {
        const [nx, ny] = g.N(i), [tx, ty] = g.T(i);
        if (T.sym.sides) { const a = last.a1, u = last.half + 1; ctx.moveTo(...S([0, 0])); ctx.lineTo(...S([a * nx + u * tx, a * ny + u * ty])); }
        if (T.sym.mside) { ctx.moveTo(...S([0, 0])); ctx.lineTo(...S([last.a1 * nx, last.a1 * ny])); }
      }
      ctx.stroke(); ctx.setLineDash([]);
    }
    if (T.pic.show && T.img) drawPictureOver();
    const sv = solve();
    $('#stInfo').textContent = `${T.poly ? `${q.h} rounds` : `${q.w} stitches × ${q.h} rows`} · ${sv.bad ? `${sv.bad} stitch${sv.bad > 1 ? 'es' : ''} can't be crocheted as drawn (red dots) — they will be simplified` : 'everything can be crocheted as drawn'}`;
  }
  function drawPictureOver() {
    const pl = placement(), F = pl.F, q = T.q;
    let sx, sy, X0, Y0;
    if (T.poly) { sx = sy = cell; const g = geo(); X0 = ox - g.ext * cell; Y0 = oy - g.ext * cell; }
    else { sx = q.w * cell / F.W; sy = q.h * cell / F.H; X0 = ox; Y0 = oy; }
    ctx.save(); ctx.globalAlpha = 0.4;
    ctx.drawImage(T.img, X0 + (pl.cx - T.pw * pl.s / 2) * sx, Y0 + (pl.cy - T.ph * pl.s / 2) * sy, T.pw * pl.s * sx, T.ph * pl.s * sy);
    ctx.restore();
  }
  function drawFab() {
    const q = T.q, sv = solve();
    q.cells.set(sv.cells);
    if (T.poly) drawPolyFabric(fab, q, { tiles: T.tiles });
    else drawFabric(fab, q, { reps: T.reps || q.repeat.count, tiles: T.tiles });
    $('#stInfo').textContent = 'The fabric, as it will be crocheted.';
  }
  let raf = 0;
  function changed() {
    T.solved = null; if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); });
    $('#stUndo').disabled = !T.hist.length; $('#stRedo').disabled = !T.redo.length;
  }

  // ---------------- pointer ----------------
  function hitAt(e) {
    const rc = cv.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top, q = T.q;
    if (T.poly) { const h = polyHit(q, (mx - ox) / cell, -(my - oy) / cell); return h; }
    const x = Math.floor((mx - ox) / cell), r = q.h - 1 - Math.floor((my - oy) / cell);
    return r >= 0 && r < q.h && x >= 0 && x < q.w ? { r, x } : null;
  }
  let drag = null;
  // touch: one finger paints (after a short wait), two fingers move and pinch-zoom
  const touches = new Map();
  let pending = null, pendingT = 0, gesture = null, gestureLock = false;
  const two = () => { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const firePending = () => { clearTimeout(pendingT); const p = pending; pending = null; if (p) cvDown(p); };
  cv.style.touchAction = 'none';
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return cvDown(e);
    e.preventDefault();
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      clearTimeout(pendingT); pending = null;
      if (drag && drag.snapped0) { restore(T.hist.pop()); changed(); }
      drag = null;
      const q = two(); gesture = { d0: Math.max(q.d, 1), z0: T.zoom, x: q.x, y: q.y };
      return;
    }
    if (touches.size > 2 || gestureLock) return;
    pending = { clientX: e.clientX, clientY: e.clientY, button: 0, pointerId: e.pointerId };
    pendingT = setTimeout(firePending, 90);
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture) {
      const q = two();
      T.zoom = clamp(gesture.z0 * q.d / gesture.d0, 0.5, 8); draw();
      stage.scrollLeft -= q.x - gesture.x; stage.scrollTop -= q.y - gesture.y;
      gesture.x = q.x; gesture.y = q.y;
      e.stopImmediatePropagation(); return;
    }
    if (gestureLock) { e.stopImmediatePropagation(); return; }
    if (pending && Math.hypot(e.clientX - pending.clientX, e.clientY - pending.clientY) > 5) firePending();
  });
  const touchUp = (e, cancel) => {
    if (e.pointerType !== 'touch') return;
    if (pending && pending.pointerId === e.pointerId) { if (cancel) { clearTimeout(pendingT); pending = null; } else firePending(); }
    touches.delete(e.pointerId);
    if (gesture && touches.size < 2) { gesture = null; gestureLock = touches.size > 0; }
    if (!touches.size) gestureLock = false;
  };
  cv.addEventListener('pointerup', e => touchUp(e)); cv.addEventListener('pointercancel', e => touchUp(e, true));
  const capture = id => { try { cv.setPointerCapture(id); } catch {} };
  function cvDown(e) {
    if (e.button !== 0) return;
    const h = hitAt(e);
    if (T.tool === 'move') {
      if (!T.img) { toast('Load a picture first'); return; }
      drag = { move: true, x: e.clientX, y: e.clientY, ox: T.pic.ox, oy: T.pic.oy, snapped: false };
      capture(e.pointerId); return;
    }
    if (!h) return;
    snap();
    if (T.tool === 'fill') { fill(h); T.edited = true; changed(); return; }
    if (T.tool === 'pick') { T.brush = T.want[h.r * T.q.w + h.x]; syncTools(); return; }
    drag = { last: h, lx: e.clientX, ly: e.clientY };
    drag.snapped0 = true;
    paintAt(h); T.edited = true; changed();
    capture(e.pointerId);
  }
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.move) {
      const F = frame(), rc = cv.getBoundingClientRect();
      const span = T.poly ? (2 * geo().ext + 1) * cell : T.q.w * cell;
      const spanY = T.poly ? span : T.q.h * cell;
      T.pic.ox = drag.ox + (e.clientX - drag.x) / span;
      T.pic.oy = drag.oy + (e.clientY - drag.y) / spanY;
      void F; void rc;
      resample(!drag.snapped); drag.snapped = true;
      return;
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(e.clientX - drag.lx, e.clientY - drag.ly) / Math.max(2, cell / 2)));
    for (let i = 1; i <= steps; i++) {
      const h = hitAt({ clientX: drag.lx + (e.clientX - drag.lx) * i / steps, clientY: drag.ly + (e.clientY - drag.ly) * i / steps });
      if (h && (h.r !== drag.last.r || h.x !== drag.last.x)) { paintAt(h); drag.last = h; }
    }
    drag.lx = e.clientX; drag.ly = e.clientY;
    changed();
  });
  const end = () => { drag = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointermove', e => {
    const h = !drag && hitAt(e);
    if (h) $('#stHover').textContent = T.poly ? `Round ${h.r + 1}` : `Row ${h.r + 1} · stitch ${T.q.w - h.x}`;
  });
  stage.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); T.zoom = clamp(T.zoom * Math.exp(-e.deltaY * 0.01), 0.5, 8); draw();
  }, { passive: false });
  new ResizeObserver(() => dlg.open && draw()).observe(stage);

  // ---------------- the form ----------------
  function syncForm() {
    $('#stW').value = T.w; $('#stH').value = T.h;
    $('#stT').value = T.pic.t; $('#stInv').checked = T.pic.inv; $('#stOutline').checked = T.pic.outline;
    $('#stZoomPic').value = T.pic.zoom; $('#stShowPic').checked = T.pic.show;
    $$('#stFit button').forEach(b => b.classList.toggle('on', b.dataset.v === T.pic.fit));
    $$('#stSrc button').forEach(b => b.classList.toggle('on', b.dataset.v === T.src));
    $('#stPicBox').hidden = T.src !== 'picture';
    $$('.st-flat').forEach(el => (el.hidden = T.poly)); $$('.st-poly').forEach(el => (el.hidden = !T.poly));
    $('#stRep').value = T.sym.rep || '';
    $('#stMx').checked = T.sym.mx; $('#stMy').checked = T.sym.my; $('#stSides').checked = T.sym.sides; $('#stMside').checked = T.sym.mside;
    $$('#stKeepX button').forEach(b => b.classList.toggle('on', b.dataset.v === T.sym.keepX));
    $$('#stKeepY button').forEach(b => b.classList.toggle('on', b.dataset.v === T.sym.keepY));
    $('#stMarks').checked = T.marks;
    $('#stUndo').disabled = !T.hist.length; $('#stRedo').disabled = !T.redo.length;
    syncTools();
  }
  function syncTools() {
    $$('#stTools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === T.tool));
    $$('#stTools [data-brush]').forEach(b => b.classList.toggle('on', +b.dataset.brush === T.brush));
    $$('#stTools [data-size]').forEach(b => b.classList.toggle('on', +b.dataset.size === T.size));
    const ys = getP().yarns;
    $$('#stTools [data-brush]').forEach(b => { const y = ys[+b.dataset.brush]; if (y) { b.style.background = y.hex; b.style.color = inkOf(y.hex); b.textContent = y.letter; } });
    $$('#stView button').forEach(b => b.classList.toggle('on', b.dataset.v === T.view));
    $('#stFabOpts').hidden = T.view !== 'fabric';
    $('#stRepsL').hidden = T.poly; $('#stTilesL').hidden = T.poly && getP().poly.n !== 4;
  }
  function inkOf(hex) { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 150 ? '#1d1b22' : '#fff'; }
  function fitRows() {
    if (!T.img) return;
    const g = getP().gauge;
    T.h = clamp(Math.round(T.w * T.ph / T.pw * (g.rows / g.st)), 4, 600);
    $('#stH').value = T.h;
  }
  const after = () => { syncForm(); changed(); };

  $$('#stTools [data-tool]').forEach(b => b.onclick = () => { T.tool = b.dataset.tool; syncTools(); });
  $$('#stTools [data-brush]').forEach(b => b.onclick = () => { T.brush = +b.dataset.brush; if (!['paint', 'fill'].includes(T.tool)) T.tool = 'paint'; syncTools(); });
  $$('#stTools [data-size]').forEach(b => b.onclick = () => { T.size = +b.dataset.size; syncTools(); });
  $$('#stView button').forEach(b => b.onclick = () => { T.view = b.dataset.v; syncTools(); draw(); });
  $$('#stSrc button').forEach(b => b.onclick = () => {
    const v = b.dataset.v;
    if (v === 'picture' && !T.img) { $('#stFile').click(); return; }
    T.src = v; resample(true); syncForm();
  });
  $('#stDrop').onclick = () => $('#stFile').click();
  $('#stFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) setPicture(f); });
  ['dragover', 'dragenter'].forEach(t => dlg.addEventListener(t, e => { e.preventDefault(); $('#stDrop').classList.add('over'); }));
  dlg.addEventListener('dragleave', () => $('#stDrop').classList.remove('over'));
  dlg.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); $('#stDrop').classList.remove('over'); const f = e.dataTransfer.files[0]; if (f && f.type.startsWith('image/')) setPicture(f); });
  // picture settings re-read the picture (her edits come back with Undo)
  let picTimer = 0;
  const repic = () => { clearTimeout(picTimer); picTimer = setTimeout(() => { if (T.src === 'picture' && T.img) resample(true); }, 60); };
  $('#stT').addEventListener('input', e => { T.pic.t = +e.target.value; repic(); });
  $('#stInv').addEventListener('change', e => { T.pic.inv = e.target.checked; repic(); });
  $('#stOutline').addEventListener('change', e => { T.pic.outline = e.target.checked; repic(); });
  $('#stZoomPic').addEventListener('input', e => { T.pic.zoom = +e.target.value; repic(); });
  $$('#stFit button').forEach(b => b.onclick = () => { T.pic.fit = b.dataset.v; T.pic.zoom = 1; T.pic.ox = T.pic.oy = 0; syncForm(); repic(); });
  $('#stCentre').onclick = () => { T.pic.zoom = 1; T.pic.ox = T.pic.oy = 0; syncForm(); repic(); };
  $('#stShowPic').addEventListener('change', e => { T.pic.show = e.target.checked; draw(); });
  $('#stMarks').addEventListener('change', e => { T.marks = e.target.checked; draw(); });
  // size
  const sizeChanged = () => { if (T.src === 'picture' && T.img && !T.edited) resample(true); else rescale(); syncForm(); };
  $('#stW').addEventListener('change', e => { T.w = clamp(Math.round(+e.target.value || 4), 4, 400); if (T.img && $('#stKeep').checked) fitRows(); sizeChanged(); });
  $('#stH').addEventListener('change', e => { T.h = clamp(Math.round(+e.target.value || 4), T.poly ? 3 : 4, T.poly ? 80 : 600); $('#stKeep').checked = false; sizeChanged(); });
  $('#stKeep').addEventListener('change', () => { if ($('#stKeep').checked) { fitRows(); sizeChanged(); } });
  $('#stSameSize').onclick = () => { const p = getP(); T.w = p.w; T.h = p.h; if (p.repeat.count > 1 && !p.repeat.pre) T.sym.rep = p.repeat.size; $('#stKeep').checked = false; sizeChanged(); };
  // cleanup
  $$('[data-clean]').forEach(b => b.onclick = () => { snap(); const msg = clean[b.dataset.clean](); T.edited = true; after(); toast(msg); });
  // symmetry
  $('#stMx').addEventListener('change', e => { T.sym.mx = e.target.checked; after(); });
  $('#stMy').addEventListener('change', e => { T.sym.my = e.target.checked; after(); });
  $('#stSides').addEventListener('change', e => { T.sym.sides = e.target.checked; after(); });
  $('#stMside').addEventListener('change', e => { T.sym.mside = e.target.checked; after(); });
  $('#stRep').addEventListener('change', e => {
    snap(); const v = Math.round(+e.target.value || 0);
    T.sym.rep = v >= 2 && v < T.w ? v : 0;
    const old = T.want; T.q = template(); T.want = old; after();
  });
  $$('#stKeepX button').forEach(b => b.onclick = () => { T.sym.keepX = b.dataset.v; syncForm(); });
  $$('#stKeepY button').forEach(b => b.onclick = () => { T.sym.keepY = b.dataset.v; syncForm(); });
  $('#stMatch').onclick = matchSymmetry;
  // preview options
  $('#stReps').addEventListener('input', e => { T.reps = clamp(+e.target.value || 0, 0, 40); draw(); });
  $('#stTiles').addEventListener('input', e => { T.tiles = clamp(+e.target.value || 1, 1, 6); draw(); });
  $('#stZoomIn').onclick = () => { T.zoom = clamp(T.zoom * 1.4, 0.5, 8); draw(); };
  $('#stZoomOut').onclick = () => { T.zoom = clamp(T.zoom / 1.4, 0.5, 8); draw(); };
  $('#stZoomFit').onclick = () => { T.zoom = 1; draw(); };
  $('#stUndo').onclick = () => { undo(); syncForm(); };
  $('#stRedo').onclick = () => { redo(); syncForm(); };
  dlg.addEventListener('keydown', e => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); syncForm(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); syncForm(); return; }
    if (mod) return;
    if (k === 'a') { T.brush = 0; syncTools(); }
    else if (k === 'b') { T.brush = 1; syncTools(); }
    else if (k === 'p') { T.tool = 'paint'; syncTools(); }
    else if (k === 'f') { T.tool = 'fill'; syncTools(); }
    else if (k === 'm') { T.tool = 'move'; syncTools(); }
    else if (k === 'x') { T.brush ^= 1; syncTools(); }
    else if (k >= '1' && k <= '4') { T.size = +k; syncTools(); }
    else return;
    e.preventDefault();
  });
  $('#stCancel').onclick = () => dlg.close();
  $('#stMake').onclick = () => {
    const sv = solve(), q = T.q, poly = T.poly, w = T.w, h = T.h, rep = T.sym.rep && T.sym.rep < T.w ? T.sym.rep : 0;
    commit(p => {
      if (poly) {
        if (p.h !== q.h) M.relayoutPoly(p, { n: p.poly.n, s1: p.poly.s1, rounds: q.h });
      } else if (rep) {
        const count = Math.floor(w / rep);
        M.relayout(p, { pre: 0, size: rep, count, postN: w - rep * count, rows: h });
        p.link = true;
      } else if (w === p.w) {
        if (h !== p.h) M.relayout(p, { pre: p.repeat.pre, size: p.repeat.size, count: p.repeat.count, postN: M.post(p), rows: h });
      } else M.relayout(p, { pre: 0, size: w, count: 1, postN: 0, rows: h });
      p.cells = sv.cells.slice();
      p.rowYarn = [...q.rowYarn];
      p.fpOv = {};
    }, sv.bad);
    dlg.close();
  };

  // ---------------- open ----------------
  function open(file) {
    const p = getP();
    T.poly = M.isPoly(p);
    T.w = p.w; T.h = p.h;
    if (!T.poly && p.link && p.repeat.count > 1 && !p.repeat.pre) T.sym.rep = p.repeat.size; else T.sym.rep = 0;
    T.hist = []; T.redo = []; T.view = 'design'; T.zoom = 1;
    T.src = file ? 'picture' : (T.img ? 'picture' : 'chart');
    T.q = template();
    T.want = T.src === 'chart' ? fromChart() : (T.img ? fromPicture() : new Uint8Array(T.q.w * T.q.h));
    $('#stKeep').checked = false;
    dlg.showModal();
    syncForm(); changed();
    if (file) setPicture(file);
  }
  return { open };
}
