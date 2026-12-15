// Tinna — seeds: an everyday object turned into a crochetable mosaic design.
// No DOM here (it runs in tests too). The steps, in order:
//   cells()    the picture averaged into stitches (row 0 = the bottom row)
//   subject()  what stands out from its surroundings (or from inside a circle
//              she drew round it with her finger)
//   design()   arranged (as it is, mirrored, kaleidoscope, repeated) and drawn
//              in a style (natural, Nordic, Bauhaus, line, negative)
//   crochetable()  made workable: no two DCs on top of each other
import { otsu, despeck } from './photo.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const STYLES = [
  { id: 'natural', name: 'Natural', note: 'the shape as it is' },
  { id: 'nordic', name: 'Nordic', note: 'clean 45° steps' },
  { id: 'bauhaus', name: 'Bauhaus', note: 'blocks and right angles' },
  { id: 'line', name: 'Line', note: 'only the outline' },
  { id: 'negative', name: 'Negative', note: 'cut out of a solid block' },
];
export const LAYOUTS = [
  { id: 'whole', name: 'As it is' },
  { id: 'mirror', name: 'Mirror' },
  { id: 'kaleido', name: 'Kaleidoscope' },
  { id: 'repeat', name: 'Repeat ×3' },
];

// grid height for a width, a picture aspect (w / h) and a gauge
export function gridHeight(gw, aspect, gauge) {
  const g = gauge || { st: 20, rows: 20 };
  return clamp(Math.round(gw / aspect * g.rows / g.st), 6, 400);
}

// image data (top-left origin) → average colour of each stitch
export function cells(img, gw, gh) {
  const { data, width: W, height: H } = img;
  const rgb = new Float32Array(gw * gh * 3);
  for (let r = 0; r < gh; r++) {
    const ya = Math.floor((gh - 1 - r) / gh * H), yb = Math.max(ya + 1, Math.floor((gh - r) / gh * H));
    for (let x = 0; x < gw; x++) {
      const xa = Math.floor(x / gw * W), xb = Math.max(xa + 1, Math.floor((x + 1) / gw * W));
      const sy = Math.max(1, Math.floor((yb - ya) / 3)), sx = Math.max(1, Math.floor((xb - xa) / 3));
      let a = 0, b = 0, c = 0, n = 0;
      for (let y = ya; y < yb; y += sy) for (let xx = xa; xx < xb; xx += sx) {
        const i = (Math.min(H - 1, y) * W + Math.min(W - 1, xx)) * 4;
        a += data[i]; b += data[i + 1]; c += data[i + 2]; n++;
      }
      const o = (r * gw + x) * 3;
      rgb[o] = a / n; rgb[o + 1] = b / n; rgb[o + 2] = c / n;
    }
  }
  return { rgb, gw, gh };
}

// point in polygon (points in 0..1 of the picture, top-left origin)
export function inPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function median(vals) {
  if (!vals.length) return 0;
  const s = Float32Array.from(vals).sort();
  return s[s.length >> 1];
}
const DMAX = Math.sqrt(2 * 255 * 255 + 4 * 255 * 255 + 3 * 255 * 255);
function dist(rgb, o, c) {
  const dr = rgb[o] - c[0], dg = rgb[o + 1] - c[1], db = rgb[o + 2] - c[2];
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / DMAX;
}

// What stands out from its surroundings. The surroundings are the edge of the
// picture, or the ring just outside the circle she drew. prev (the last
// frame's distances) steadies the live view.
export function subject(C, lasso = null, prev = null) {
  const { rgb, gw, gh } = C, n = gw * gh;
  const inside = new Uint8Array(n).fill(1);
  if (lasso && lasso.length > 2) for (let r = 0; r < gh; r++) for (let x = 0; x < gw; x++)
    inside[r * gw + x] = inPoly(lasso, (x + 0.5) / gw, (gh - 1 - r + 0.5) / gh) ? 1 : 0;
  const ring = [];
  if (lasso && lasso.length > 2) {
    for (let r = 0; r < gh; r++) for (let x = 0; x < gw; x++) {
      const i = r * gw + x;
      if (inside[i]) continue;
      for (const [rr, xx] of [[r + 1, x], [r - 1, x], [r, x + 1], [r, x - 1], [r + 2, x], [r - 2, x], [r, x + 2], [r, x - 2]])
        if (rr >= 0 && rr < gh && xx >= 0 && xx < gw && inside[rr * gw + xx]) { ring.push(i); break; }
    }
  }
  if (ring.length < 4) {
    ring.length = 0;
    for (let x = 0; x < gw; x++) ring.push(x, (gh - 1) * gw + x);
    for (let r = 1; r < gh - 1; r++) ring.push(r * gw, r * gw + gw - 1);
  }
  const bg = [0, 1, 2].map(k => median(ring.map(i => rgb[i * 3 + k])));
  let d = new Float32Array(n), max = 0;
  for (let i = 0; i < n; i++) { d[i] = dist(rgb, i * 3, bg); if (d[i] > max) max = d[i]; }
  if (prev && prev.length === n) for (let i = 0; i < n; i++) d[i] = 0.55 * d[i] + 0.45 * prev[i];
  const mask = new Uint8Array(n);
  if (max > 0.05) {
    const norm = Float32Array.from(d, v => Math.min(1, v / max));
    const t = Math.max(otsu(norm) * max, 0.07);
    for (let i = 0; i < n; i++) mask[i] = inside[i] && d[i] > t ? 1 : 0;
    despeck(mask, gw, gh, Math.max(2, Math.round(n / 400)));
    if (lasso) for (let i = 0; i < n; i++) if (!inside[i]) mask[i] = 0;
  }
  const fgCells = []; for (let i = 0; i < n; i++) if (mask[i]) fgCells.push(i);
  const fg = fgCells.length ? [0, 1, 2].map(k => median(fgCells.map(i => rgb[i * 3 + k]))) : bg.map(v => 255 - v);
  return { mask, d, bg, fg };
}

// ---------------- shapes ----------------
function grow(m, w, h, eight, on) {
  // on = 1: dilate (any neighbour on); on = 0: erode (any neighbour off)
  const out = m.slice();
  const N = eight ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let r = 0; r < h; r++) for (let x = 0; x < w; x++) {
    const i = r * w + x;
    if (m[i] === on) continue;
    for (const [a, b] of N) {
      const rr = r + a, xx = x + b;
      if (rr < 0 || rr >= h || xx < 0 || xx >= w) continue;
      if (m[rr * w + xx] === on) { out[i] = on; break; }
    }
  }
  return out;
}
const times = (f, k, m) => { for (let i = 0; i < k; i++) m = f(m); return m; };
export function openClose(m, w, h, r, eight) {
  const dil = a => grow(a, w, h, eight, 1), ero = a => grow(a, w, h, eight, 0);
  m = times(dil, r, times(ero, r, m));
  return times(ero, r, times(dil, r, m));
}
export function outline(m, w, h) {
  const out = new Uint8Array(m.length);
  for (let r = 0; r < h; r++) for (let x = 0; x < w; x++) {
    if (!m[r * w + x]) continue;
    if ([[r + 1, x], [r - 1, x], [r, x + 1], [r, x - 1]].some(([rr, xx]) => rr < 0 || rr >= h || xx < 0 || xx >= w || !m[rr * w + xx]))
      out[r * w + x] = 1;
  }
  return out;
}
function blocks(m, w, h, b) {
  const out = new Uint8Array(m.length);
  const ox = Math.floor((w % b) / 2), oy = Math.floor((h % b) / 2);
  for (let by = -oy; by < h; by += b) for (let bx = -ox; bx < w; bx += b) {
    let on = 0, n = 0;
    for (let r = Math.max(0, by); r < Math.min(h, by + b); r++) for (let x = Math.max(0, bx); x < Math.min(w, bx + b); x++) { on += m[r * w + x]; n++; }
    const v = n && on * 2 >= n ? 1 : 0;
    for (let r = Math.max(0, by); r < Math.min(h, by + b); r++) for (let x = Math.max(0, bx); x < Math.min(w, bx + b); x++) out[r * w + x] = v;
  }
  return out;
}
export function bbox(m, w, h) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let r = 0; r < h; r++) for (let x = 0; x < w; x++) if (m[r * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, r); y1 = Math.max(y1, r); }
  return x1 < 0 ? null : { x0, x1, y0, y1 };
}
function negative(m, w, h) {
  const b = bbox(m, w, h); if (!b) return m.slice();
  const k = Math.max(2, Math.round(w / 18));
  const x0 = Math.max(0, b.x0 - k), x1 = Math.min(w - 1, b.x1 + k), y0 = Math.max(0, b.y0 - k), y1 = Math.min(h - 1, b.y1 + k);
  const out = new Uint8Array(m.length);
  for (let r = y0; r <= y1; r++) for (let x = x0; x <= x1; x++) out[r * w + x] = m[r * w + x] ? 0 : 1;
  return out;
}
export function style(m, w, h, id) {
  const r = Math.max(1, Math.round(w / 30));
  if (id === 'nordic') return openClose(m, w, h, r + 1, false);
  if (id === 'bauhaus') return blocks(openClose(m, w, h, 1, true), w, h, Math.max(2, Math.round(w / 14)));
  if (id === 'line') return outline(openClose(m, w, h, 1, false), w, h);
  if (id === 'negative') return negative(openClose(m, w, h, 1, false), w, h);
  return m.slice();
}

const flipX = (m, w, h) => { const o = new Uint8Array(m.length); for (let r = 0; r < h; r++) for (let x = 0; x < w; x++) o[r * w + x] = m[r * w + w - 1 - x]; return o; };
const flipY = (m, w, h) => { const o = new Uint8Array(m.length); for (let r = 0; r < h; r++) for (let x = 0; x < w; x++) o[r * w + x] = m[(h - 1 - r) * w + x]; return o; };
const union = (...ms) => { const o = ms[0].slice(); for (const m of ms.slice(1)) for (let i = 0; i < o.length; i++) o[i] |= m[i]; return o; };

// nearest-stitch resize of a part of a mask
function resample(m, w, b, nw, nh) {
  const out = new Uint8Array(nw * nh), bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
  for (let r = 0; r < nh; r++) for (let x = 0; x < nw; x++) {
    const sx = b.x0 + Math.min(bw - 1, Math.floor((x + 0.5) / nw * bw)), sy = b.y0 + Math.min(bh - 1, Math.floor((r + 0.5) / nh * bh));
    out[r * nw + x] = m[sy * w + sx];
  }
  return out;
}

// the design: { want (1 = pattern colour), w, h, rep (repeat width or 0) }
export function design(mask, gw, gh, { styleId = 'natural', layout = 'whole' } = {}) {
  let m = mask.slice();
  if (layout === 'repeat') {
    const b = bbox(m, gw, gh) || { x0: 0, x1: gw - 1, y0: 0, y1: gh - 1 };
    const mw = Math.max(10, Math.round(gw / 3)), pad = Math.max(1, Math.round(mw / 10));
    const iw = mw - 2 * pad, bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
    const ih = clamp(Math.round(iw * bh / bw), 4, gh);
    const mh = ih + 2 * pad;
    const inner = resample(m, gw, b, iw, ih), mot = new Uint8Array(mw * mh);
    for (let r = 0; r < ih; r++) for (let x = 0; x < iw; x++) mot[(r + pad) * mw + x + pad] = inner[r * iw + x];
    const st = style(mot, mw, mh, styleId);
    const out = new Uint8Array(mw * 3 * mh);
    for (let r = 0; r < mh; r++) for (let k = 0; k < 3; k++) for (let x = 0; x < mw; x++) out[r * mw * 3 + k * mw + x] = st[r * mw + x];
    return { want: out, w: mw * 3, h: mh, rep: mw };
  }
  if (layout === 'mirror') m = union(m, flipX(m, gw, gh));
  if (layout === 'kaleido') { const fx = flipX(m, gw, gh); m = union(m, fx, flipY(m, gw, gh), flipY(fx, gw, gh)); }
  return { want: style(m, gw, gh, styleId), w: gw, h: gh, rep: 0 };
}

// Make a design workable. A stitch that shows its row's other colour is a DC
// from the row above, and two can't stack. The first and last rows are
// background, and the chart has an odd number of rows.
export function crochetable(want, w, h) {
  // the first row is background: a pattern stitch there would need a DC
  // into the foundation chain
  let low = false; for (let x = 0; x < w; x++) if (want[x]) low = true;
  if (low) { const w2 = new Uint8Array(w * (h + 1)); w2.set(want, w); want = w2; h++; }
  if (h % 2 === 0) { const w2 = new Uint8Array(w * (h + 1)); w2.set(want); want = w2; h++; }
  else want = want.slice();
  // and so is the last row: nothing above it can cover it
  let high = false; for (let x = 0; x < w; x++) if (want[(h - 1) * w + x]) high = true;
  if (high) { const w2 = new Uint8Array(w * (h + 2)); w2.set(want); want = w2; h += 2; }
  // Where two would stack, one of the two stitches changes colour. If one of
  // them is part of a thin line (of either colour), the other one changes, so
  // the line gets a stitch thicker instead of breaking. Otherwise the pattern
  // colour wins, which keeps the edges of shapes clean.
  const same = (i, r, x) => {
    let n = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const rr = r + a, xx = x + b;
      if ((a || b) && rr >= 0 && rr < h && xx >= 0 && xx < w && want[rr * w + xx] === want[i]) n++;
    }
    return n;
  };
  for (let r = 0; r + 1 < h; r++) for (let x = 0; x < w; x++) {
    const i = r * w + x, j = i + w;
    if (want[i] === r % 2 || want[j] === (r + 1) % 2) continue;
    const si = same(i, r, x), sj = same(j, r + 1, x);
    if (sj <= 3 && si > sj + 1) want[i] ^= 1;        // j is a thin line: keep it
    else if (si <= 3 && sj > si + 1) want[j] ^= 1;   // i is a thin line: keep it
    else if (want[i]) want[j] = 1; else want[i] = 1; // otherwise the pattern wins
  }
  return { want, h };
}

// the two yarns from the picture: background, then the object; pushed apart if
// they are too alike to read as two yarns
export function pickColours(bg, fg) {
  const L = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  let a = bg.slice(), b = fg.slice();
  const gap = Math.abs(L(a) - L(b));
  if (gap < 0.3) {
    const f = (0.3 - gap) * 1.2, lighter = L(a) >= L(b);
    const up = c => c.map(v => v + (255 - v) * f), down = c => c.map(v => v * (1 - f));
    if (lighter) { a = up(a); b = down(b); } else { a = down(a); b = up(b); }
  }
  const hex = q => '#' + q.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  return [hex(a), hex(b)];
}

// bits ↔ text, for storing a seed's thumbnail
export const toBits = a => Array.from(a, v => v ? '1' : '0').join('');
export const fromBits = s => Uint8Array.from(s, c => c === '1' ? 1 : 0);
