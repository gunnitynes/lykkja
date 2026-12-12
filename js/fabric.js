// Lykkja — fabric preview: draws the piece as stitches.
import { SC, legs, get } from './model.js';

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, f = Math.abs(amt);
  r = Math.round((t - r) * f + r); g = Math.round((t - g) * f + g); b = Math.round((t - b) * f + b);
  return `rgb(${r},${g},${b})`;
}

const spriteCache = new Map();
function sprite(kind, hex, s) {
  const key = kind + hex + s;
  if (spriteCache.has(key)) return spriteCache.get(key);
  if (spriteCache.size > 300) spriteCache.clear();
  const h = kind === 'dc' ? s * 2 : s;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(s); cv.height = Math.ceil(h);
  const c = cv.getContext('2d');
  const pad = Math.max(0.5, s * 0.06);
  const rad = s * 0.32;
  c.fillStyle = shade(hex, -0.38);
  roundRect(c, pad * 0.5, pad * 0.5, s - pad, h - pad, rad); c.fill();
  const grd = c.createLinearGradient(0, 0, s, 0);
  grd.addColorStop(0, shade(hex, -0.12)); grd.addColorStop(0.45, shade(hex, 0.12)); grd.addColorStop(1, shade(hex, -0.18));
  c.fillStyle = grd;
  roundRect(c, pad, pad, s - pad * 2, h - pad * 2.2, rad); c.fill();
  if (s >= 6) {
    c.strokeStyle = shade(hex, -0.3); c.lineWidth = Math.max(0.6, s * 0.07); c.lineCap = 'round';
    const vs = kind === 'dc' ? [0.28, 0.62, 0.96, 1.3] : [0.3];
    for (const y0 of vs) {
      const y = y0 * s;
      c.beginPath(); c.moveTo(s * 0.22, y); c.lineTo(s * 0.5, y + s * 0.3); c.lineTo(s * 0.78, y); c.stroke();
    }
    if (kind === 'dc') { // the yarn-over wrap
      c.strokeStyle = shade(hex, -0.22);
      c.beginPath(); c.moveTo(s * 0.18, s * 1.05); c.lineTo(s * 0.82, s * 0.8); c.stroke();
    }
  }
  spriteCache.set(key, cv);
  return cv;
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

// Build the column list for the preview: visual columns of the chart,
// with the repeat shown `reps` times. Returns chart x per preview column
// (or -1 for a border stitch).
export function columns(p, reps, border) {
  const { pre, size, count } = p.repeat;
  const post = p.w - pre - size * count;
  if (reps === count) { // the chart as drawn, repeats and all
    const all = Array.from({ length: p.w }, (_, x) => x);
    return border ? [-1, ...all, -1] : all;
  }
  const order = []; // working order (right → left) of chart stitch indexes s
  for (let s = 0; s < pre; s++) order.push(s);
  for (let k = 0; k < reps; k++) for (let o = 0; o < size; o++) order.push(pre + o);
  for (let q = 0; q < post; q++) order.push(pre + size * count + q);
  const vis = order.reverse().map(s => p.w - 1 - s);
  return border ? [-1, ...vis, -1] : vis;
}

export function drawFabric(cv, p, { reps, tiles = 1, back = false, zoom = 1 } = {}) {
  const ctx = cv.getContext('2d');
  const border = p.border && p.mode !== 'round';
  const cols = columns(p, Math.max(1, reps || p.repeat.count), border);
  const nRows = p.h * tiles;
  const box = cv.parentElement.getBoundingClientRect();
  const fit = Math.min((box.width - 24) / cols.length, (box.height - 24) / nRows);
  const s = Math.max(2, fit * zoom);
  const W = Math.ceil(cols.length * s), H = Math.ceil(nRows * s);
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.ceil(W * dpr); cv.height = Math.ceil(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const hex = p.yarns.map(y => y.hex);
  const yarnOf = R => hex[p.rowYarn[R % p.h]] || '#ccc';
  const cellAt = (R, x) => (x < 0 ? SC : get(p, R % p.h, x));
  const py = R => (nRows - 1 - R) * s;

  if (back) {
    for (let R = 0; R < nRows; R++) {
      const y = yarnOf(R);
      for (let i = 0; i < cols.length; i++) {
        ctx.drawImage(sprite('sc', y, s), (cols.length - 1 - i) * s, py(R));
      }
      // back loops ridge
      ctx.fillStyle = shade(y, -0.25);
      ctx.fillRect(0, py(R) + s * 0.78, W, Math.max(0.5, s * 0.12));
    }
    return { s, W, H };
  }

  for (let R = 0; R < nRows; R++) {
    const y = yarnOf(R);
    const sc = sprite('sc', y, s);
    for (let i = 0; i < cols.length; i++) {
      const v = cellAt(R, cols[i]);
      if (v === SC || R < 1) ctx.drawImage(sc, i * s, py(R));
    }
    // DCs of this row go down over the row below
    const dcS = sprite('dc', y, s);
    for (let i = 0; i < cols.length; i++) {
      const x = cols[i];
      const v = cellAt(R, x);
      if (v === SC || R < 1) continue;
      const L = legs(v);
      if (L.length === 1 && L[0] === 0) { ctx.drawImage(dcS, i * s, py(R)); continue; }
      // slanted / together: draw each leg as a leaning post
      for (const o of L) {
        const top = [i * s + s / 2, py(R) + s * 0.08];
        const bot = [(i + o) * s + s / 2, py(R) + s * 1.92];
        post(ctx, top, bot, s, y);
      }
      ctx.fillStyle = shade(y, 0.05);
      roundRect(ctx, i * s + s * 0.1, py(R) + s * 0.06, s * 0.8, s * 0.5, s * 0.25); ctx.fill();
    }
  }
  return { s, W, H };
}

function post(ctx, a, b, s, hex) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) - Math.PI / 2;
  ctx.save();
  ctx.translate(a[0], a[1]); ctx.rotate(ang);
  const w = s * 0.78;
  ctx.fillStyle = shade(hex, -0.38);
  roundRect(ctx, -w / 2 - 0.5, -0.5, w + 1, len + 1, s * 0.3); ctx.fill();
  const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, shade(hex, -0.12)); g.addColorStop(0.45, shade(hex, 0.14)); g.addColorStop(1, shade(hex, -0.18));
  ctx.fillStyle = g;
  roundRect(ctx, -w / 2 + 0.5, 0.5, w - 1, len - 1, s * 0.28); ctx.fill();
  if (s >= 6) {
    ctx.strokeStyle = shade(hex, -0.3); ctx.lineWidth = Math.max(0.6, s * 0.07); ctx.lineCap = 'round';
    for (let t = s * 0.3; t < len - s * 0.3; t += s * 0.34) {
      ctx.beginPath(); ctx.moveTo(-w * 0.36, t); ctx.lineTo(0, t + s * 0.28); ctx.lineTo(w * 0.36, t); ctx.stroke();
    }
  }
  ctx.restore();
}

// Tiny flat thumbnail of the look (for the library)
export function thumb(p, look, size = 120) {
  const cv = document.createElement('canvas');
  const sc = Math.min(size / p.w, size / p.h);
  cv.width = Math.max(1, Math.round(p.w * sc)); cv.height = Math.max(1, Math.round(p.h * sc));
  const c = cv.getContext('2d');
  const img = c.createImageData(p.w, p.h);
  const rgb = p.yarns.map(y => { const n = parseInt(y.hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; });
  for (let r = 0; r < p.h; r++) for (let x = 0; x < p.w; x++) {
    const col = rgb[look[r * p.w + x]] || [200, 200, 200];
    const i = ((p.h - 1 - r) * p.w + x) * 4;
    img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = p.w; tmp.height = p.h;
  tmp.getContext('2d').putImageData(img, 0, 0);
  c.imageSmoothingEnabled = false;
  c.drawImage(tmp, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/png');
}
