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

// ---------------- reading a chart ----------------
// A photo or screenshot of a mosaic chart is read square by square: the grid
// lines are found, each square's colour is read (X marks, numbers and lines
// are ink and ignored), the rows and columns of numbers round the edge are
// left out, and the thick lines give the repeat and the sections.
// img: { data, width, height } (top-left origin). Returns null if the
// picture is not a chart.
function valleys(lum, W, H, vertical, k) {
  // for each column (vertical lines) or row: the share of pixels that are
  // clearly darker than the pixels k away on both sides
  const n = vertical ? W : H, m = vertical ? H : W, out = new Float32Array(n);
  for (let a = k; a < n - k; a++) {
    let c = 0;
    for (let b = 0; b < m; b++) {
      const at = (p, q) => vertical ? lum[q * W + p] : lum[p * W + q];
      const v = at(a, b);
      if (v < 0.55 && v < at(a - k, b) - 0.18 && v < at(a + k, b) - 0.18) c++;
    }
    out[a] = c / m;
  }
  return out;
}
function lines(score) {
  let max = 0; for (const v of score) max = Math.max(max, v);
  if (max < 0.15) return [];
  const t = max * 0.35, out = [];
  for (let i = 0; i < score.length; i++) {
    if (score[i] < t) continue;
    let j = i, s = 0, w = 0;
    while (j < score.length && score[j] >= t) { s += j * score[j]; w += score[j]; j++; }
    out.push({ c: s / w, th: j - i, str: w });
    i = j;
  }
  return out;
}
// even out the lines: merge ones that are too close, fill a missing one
function regular(L) {
  if (L.length < 5) return null;
  const gaps = []; for (let i = 1; i < L.length; i++) gaps.push(L[i].c - L[i - 1].c);
  const s = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  const out = [L[0]];
  for (let i = 1; i < L.length; i++) {
    const g = L[i].c - out[out.length - 1].c;
    if (g < s * 0.55) { if (L[i].th > out[out.length - 1].th) out[out.length - 1] = L[i]; continue; }
    const n = Math.round(g / s);
    if (n > 1 && n <= 3 && Math.abs(g / n - s) < s * 0.2)
      for (let k = 1; k < n; k++) out.push({ c: out[out.length - 1].c + g / n, th: 1, str: 0, filled: true });
    out.push(L[i]);
  }
  // keep the longest run of even gaps
  let best = [0, 0], a = 0;
  for (let i = 1; i < out.length; i++) {
    const g = out[i].c - out[i - 1].c;
    if (g < s * 0.75 || g > s * 1.33) a = i;
    else if (i - a > best[1] - best[0]) best = [a, i];
  }
  const run = out.slice(best[0], best[1] + 1);
  return run.length >= 6 ? { L: run, s } : null;
}
export function readChart(img) {
  const { data, width: W, height: H } = img;
  if (W < 60 || H < 60) return null;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  const k = Math.max(3, Math.round(Math.max(W, H) / 160));
  const V = regular(lines(valleys(lum, W, H, true, k))), Hz = regular(lines(valleys(lum, W, H, false, k)));
  if (!V || !Hz) return null;
  if (V.s / Hz.s < 0.5 || V.s / Hz.s > 2 || V.s < 8 || Hz.s < 8) return null;
  const xs = V.L, ys = Hz.L, nc = xs.length - 1, nr = ys.length - 1;
  // read each square
  const cell = [];
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    const x0 = xs[c].c, x1 = xs[c + 1].c, y0 = ys[r].c, y1 = ys[r + 1].c;
    const ix = Math.max((x1 - x0) * 0.16, xs[c].th / 2 + 2), iy = Math.max((y1 - y0) * 0.16, ys[r].th / 2 + 2);
    const ax = Math.round(x0 + ix), bx = Math.round(x1 - Math.max(ix, xs[c + 1].th / 2 + 2));
    const ay = Math.round(y0 + iy), by = Math.round(y1 - Math.max(iy, ys[r + 1].th / 2 + 2));
    const R = [], G = [], B = [], aR = [], aG = [], aB = []; let ink = 0, n = 0;
    const st = Math.max(1, Math.floor((bx - ax) / 14));
    for (let y = ay; y < by; y += st) for (let x = ax; x < bx; x += st) {
      const i = y * W + x; n++;
      const p = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
      aR.push(p[0]); aG.push(p[1]); aB.push(p[2]);
      if (lum[i] < 0.3) { ink++; continue; }
      R.push(p[0]); G.push(p[1]); B.push(p[2]);
    }
    const solid = R.length < n * 0.3;   // a dark colour, not ink on a light square
    const col = solid ? [median(aR), median(aG), median(aB)] : [median(R), median(G), median(B)];
    cell.push({ col, ink: solid ? 0 : ink / Math.max(1, n) });
  }
  return chartFrom(cell, nc, nr, xs, ys);
}

// the squares' colours and ink → a chart: two colours, the edge numbers left
// out, thick lines as sections and repeat. xs / ys: the lines ({ th })
function chartFrom(cell, nc, nr, xs, ys) {
  // two colours: 2-means on the squares' colours
  const pts = cell.map(c => c.col);
  const L = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  let cen = [pts.reduce((a, b) => L(a) > L(b) ? a : b), pts.reduce((a, b) => L(a) < L(b) ? a : b)].map(c => c.slice());
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  let lab = new Uint8Array(pts.length);
  for (let it = 0; it < 10; it++) {
    lab = Uint8Array.from(pts, p => d2(p, cen[0]) <= d2(p, cen[1]) ? 0 : 1);
    for (let k2 = 0; k2 < 2; k2++) {
      const m = pts.filter((_, i) => lab[i] === k2);
      if (m.length) cen[k2] = [0, 1, 2].map(j => median(m.map(p => p[j])));
    }
  }
  if (Math.sqrt(d2(cen[0], cen[1])) < 40) return null;     // one colour: not a mosaic chart
  // leave out the rows and columns of numbers round the edge
  const inked = i => cell[i].ink > 0.012;
  let top = 0, bot = nr - 1, lef = 0, rig = nc - 1;
  const rowInk = r => { let n = 0; for (let c = lef; c <= rig; c++) if (inked(r * nc + c)) n++; return n / (rig - lef + 1); };
  const colInk = c => { let n = 0; for (let r = top; r <= bot; r++) if (inked(r * nc + c)) n++; return n / (bot - top + 1); };
  // a column of row numbers is often coloured in each row's yarn: it
  // alternates colour row by row
  const alternates = c => { let n = 0; for (let r = top; r < bot; r++) if (lab[r * nc + c] !== lab[(r + 1) * nc + c]) n++; return n >= (bot - top) * 0.9; };
  const sideCol = c => colInk(c) > 0.55 || (colInk(c) > 0.25 && alternates(c));
  for (let pass = 0; pass < 3; pass++) {
    if (bot - top > 4 && rowInk(bot) > 0.55) bot--;
    if (bot - top > 4 && rowInk(top) > 0.55) top++;
    if (rig - lef > 4 && sideCol(lef)) lef++;
    if (rig - lef > 4 && sideCol(rig)) rig--;
  }
  const w = rig - lef + 1, h = bot - top + 1;
  // the background is the colour of the first (bottom) row
  let c0 = 0; for (let c = lef; c <= rig; c++) c0 += lab[bot * nc + c] === 0 ? 1 : -1;
  const bg = c0 >= 0 ? 0 : 1;
  const want = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) want[r * w + c] = lab[(bot - r) * nc + lef + c] !== bg ? 1 : 0;
  const hex = q => '#' + q.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  // thick lines: sections (a line above row n) and the repeat
  const thick = arr => { const t = [...arr].map(l => l.th).sort((a, b) => a - b)[arr.length >> 1]; return arr.map(l => l.th >= t * 1.8 && l.th >= t + 2); };
  const tv = thick(xs), th = thick(ys);
  const sections = [];
  for (let r = 1; r < h; r++) if (th[bot - r + 1]) sections.push(r + 1);   // line between row r and r+1 → above row r+1 (1-based)
  const cuts = []; for (let c = lef + 1; c <= rig; c++) if (tv[c]) cuts.push(c - lef);
  // the X marks printed on the chart (ink on a square), row 0 = the bottom
  const marks = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) marks[r * w + c] = cell[(bot - r) * nc + lef + c].ink > 0.04 ? 1 : 0;
  return { want, w, h, cols: [hex(cen[bg]), hex(cen[1 - bg])], sections, cuts, marks, grid: { nc, nr, lef, rig, top, bot } };
}

// ---------------------------------------------------------------------------
// A chart in a camera photo. The lines are never quite level or parallel (the
// phone is turned a little, the page is further away at the top), so each line
// is found on its own, straight but at its own slant, and every square is read
// between its four corners. Light that falls off across the page is evened out.
// img: { data, width, height }. Returns what readChart returns, or null.
export function readChartPhoto(img) {
  const { data, width: W0, height: H0 } = img;
  if (W0 < 120 || H0 < 120) return null;
  // work at most 900 px across
  const f = Math.min(1, 900 / Math.max(W0, H0)), w = Math.round(W0 * f), h = Math.round(H0 * f);
  const L = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.min(W0 - 1, Math.round((x + 0.5) / f - 0.5)), sy = Math.min(H0 - 1, Math.round((y + 0.5) / f - 0.5));
    const i = (sy * W0 + sx) * 4;
    L[y * w + x] = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  }
  // a little softer first, so the grain of a camera photo is not taken for lines
  const Ls = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    let t = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) t += L[(y + dy) * w + x + dx];
    Ls[y * w + x] = t / 9;
  }
  // a dark line is darker than the paper on both sides of it (a blurred
  // photo has wider, softer lines, so look a little further out too)
  const vert = dir => {
    const out = new Float32Array(w * h);
    for (const k of [2, 3, 4, 5]) for (let y = k; y < h - k; y++) for (let x = k; x < w - k; x++) {
      const i = y * w + x, a = dir ? Ls[i - k] : Ls[i - k * w], b = dir ? Ls[i + k] : Ls[i + k * w];
      const side = Math.min(a, b), v = (side - Ls[i]) / Math.max(0.12, Math.max(a, b));
      if (v > out[i]) out[i] = v;
    }
    return out;
  };
  const DV = vert(true), DH = vert(false);
  // lines: x = x0 + t·(y − h/2) (or the same turned for rows), |t| ≤ 0.25
  const NT = 101, T = i => (i - 50) * 0.005;
  function hough(D, along, across, isV) {
    const acc = new Float32Array(NT * across), mid = along / 2;
    for (let q = 0; q < along; q++) for (let p = 0; p < across; p++) {
      const v = isV ? D[q * w + p] : D[p * w + q];
      if (v < 0.07) continue;
      for (let ti = 0; ti < NT; ti++) {
        const x0 = Math.round(p - T(ti) * (q - mid));
        if (x0 >= 0 && x0 < across) acc[ti * across + x0] += v;
      }
    }
    // the strongest places, each the best in its neighbourhood
    let max = 0; for (const v of acc) max = Math.max(max, v);
    if (!max) return null;
    const peaks = [];
    for (let ti = 0; ti < NT; ti++) for (let x0 = 1; x0 < across - 1; x0++) {
      const v = acc[ti * across + x0];
      if (v < max * 0.04) continue;
      let best = true;
      for (let dt = -3; dt <= 3 && best; dt++) for (let dx = -2; dx <= 2; dx++) {
        const t2 = ti + dt, x2 = x0 + dx;
        if (!(dt || dx) || t2 < 0 || t2 >= NT || x2 < 0 || x2 >= across) continue;
        // a flat top counts once: a tie goes to the first of the two
        const o = acc[t2 * across + x2], before = dt < 0 || (dt === 0 && dx < 0);
        if (o > v || (before && o === v)) { best = false; break; }
      }
      if (best) peaks.push({ x0, ti, v });
    }
    // thick lines and the chart's edge are far stronger than the thin ones, so
    // the cut is set from a typical line, not the strongest
    const vs = peaks.map(P => P.v).sort((a, b) => b - a);
    const typical = vs[Math.min(vs.length - 1, 12)] || 0;
    for (let i = peaks.length - 1; i >= 0; i--) if (peaks[i].v < typical * 0.45) peaks.splice(i, 1);
    if (peaks.length < 6) return null;
    // the lines of one grid lean together: their slant changes evenly across
    // the page (t = a + b·x0). Find that, and keep the lines that agree.
    let fit = null;
    const strong = peaks.slice().sort((a, b) => b.v - a.v).slice(0, 60);
    for (let i = 0; i < strong.length; i++) for (let j = i + 1; j < strong.length; j++) {
      const A = strong[i], B = strong[j];
      if (Math.abs(A.x0 - B.x0) < across * 0.15) continue;
      const bb = (B.ti - A.ti) / (B.x0 - A.x0), aa = A.ti - bb * A.x0;
      let sc = 0; for (const P of peaks) if (Math.abs(aa + bb * P.x0 - P.ti) <= 2.5) sc += P.v;
      if (!fit || sc > fit.sc) fit = { aa, bb, sc };
    }
    if (!fit) return null;
    const ok = peaks.filter(P => Math.abs(fit.aa + fit.bb * P.x0 - P.ti) <= 2.5).sort((a, b) => a.x0 - b.x0);
    // one line per place: the stronger of two that are very close
    const lines = [];
    for (const P of ok) {
      const last = lines[lines.length - 1];
      if (last && P.x0 - last.c < 3) { if (P.v > last.str) { last.c = P.x0; last.str = P.v; last.ti = P.ti; } continue; }
      lines.push({ c: P.x0, str: P.v, ti: P.ti });
    }
    // thickness: how wide the line is in the accumulator at half its height
    for (const l of lines) {
      let th = 1; const row = l.ti * across, half = acc[row + l.c] * 0.5;
      for (let x = l.c + 1; x < across && acc[row + x] >= half; x++) th++;
      for (let x = l.c - 1; x >= 0 && acc[row + x] >= half; x--) th++;
      l.th = th;
    }
    if (readChartPhoto.debug) (readChartPhoto.debug[isV ? 'v' : 'h'] = { peaks: peaks.length, ok: ok.length, lines: lines.map(l => [l.c, l.ti, l.th, Math.round(l.str)]), fit });
    // lines too close together for the grid's spacing: keep the one that falls
    // where the grid says a line should be (row numbers and X marks beside a
    // line make short false ones, sometimes stronger than the real line)
    let kept = lines;
    for (let pass = 0; pass < 2 && kept.length > 6; pass++) {
      const gaps = []; for (let i = 1; i < kept.length; i++) gaps.push(kept[i].c - kept[i - 1].c);
      const sp = gaps.filter(g => g > 4).sort((a, b) => a - b)[gaps.length >> 1] || gaps[0];
      const groups = [];
      for (const l of kept) {
        const g = groups[groups.length - 1];
        if (g && l.c - g[0].c < sp * 0.6) g.push(l); else groups.push([l]);
      }
      const pick = g => g.reduce((a, b) => b.str > a.str ? b : a);
      const rep = groups.map(g => g.length === 1 ? g[0] : null);
      for (let i = 0; i < groups.length; i++) {
        if (rep[i]) continue;
        const left = i > 0 ? (rep[i - 1] || pick(groups[i - 1])) : null;
        const right = i < groups.length - 1 ? (rep[i + 1] || pick(groups[i + 1])) : null;
        const want = left && left.c + sp * 1.4 > groups[i][0].c ? left.c + sp : right ? right.c - sp : null;
        rep[i] = want == null ? pick(groups[i])
          : groups[i].reduce((a, b) => Math.abs(b.c - want) < Math.abs(a.c - want) - 1 || (Math.abs(Math.abs(b.c - want) - Math.abs(a.c - want)) <= 1 && b.str > a.str) ? b : a);
      }
      kept = rep;
    }
    const reg = regular(kept);
    if (!reg) return null;
    const tOf = x0 => T(fit.aa + fit.bb * x0);
    return reg.L.map(l => ({ c: l.c, t: tOf(l.c), th: l.th || 1 }));
  }
  const xs = hough(DV, h, w, true), ys = hough(DH, w, h, false);
  if (!xs || !ys) return null;
  const sV = (xs[xs.length - 1].c - xs[0].c) / (xs.length - 1), sH = (ys[ys.length - 1].c - ys[0].c) / (ys.length - 1);
  // a chart's squares are close to square, even in a slanted photo
  if (sV / sH < 0.66 || sV / sH > 1.5 || sV < 6 || sH < 6) return null;
  // a chart is a real part of the picture, not a few lines in the grain
  if (xs[xs.length - 1].c - xs[0].c < w * 0.25 || ys[ys.length - 1].c - ys[0].c < h * 0.25) return null;
  // where column line i meets row line j (in the small picture)
  const cx = w / 2, cy = h / 2;
  const meet = (V, Hl) => {
    const x = (V.c + V.t * (Hl.c - cy - Hl.t * cx)) / (1 - V.t * Hl.t);
    return [x, Hl.c + Hl.t * (x - cx)];
  };
  const nc = xs.length - 1, nr = ys.length - 1;
  const P = ys.map(Hl => xs.map(V => meet(V, Hl)));
  // the paper's own white, so a dim photo reads like a bright one
  const lums = []; for (let i = 0; i < L.length; i += 7) lums.push(L[i]);
  lums.sort((a, b) => a - b);
  const white = Math.max(0.25, lums[Math.floor(lums.length * 0.92)]);
  const cell = [];
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    const p00 = P[r][c], p10 = P[r][c + 1], p01 = P[r + 1][c], p11 = P[r + 1][c + 1];
    const R = [], G = [], B = [], aR = [], aG = [], aB = [], px = []; let ink = 0, n = 0;
    for (let iy = 0; iy < 7; iy++) for (let ix = 0; ix < 7; ix++) {
      const u = 0.2 + ix * 0.1, v = 0.2 + iy * 0.1;
      const x = ((1 - u) * (1 - v) * p00[0] + u * (1 - v) * p10[0] + (1 - u) * v * p01[0] + u * v * p11[0]) / f;
      const y = ((1 - u) * (1 - v) * p00[1] + u * (1 - v) * p10[1] + (1 - u) * v * p01[1] + u * v * p11[1]) / f;
      const X = clamp(Math.round(x), 0, W0 - 1), Y = clamp(Math.round(y), 0, H0 - 1), i = (Y * W0 + X) * 4;
      const q = [data[i], data[i + 1], data[i + 2]].map(c => Math.min(255, c / white));
      px.push([q, (0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2]) / 255]);
    }
    // ink (an X, a number) is much darker than the square it is printed on;
    // in a soft photo it is grey rather than black, so it is judged against
    // the square's own colour
    const ls = px.map(p => p[1]).sort((a, b) => a - b), top = ls[Math.floor(ls.length * 0.8)];
    for (const [q, lum] of px) {
      n++; aR.push(q[0]); aG.push(q[1]); aB.push(q[2]);
      if (lum < 0.3 || lum < top * 0.62) { ink++; continue; }
      R.push(q[0]); G.push(q[1]); B.push(q[2]);
    }
    const solid = R.length < n * 0.3;
    const col = solid ? [median(aR), median(aG), median(aB)] : [median(R), median(G), median(B)];
    cell.push({ col, ink: solid ? 0 : ink / Math.max(1, n) });
  }
  const out = chartFrom(cell, nc, nr, xs, ys);
  if (out && (out.w < 6 || out.h < 6)) return null;
  if (out) out.corners = { P, f };   // for drawing the found grid over the camera
  return out;
}

// a picture of a chart: a clean one (a screenshot, a scan) first, then as a photo
export function readAnyChart(img) {
  let ch = null;
  try { ch = readChart(img); } catch { ch = null; }
  if (ch) return ch;
  try { return readChartPhoto(img); } catch { return null; }
}

// the repeat of a chart: the longest run of columns that repeats with a
// period from its thick lines (or any small period)
export function findRepeat(want, w, h, cuts = []) {
  const same = (a, b) => { for (let r = 0; r < h; r++) if (want[r * w + a] !== want[r * w + b]) return false; return true; };
  const periods = new Set();
  for (let i = 1; i < cuts.length; i++) periods.add(cuts[i] - cuts[i - 1]);
  for (let p = 2; p <= Math.floor(w / 2); p++) periods.add(p);
  let best = null;
  for (const P of periods) {
    if (P < 2 || P > w / 2) continue;
    for (let o = 0; o < P; o++) {
      let n = 1;
      while (o + (n + 1) * P <= w) {
        let ok = true;
        for (let x = 0; x < P && ok; x++) ok = same(o + x, o + n * P + x);
        if (!ok) break; n++;
      }
      if (n < 2) continue;
      const cover = n * P, fromCuts = cuts.includes(o) || cuts.includes(o + P) ? 1 : 0;
      const score = cover * 10 + fromCuts * 5 - P;
      if (!best || score > best.score) best = { pre: o, size: P, count: n, post: w - o - n * P, score };
    }
  }
  if (!best || best.count * best.size < w * 0.6) return { pre: 0, size: w, count: 1, post: 0 };
  const { score, ...rep } = best;
  return rep;
}

// ---------------------------------------------------------------------------
// A photo of crocheted mosaic fabric. There are no printed lines: the stitches
// themselves repeat, so the stitch width and the row height are measured from
// that repeat. The piece is found on the table (or fills the picture), its
// four corners give the flat view, and each stitch is read by its colour.
// img: { data, width, height }. opt: { quad: [[x,y]×4 tl,tr,br,bl], nc, nr }.
// Returns { want, w, h, cols, sections: [], cuts: [], quad, nc, nr } or null.

// the homography taking the unit square (0,0),(1,0),(1,1),(0,1) to a quad
export function homography(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return (u, v) => { const z = g * u + h * v + 1; return [(a * u + b * v + x0) / z, (d * u + e * v + y0) / z]; };
}

// where the piece lies: the colour round the edge of the picture is the
// table, if it is hardly found in the middle
export function findPiece(img) {
  const { data, width: W, height: H } = img;
  const f = Math.min(1, 320 / Math.max(W, H)), w = Math.max(8, Math.round(W * f)), h = Math.max(8, Math.round(H * f));
  const px = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // average a little patch, so the texture of the yarn is smoothed away
    let r = 0, g = 0, b = 0, n = 0;
    const X0 = Math.floor(x / f), Y0 = Math.floor(y / f), X1 = Math.min(W, Math.floor((x + 1) / f)), Y1 = Math.min(H, Math.floor((y + 1) / f));
    const st = Math.max(1, Math.floor((X1 - X0) / 3));
    for (let yy = Y0; yy < Y1; yy += st) for (let xx = X0; xx < X1; xx += st) { const i = (yy * W + xx) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    const j = (y * w + x) * 3; px[j] = r / n; px[j + 1] = g / n; px[j + 2] = b / n;
  }
  const at = (x, y) => { const j = (y * w + x) * 3; return [px[j], px[j + 1], px[j + 2]]; };
  const border = [];
  for (let x = 0; x < w; x++) border.push(at(x, 0), at(x, h - 1));
  for (let y = 1; y < h - 1; y++) border.push(at(0, y), at(w - 1, y));
  // the table: a colour that may get lighter or darker across the picture
  // (fitted to the edge of the picture as a flat slope per channel)
  const bxy = [];
  for (let x = 0; x < w; x++) bxy.push([x, 0], [x, h - 1]);
  for (let y = 1; y < h - 1; y++) bxy.push([0, y], [w - 1, y]);
  const fitPlane = (vals, use) => {
    let a = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], r = [0, 0, 0];
    bxy.forEach(([x, y], i) => { if (!use[i]) return; const v = [1, x / w, y / h]; for (let p2 = 0; p2 < 3; p2++) { r[p2] += v[p2] * vals[i]; for (let q = 0; q < 3; q++) a[p2][q] += v[p2] * v[q]; } });
    // 3×3 solve (Cramer)
    const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(a); if (Math.abs(D) < 1e-9) return [median(vals), 0, 0];
    return [0, 1, 2].map(c => det(a.map((row, i) => row.map((v, j) => j === c ? r[i] : v))) / D);
  };
  // fit, drop the edge points that do not fit (the piece reaching the edge), fit again
  let use = border.map(() => true), planes;
  for (let it = 0; it < 3; it++) {
    planes = [0, 1, 2].map(k => fitPlane(border.map(c => c[k]), use));
    const res = border.map((c, i) => Math.hypot(...[0, 1, 2].map(k => c[k] - (planes[k][0] + planes[k][1] * bxy[i][0] / w + planes[k][2] * bxy[i][1] / h))));
    const cut = Math.max(18, [...res].sort((a, b) => a - b)[Math.floor(res.length * 0.6)] * 2.2);
    use = res.map(v => v < cut);
  }
  const tableAt = (x, y) => [0, 1, 2].map(k => planes[k][0] + planes[k][1] * x / w + planes[k][2] * y / h);
  const dxy = (c, x, y) => { const t = tableAt(x, y); return Math.hypot(c[0] - t[0], c[1] - t[1], c[2] - t[2]); };
  const bd = border.map((c, i) => dxy(c, bxy[i][0], bxy[i][1])).sort((a, b) => a - b);
  const tol = Math.max(22, bd[Math.floor(bd.length * 0.7)] * 1.6);
  const onBorder = bd.filter(v => v < tol).length / bd.length;
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = dxy(at(x, y), x, y) > tol ? 1 : 0;
  // the middle should be mostly piece
  let mid = 0, mn = 0;
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y++) for (let x = Math.floor(w * 0.3); x < w * 0.7; x++) { mid += m[y * w + x]; mn++; }
  const full = [[0, 0], [W, 0], [W, H], [0, H]];
  if (onBorder < 0.6 || mid / mn < 0.6) return { quad: full, found: false };
  const c1 = openClose(m, w, h, 1, true);
  // the biggest part touching the middle
  const lab = new Int32Array(w * h).fill(-1); let best = -1, bestN = 0;
  for (let s = 0; s < w * h; s++) {
    if (!c1[s] || lab[s] >= 0) continue;
    const st = [s]; lab[s] = s; let n = 0;
    while (st.length) {
      const i = st.pop(); n++;
      const x = i % w, y = (i / w) | 0;
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + ax, Y = y + ay; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const k = Y * w + X; if (c1[k] && lab[k] < 0) { lab[k] = s; st.push(k); }
      }
    }
    if (n > bestN) { bestN = n; best = s; }
  }
  if (bestN < w * h * 0.08) return { quad: full, found: false };
  const pts = []; for (let i = 0; i < w * h; i++) if (lab[i] === best) pts.push([(i % w) + 0.5, ((i / w) | 0) + 0.5]);
  // turn of the piece (its main direction, folded into ±45°)
  let mx = 0, my = 0; for (const [x, y] of pts) { mx += x; my += y; } mx /= pts.length; my /= pts.length;
  // the edges' directions: a histogram of the boundary's local direction
  const isIn = (x, y) => x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === best;
  const hist = new Float32Array(90);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (!isIn(x, y)) continue;
    const gx = (isIn(x + 1, y) ? 1 : 0) - (isIn(x - 1, y) ? 1 : 0), gy = (isIn(x, y + 1) ? 1 : 0) - (isIn(x, y - 1) ? 1 : 0);
    if (!gx && !gy) continue;
    let a = Math.atan2(gy, gx) * 180 / Math.PI; a = ((a % 90) + 90) % 90; hist[Math.round(a) % 90]++;
  }
  // smooth the histogram round the circle and take its peak
  let ang = 0, hv = -1;
  for (let a = 0; a < 90; a++) { let s = 0; for (let d = -6; d <= 6; d++) s += hist[(a + d + 90) % 90]; if (s > hv) { hv = s; ang = a; } }
  if (ang > 45) ang -= 90;
  const t = ang * Math.PI / 180, ca = Math.cos(t), sa = Math.sin(t);
  // corners: extremes along the diagonals of the turned frame
  const rot = ([x, y]) => [(x - mx) * ca + (y - my) * sa, -(x - mx) * sa + (y - my) * ca];
  const ext = (fx) => pts.reduce((b, p) => { const v = fx(rot(p)); return v > b[0] ? [v, p] : b; }, [-Infinity, null])[1];
  const tl = ext(([u, v]) => -u - v), tr = ext(([u, v]) => u - v), br = ext(([u, v]) => u + v), bl = ext(([u, v]) => -u + v);
  // each side as a straight line through the piece's outline between its
  // corners (fitted, leaving out bumps), corners where the lines meet
  const C0 = [tl, tr, br, bl];
  const edgePts = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (!isIn(x, y)) continue;
    if (isIn(x + 1, y) && isIn(x - 1, y) && isIn(x, y + 1) && isIn(x, y - 1)) continue;
    edgePts.push([x + 0.5, y + 0.5]);
  }
  const fitSide = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    // points along the middle 80% of the side, near its line
    let pts = edgePts.filter(([x, y]) => { const t = ((x - a[0]) * ux + (y - a[1]) * uy) / L, d = (x - a[0]) * nx + (y - a[1]) * ny; return t > 0.1 && t < 0.9 && Math.abs(d) < Math.max(3, L * 0.06); });
    if (pts.length < 6) return null;
    let line = null;
    for (let it = 0; it < 3; it++) {
      // total least squares
      let mx2 = 0, my2 = 0; for (const [x, y] of pts) { mx2 += x; my2 += y; } mx2 /= pts.length; my2 /= pts.length;
      let sxx = 0, sxy = 0, syy = 0; for (const [x, y] of pts) { sxx += (x - mx2) ** 2; sxy += (x - mx2) * (y - my2); syy += (y - my2) ** 2; }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dir = [Math.cos(th), Math.sin(th)], nrm = [-dir[1], dir[0]];
      line = { p: [mx2, my2], n: nrm };
      const res = pts.map(([x, y]) => Math.abs((x - mx2) * nrm[0] + (y - my2) * nrm[1]));
      const cut = Math.max(1.2, [...res].sort((a2, b2) => a2 - b2)[Math.floor(res.length * 0.7)] * 1.5);
      pts = pts.filter((_, i) => res[i] <= cut);
      if (pts.length < 6) break;
    }
    return line;
  };
  const sides = [0, 1, 2, 3].map(i => fitSide(C0[i], C0[(i + 1) % 4]));
  const meet = (A, B) => {
    const det = A.n[0] * B.n[1] - A.n[1] * B.n[0]; if (Math.abs(det) < 1e-6) return null;
    const ca2 = A.n[0] * A.p[0] + A.n[1] * A.p[1], cb = B.n[0] * B.p[0] + B.n[1] * B.p[1];
    return [(ca2 * B.n[1] - A.n[1] * cb) / det, (A.n[0] * cb - ca2 * B.n[0]) / det];
  };
  // corner i lies on sides i-1 and i; the outline runs through pixel
  // centres, half a pixel inside the edge: push the lines out by that
  const out = sides.map((sd, i) => {
    if (!sd) return null;
    const cen = [mx, my], sgn = Math.sign((sd.p[0] - cen[0]) * sd.n[0] + (sd.p[1] - cen[1]) * sd.n[1]) || 1;
    return { p: [sd.p[0] + sd.n[0] * sgn * 0.5, sd.p[1] + sd.n[1] * sgn * 0.5], n: sd.n };
  });
  const quad = C0.map((c, i) => {
    const A = out[(i + 3) % 4], B = out[i], m = A && B ? meet(A, B) : null;
    const q = m && Math.hypot(m[0] - c[0], m[1] - c[1]) < Math.max(w, h) * 0.1 ? m : c;
    return [q[0] / f, q[1] / f];
  });
  return { quad, found: true };
}

export function readFabric(img, opt = {}) {
  const { data, width: W0, height: H0 } = img;
  if (W0 < 80 || H0 < 80) return null;
  const piece = opt.quad ? { quad: opt.quad, found: true } : findPiece(img), quad = piece.quad;
  const Hm = homography(quad);
  const side = (a, b) => Math.hypot(quad[a][0] - quad[b][0], quad[a][1] - quad[b][1]);
  const qw = (side(0, 1) + side(3, 2)) / 2, qh = (side(0, 3) + side(1, 2)) / 2;
  const S = Math.min(1100 / Math.max(qw, qh), 2);
  const RW = Math.max(60, Math.round(qw * S)), RH = Math.max(60, Math.round(qh * S));
  // the flat view, bilinear from the photo
  const R = new Float32Array(RW * RH * 3), Lm = new Float32Array(RW * RH);
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    const [sx, sy] = Hm((x + 0.5) / RW, (y + 0.5) / RH);
    const X = clamp(sx - 0.5, 0, W0 - 1.001), Y = clamp(sy - 0.5, 0, H0 - 1.001), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0;
    const j = (y * RW + x) * 3;
    for (let k = 0; k < 3; k++) {
      const i = (y0 * W0 + x0) * 4 + k;
      R[j + k] = (data[i] * (1 - fx) + data[i + 4] * fx) * (1 - fy) + (data[i + W0 * 4] * (1 - fx) + data[i + W0 * 4 + 4] * fx) * fy;
    }
    Lm[y * RW + x] = 0.2126 * R[j] + 0.7152 * R[j + 1] + 0.0722 * R[j + 2];
  }
  // the gaps between stitches: narrow lines darker than the yarn on both sides
  // (an edge between two colours is not a gap: one side matches it)
  const Cx = new Float64Array(RW), Cy = new Float64Array(RH);
  const m0 = Math.round(RW * 0.03), m1 = Math.round(RH * 0.03);   // not the ragged edge
  const Ks = [2, 3, 4, 6];
  for (let y = m1; y < RH - m1; y++) for (let x = 6; x < RW - 6; x++) {
    const i = y * RW + x, c = Lm[i];
    let vx = 0;
    for (const k of Ks) { const a2 = Lm[i - k], b2 = Lm[i + k], v = (Math.min(a2, b2) - c) / Math.max(20, Math.max(a2, b2)); if (v > vx) vx = v; }
    Cx[x] += vx;
  }
  for (let y = 6; y < RH - 6; y++) for (let x = m0; x < RW - m0; x++) {
    const i = y * RW + x, c = Lm[i];
    let vy = 0;
    for (const k of Ks) { const a2 = Lm[i - k * RW], b2 = Lm[i + k * RW], v = (Math.min(a2, b2) - c) / Math.max(20, Math.max(a2, b2)); if (v > vy) vy = v; }
    Cy[y] += vy;
  }
  // fold a profile at a period: how much of its swing lines up
  const fold = (P, n, per, lo, hi) => {
    const B = 16, sum = new Float64Array(B), cnt = new Float64Array(B);
    let mu = 0, nn = 0; for (let i = lo; i < hi; i++) { mu += P[i]; nn++; } mu /= nn;
    let tot = 0; for (let i = lo; i < hi; i++) tot += (P[i] - mu) ** 2;
    for (let i = lo; i < hi; i++) { const b = Math.floor(((i % per) / per) * B) % B; sum[b] += P[i] - mu; cnt[b]++; }
    let ex = 0, minB = 0, minV = -Infinity;
    for (let b = 0; b < B; b++) if (cnt[b]) { const m = sum[b] / cnt[b]; ex += m * m * cnt[b]; if (m > minV) { minV = m; minB = b; } }
    return { v: ex / Math.max(1e-9, tot), gap: (minB + 0.5) / B * per };
  };
  // how many: the count whose fold lines up best; of counts that line up
  // almost as well, the most stitches (a multiple of the true width lines up
  // just as well, half of it does not)
  const bestCount = (P, n, lo, hi, kmin, kmax, most = true) => {
    const res = [];
    for (let k = kmin; k <= kmax; k += 0.05) res.push({ k, ...fold(P, n, n / k, lo, hi) });
    if (!res.length) return null;
    // smooth over neighbours, then keep the peaks
    const sm = res.map((r, i) => { let s = 0, c = 0; for (let d = -2; d <= 2; d++) if (res[i + d]) { s += res[i + d].v; c++; } return { ...r, s: s / c }; });
    const top = Math.max(...sm.map(r => r.s));
    const peaks = sm.filter((r, i) => r.s >= top * 0.8 && (!sm[i - 1] || sm[i - 1].s <= r.s) && (!sm[i + 1] || sm[i + 1].s <= r.s));
    return most ? peaks.reduce((a, b) => b.k > a.k ? b : a) : sm.reduce((a, b) => b.s > a.s ? b : a);
  };
  if (readFabric.debug) readFabric.debug.C = { Cx, Cy };
  const fx = opt.nc ? { k: opt.nc, ...fold(Cx, RW, RW / opt.nc, 6, RW - 6) } : bestCount(Cx, RW, 6, RW - 6, 5, RW / 7);
  if (!fx) return null;
  const pxi = RW / fx.k;
  // rows: about as tall as a stitch is wide (opt.rowRatio: row height ÷ stitch width)
  const ratio = opt.rowRatio || 0.95, est = RH / (pxi * ratio);
  const fy = opt.nr ? { k: opt.nr, ...fold(Cy, RH, RH / opt.nr, 6, RH - 6) } : bestCount(Cy, RH, 6, RH - 6, Math.max(4, est * 0.72), Math.min(RH / 5, est * 1.38), false);
  if (!fy) return null;
  const fxN = fx.k, fyN = fy.k;
  // a piece that fills the found outline has a whole number of stitches
  const whole = v => Math.abs(v - Math.round(v)) < (opt.quad ? 0.3 : 0.45) ? Math.round(v) : Math.floor(v);
  let nc = Math.max(1, whole(fxN)), nr = Math.max(1, whole(fyN));
  let px = RW / Math.max(fxN, nc), py = RH / Math.max(fyN, nr);
  // light that falls off across the piece: even it out
  const blk = Math.max(8, Math.round(Math.max(px, py) * 6));
  const gw = Math.ceil(RW / blk), gh = Math.ceil(RH / blk), lum = new Float32Array(gw * gh);
  for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
    let s = 0, n = 0;
    for (let y = by * blk; y < Math.min(RH, (by + 1) * blk); y += 2) for (let x = bx * blk; x < Math.min(RW, (bx + 1) * blk); x += 2) { s += Lm[y * RW + x]; n++; }
    lum[by * gw + bx] = s / Math.max(1, n);
  }
  const allL = [...lum].sort((a, b) => a - b), Lmid = allL[allL.length >> 1] || 1;
  const light = (x, y) => {
    const u = clamp(x / blk - 0.5, 0, gw - 1), v = clamp(y / blk - 0.5, 0, gh - 1), u0 = Math.min(gw - 2, u | 0), v0 = Math.min(gh - 2, v | 0);
    if (gw < 2 || gh < 2) return 1;
    const a = u - u0, b = v - v0;
    const l = (lum[v0 * gw + u0] * (1 - a) + lum[v0 * gw + u0 + 1] * a) * (1 - b) + (lum[(v0 + 1) * gw + u0] * (1 - a) + lum[(v0 + 1) * gw + u0 + 1] * a) * b;
    return clamp(Lmid / Math.max(10, l), 0.6, 1.7);
  };
  // the stitches' colours, for a grid starting at (ox, oy)
  const sample = (ox, oy) => {
    const out = [];
    for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
      const cx = ox + (c + 0.5) * px, cy = oy + (r + 0.5) * py, k = light(cx, cy);
      const rs = [], gs = [], bs = [];
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const x = clamp(Math.round(cx + i * px * 0.12), 0, RW - 1), y = clamp(Math.round(cy + j * py * 0.12), 0, RH - 1), q = (y * RW + x) * 3;
        rs.push(R[q] * k); gs.push(R[q + 1] * k); bs.push(R[q + 2] * k);
      }
      out.push([median(rs), median(gs), median(bs)]);
    }
    return out;
  };
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const twoMeans = pts => {
    const Lf = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    let cen = [pts.reduce((a, b) => Lf(a) > Lf(b) ? a : b), pts.reduce((a, b) => Lf(a) < Lf(b) ? a : b)].map(c => c.slice());
    let lab = new Uint8Array(pts.length);
    for (let it = 0; it < 12; it++) {
      lab = Uint8Array.from(pts, p => d2(p, cen[0]) <= d2(p, cen[1]) ? 0 : 1);
      for (let k = 0; k < 2; k++) { const m = pts.filter((_, i) => lab[i] === k); if (m.length) cen[k] = [0, 1, 2].map(j => median(m.map(p => p[j]))); }
    }
    // how cleanly the stitches fall into two colours
    let err = 0; for (let i = 0; i < pts.length; i++) err += Math.min(d2(pts[i], cen[0]), d2(pts[i], cen[1]));
    return { lab, cen, fit: err / pts.length / Math.max(1, d2(cen[0], cen[1])) };
  };
  // where the stitches start: the grid offset whose squares are each most
  // nearly one colour
  const spareX = RW - nc * px, spareY = RH - nr * py;
  // (once she has fitted the corners to the stitches, the grid starts there)
  const fixed = !!(opt.quad && opt.nc && opt.nr);
  let bestG = null;
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
    const ox = fixed ? 0 : clamp(spareX / 2 + (a - 2) / 5 * px, 0, Math.max(0, spareX));
    const oy = fixed ? 0 : clamp(spareY / 2 + (b - 2) / 5 * py, 0, Math.max(0, spareY));
    const tm = twoMeans(sample(ox, oy));
    if (!bestG || tm.fit < bestG.tm.fit) bestG = { ox, oy, tm };
    if (fixed) break;
  }
  let { lab, cen } = bestG.tm;
  // each stitch's two legs read as two stitches: then every pair of
  // neighbouring columns is the same. Read again at half as many.
  if (!opt.nc && !opt._half && nc >= 12 && nc % 2 === 0) {
    for (const o of [0, 1]) {
      let same = 0, n = 0;
      for (let r = 0; r < nr; r++) for (let c = o; c + 1 < nc; c += 2) { n++; if (lab[r * nc + c] === lab[r * nc + c + 1]) same++; }
      if (same / n > 0.985) return readFabric(img, { ...opt, quad, nc: nc / 2, _half: true, _keepQuad: true });
    }
  }
  if (Math.sqrt(d2(cen[0], cen[1])) < 28) return null;   // one colour: not mosaic
  // the edge stitches at each end of a row show that row's own yarn: their
  // colour changes every row. They are not part of the design.
  const flips = c => { let n = 0; for (let r = 0; r + 1 < nr; r++) if (lab[r * nc + c] !== lab[(r + 1) * nc + c]) n++; return n / Math.max(1, nr - 1); };
  let lef = 0, rig = nc - 1;
  if (nc > 8 && flips(0) > 0.85) lef++;
  if (nc > 8 && flips(nc - 1) > 0.85) rig--;
  const w = rig - lef + 1;
  // background: the colour of most stitches
  let n1 = 0; for (let r = 0; r < nr; r++) for (let c = lef; c <= rig; c++) n1 += lab[r * nc + c];
  const bg = n1 > nr * w / 2 ? 1 : 0;
  const want = new Uint8Array(w * nr);
  for (let r = 0; r < nr; r++) for (let c = 0; c < w; c++) want[r * w + c] = lab[(nr - 1 - r) * nc + lef + c] !== bg ? 1 : 0;
  const hex = q => '#' + q.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  // the grid that was read, back in the photo
  const toImg = (x, y) => Hm(x / RW, y / RH);
  const { ox, oy } = bestG;
  const grid = [toImg(ox, oy), toImg(ox + nc * px, oy), toImg(ox + nc * px, oy + nr * py), toImg(ox, oy + nr * py)];
  return { want, w, h: nr, cols: [hex(cen[bg]), hex(cen[1 - bg])], sections: [], cuts: [], quad: grid, pieceQuad: quad, nc, nr, edges: [lef, nc - 1 - rig] };
}

// ---------------------------------------------------------------------------
// A chart that is small in the picture (a page of a magazine, a chart across
// the room): the picture is read in close-up crops at full detail. at: a
// point she tapped (0..1), to look there first. Returns the chart with
// .crop = { x, y } (where the crop starts) and .corners in the whole picture.
function subImage(img, x0, y0, w, h) {
  x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0));
  w = Math.min(img.width - x0, Math.round(w)); h = Math.min(img.height - y0, Math.round(h));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) out.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4);
  return { data: out, width: w, height: h, x0, y0 };
}
// where in the picture a chart is: the place thick with fine lines in both
// directions. Returns { x, y, w, h } in the picture, or null.
export function findChartArea(img, at = null) {
  const { data, width: W0, height: H0 } = img;
  const f = Math.min(1, 640 / Math.max(W0, H0)), w = Math.round(W0 * f), h = Math.round(H0 * f);
  const L = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (Math.min(H0 - 1, Math.round(y / f)) * W0 + Math.min(W0 - 1, Math.round(x / f))) * 4;
    L[y * w + x] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  const vx = new Uint8Array(w * h), vy = new Uint8Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, c = L[i];
    for (const k of [1, 2]) {
      const a = L[i - k], b = L[i + k]; if ((Math.min(a, b) - c) / Math.max(30, Math.max(a, b)) > 0.07) vx[i] = 1;
      const u = L[i - k * w], d = L[i + k * w]; if ((Math.min(u, d) - c) / Math.max(30, Math.max(u, d)) > 0.07) vy[i] = 1;
    }
  }
  // density of each in blocks
  const B = 12, bw = Math.ceil(w / B), bh = Math.ceil(h / B), dx = new Float32Array(bw * bh), dy = new Float32Array(bw * bh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = ((y / B) | 0) * bw + ((x / B) | 0); dx[j] += vx[y * w + x]; dy[j] += vy[y * w + x]; }
  const m = new Uint8Array(bw * bh);
  for (let j = 0; j < bw * bh; j++) m[j] = dx[j] / (B * B) > 0.03 && dy[j] / (B * B) > 0.03 ? 1 : 0;
  const mc = openClose(m, bw, bh, 1, true);
  // the biggest part (or the one she tapped)
  const lab = new Int32Array(bw * bh).fill(-1), comps = [];
  for (let s0 = 0; s0 < bw * bh; s0++) {
    if (!mc[s0] || lab[s0] >= 0) continue;
    const st = [s0]; lab[s0] = comps.length; let n = 0, x0 = bw, y0 = bh, x1 = 0, y1 = 0;
    while (st.length) {
      const i = st.pop(), x = i % bw, y = (i / bw) | 0; n++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + ax, Y = y + ay; if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue; const k = Y * bw + X; if (mc[k] && lab[k] < 0) { lab[k] = comps.length; st.push(k); } }
    }
    comps.push({ n, x0, y0, x1, y1 });
  }
  if (!comps.length) return null;
  let pick = comps.reduce((a, b) => b.n > a.n ? b : a);
  if (at) { const j = Math.min(bh - 1, (at[1] * h / B) | 0) * bw + Math.min(bw - 1, (at[0] * w / B) | 0); if (lab[j] >= 0) pick = comps[lab[j]]; }
  if (pick.n < 6) return null;
  const k = B / f, mx = (pick.x1 - pick.x0 + 1) * k * 0.12, my = (pick.y1 - pick.y0 + 1) * k * 0.12;
  const x = Math.max(0, pick.x0 * k - mx), y = Math.max(0, pick.y0 * k - my);
  return { x, y, w: Math.min(W0, (pick.x1 + 1) * k + mx) - x, h: Math.min(H0, (pick.y1 + 1) * k + my) - y };
}
export function readChartSmall(img, { at = null } = {}) {
  const W = img.width, H = img.height;
  const read = (x0, y0, w, h) => {
    const im = w >= W && h >= H ? img : subImage(img, x0, y0, w, h);
    let ch = null; try { ch = readAnyChart(im); } catch { ch = null; }
    if (!ch) return null;
    const ox = im === img ? 0 : im.x0, oy = im === img ? 0 : im.y0;
    if (ch.corners) { const { P, f } = ch.corners; ch.corners = { P: P.map(row => row.map(([x, y]) => [x + ox * f, y + oy * f])), f }; }
    ch.crop = { x: ox, y: oy };
    return ch;
  };
  // how much of the picture a read chart covers
  const span = ch => {
    if (!ch?.corners) return 1;
    const { P, f } = ch.corners, all = P.flat();
    const xs = all.map(q => q[0] / f), ys = all.map(q => q[1] / f);
    return Math.max((Math.max(...xs) - Math.min(...xs)) / W, (Math.max(...ys) - Math.min(...ys)) / H);
  };
  let best = read(0, 0, W, H);
  if (best && span(best) > 0.55) return best;
  const keep = ch => { if (ch && (!best || ch.w * ch.h > best.w * best.h)) best = ch; };
  // where the fine lines are; then the place she tapped; then a few crops
  const area = findChartArea(img, at);
  if (area && area.w * area.h < W * H * 0.7) keep(read(area.x, area.y, area.w, area.h));
  if (best && span(best) > 0.2) return best;
  const tries = [];
  if (at) for (const s of [0.5, 0.33]) tries.push({ x: at[0] * W - W * s / 2, y: at[1] * H - H * s / 2, s });
  for (const s of [0.6, 0.4]) {
    tries.push({ x: (W - W * s) / 2, y: (H - H * s) / 2, s });
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) tries.push({ x: fx * (W - W * s), y: fy * (H - H * s), s });
  }
  for (const t of tries) keep(read(clamp(t.x, 0, W - W * t.s), clamp(t.y, 0, H - H * t.s), W * t.s, H * t.s));
  return best;
}
