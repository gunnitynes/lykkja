// Lykkja — shapes worked in the round (squares, hexagon stars …):
// geometry, the chart (her concentric diagram), the fabric and exports.
import { SC, legs, isFP, fpOverride, count, sideLen, polyPos, polyIndex, landing, below, isChain, isGap, roundStart, droppedSlot } from './model.js';
import { drawSymbol, inkFor } from './chart.js';

// ---------- geometry (in cell units, y up, centre at 0,0) ----------
// Side i faces angle π/2 + i·2π/n (side 0 is the top) and is worked from
// right to left, so the round goes counter-clockwise, as crochet does.
const cache = new Map();
export function shapeGeometry(p) {
  const { n, s1 } = p.poly;
  const key = `${n}|${s1}|${p.h}`;
  if (cache.has(key)) return cache.get(key);
  const tan = Math.tan(Math.PI / n);
  const h = 1 / tan;                    // ring thickness that keeps side stitches 1 wide
  const N = i => { const a = Math.PI / 2 + i * 2 * Math.PI / n; return [Math.cos(a), Math.sin(a)]; };
  const T = i => { const [c, s] = N(i); return [-s, c]; };
  const P = (a, i, u) => { const nn = N(i), t = T(i); return [a * nn[0] + u * t[0], a * nn[1] + u * t[1]]; };
  const rounds = [];
  let R = 0;
  for (let r = 0; r < p.h; r++) {
    const s = s1 + 2 * r;
    const a0 = s / (2 * tan), a1 = a0 + h, half = s / 2;
    const cells = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < s; j++) {
        const u0 = -half + j, u1 = u0 + 1;
        cells.push({ pts: [P(a0, i, u0), P(a0, i, u1), P(a1, i, u1), P(a1, i, u0)], ang: Math.PI / 2 + i * 2 * Math.PI / n - Math.PI / 2 });
      }
      // the corner after side i
      const V = P(a0, i, half), E1 = P(a1, i, half), Vo = P(a1, i, a1 * tan), E2 = P(a1, i + 1, -half);
      cells.push({ pts: [V, E1, Vo, E2], corner: true, ang: Math.PI / 2 + (i + 0.5) * 2 * Math.PI / n - Math.PI / 2 });
    }
    for (const c of cells) {
      c.cx = c.pts.reduce((t, q) => t + q[0], 0) / 4;
      c.cy = c.pts.reduce((t, q) => t + q[1], 0) / 4;
    }
    rounds.push({ a0, a1, half, s, cells });
    R = a1 / Math.cos(Math.PI / n);
  }
  let ex = 0, ey = 0;
  if (rounds.length) for (const c of rounds[rounds.length - 1].cells) for (const [x, y] of c.pts) { ex = Math.max(ex, Math.abs(x)); ey = Math.max(ey, Math.abs(y)); }
  const ext = Math.max(ex, ey);
  const g = { n, h, tan, rounds, R, ext, ex, ey, inner: rounds.length ? rounds[0].a0 : 0, N, T };
  if (cache.size > 20) cache.clear();
  cache.set(key, g);
  return g;
}

// Which stitch is under a point (cell units, y up)? → {r, x} or null
export function polyHit(p, px, py) {
  const g = shapeGeometry(p);
  let best = -Infinity, side = 0;
  for (let i = 0; i < g.n; i++) { const [nx, ny] = g.N(i); const d = px * nx + py * ny; if (d > best) { best = d; side = i; } }
  const r = g.rounds.findIndex(rd => best >= rd.a0 && best < rd.a1);
  if (r < 0) return null;
  const rd = g.rounds[r];
  const [tx, ty] = g.T(side);
  const u = px * tx + py * ty;
  let x;
  if (u > rd.half) x = polyIndex(p, r, side, rd.s);            // corner after this side
  else if (u < -rd.half) x = polyIndex(p, r, side - 1, rd.s);  // corner before it
  else x = polyIndex(p, r, side, Math.min(rd.s - 1, Math.floor(u + rd.half)));
  return { r, x };
}

export function polyBox(p) { const g = shapeGeometry(p); return 2 * g.ext + 1; }

// ---------- the editor chart ----------
const PINK = '#ec2c8c';
export function drawPolyEditor(ctx, p, c, view, o) {
  const g = shapeGeometry(p);
  const size = polyBox(p) * c;
  const ox = Math.max(0, (view.vw - size) / 2) - (size > view.vw ? view.sx : 0);
  const oy = Math.max(0, (view.vh - size) / 2) - (size > view.vh ? view.sy : 0);
  const cx = ox + size / 2, cy = oy + size / 2;
  const S = ([x, y]) => [cx + x * c, cy - y * c];
  ctx.clearRect(0, 0, view.vw, view.vh);
  const hex = p.yarns.map(y => y.hex);
  const path = pts => { ctx.beginPath(); pts.forEach((q, i) => { const [X, Y] = S(q); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); };
  // magic loop in the middle
  ctx.fillStyle = '#efe9df';
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(2, g.inner * c * 0.8), 0, Math.PI * 2); ctx.fill();
  const issueAt = new Map();
  for (const is of o.issues || []) if (is.x >= 0 && is.level !== 'info') issueAt.set(is.r * p.w + is.x, is.level);
  ctx.lineWidth = 1;
  for (let r = 0; r < p.h; r++) {
    const rd = g.rounds[r];
    rd.cells.forEach((cell, x) => {
      const fill = o.colored ? hex[o.look[r * p.w + x]] || '#fff' : '#fff';
      path(cell.pts);
      ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = 'rgba(30,28,40,0.22)'; ctx.stroke();
      const [X, Y] = S([cell.cx, cell.cy]);
      const v = p.cells[r * p.w + x];
      if (cell.corner && r > 0 && isGap(p, r, x)) {
        // no chains made here: the stitches either side go over the corner
        ctx.save(); path(cell.pts); ctx.clip();
        ctx.strokeStyle = inkFor(fill); ctx.globalAlpha = 0.25; ctx.lineWidth = Math.max(1, c * 0.06);
        ctx.beginPath(); for (let t = -c; t < c; t += c * 0.3) { ctx.moveTo(X + t - c, Y + c); ctx.lineTo(X + t + c, Y - c); } ctx.stroke();
        ctx.restore();
      } else if (cell.corner && r > 0) {
        if (c >= 12) { ctx.fillStyle = inkFor(fill); ctx.globalAlpha = 0.45; ctx.font = `500 ${Math.round(c * 0.34)}px "Inter", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('ch', X, Y); ctx.globalAlpha = 1; }
      } else if (r === 0 && c >= 10) {
        ctx.fillStyle = inkFor(fill); ctx.font = `500 ${Math.round(c * 0.5)}px "Inter", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(p.poly.first === 'HDC' ? 'T' : p.poly.first === 'DC' ? 'X' : '', X, Y + 1);
      }
      if (v) {
        ctx.save(); ctx.translate(X, Y);
        if (v !== 1) ctx.rotate(-cell.ang);
        drawSymbol(ctx, v, -c / 2, -c / 2, c, inkFor(fill));
        ctx.restore();
        if (o.showFP && c >= 10 && (legs(v).some(l => isFP(p, r, x, l)) || fpOverride(p, r, x) !== undefined)) {
          ctx.fillStyle = fpOverride(p, r, x) !== undefined ? '#e2445c' : '#7a4fd6';
          ctx.beginPath(); ctx.arc(X + c * 0.3, Y - c * 0.3, Math.max(2, c * 0.1), 0, 7); ctx.fill();
        }
      }
      const lv = issueAt.get(r * p.w + x);
      if (lv) { path(cell.pts); ctx.strokeStyle = lv === 'error' ? '#e0263e' : '#f08c00'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.lineWidth = 1; }
    });
    // the first stitch of the round (her pink box)
    const dx = droppedSlot(p, r);
    if (dx >= 0 && c >= 12) {
      const cell = rd.cells[dx], [X, Y] = S([cell.cx, cell.cy]);
      ctx.fillStyle = '#ec2c8c'; ctx.globalAlpha = 0.7; ctx.font = `600 ${Math.round(c * 0.34)}px "Inter", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('ss', X, Y); ctx.globalAlpha = 1;
    }
    if (r > 0 && c >= 6) {
      const fx = roundStart(p, r);
      path(rd.cells[fx].pts); ctx.strokeStyle = PINK; ctx.lineWidth = Math.max(1.5, c * 0.1); ctx.stroke(); ctx.lineWidth = 1;
    }
  }
  // thick lines through the middle of every side
  ctx.strokeStyle = '#17151d'; ctx.lineWidth = Math.max(1.5, c * 0.1);
  ctx.beginPath();
  for (let i = 0; i < g.n; i++) {
    const [nx, ny] = g.N(i), [tx, ty] = g.T(i);
    const odd = (p.poly.s1 % 2) ? 0.5 : 0;
    const from = S([g.inner * nx + odd * tx, g.inner * ny + odd * ty]);
    const last = g.rounds[p.h - 1];
    const to = S([last.a1 * nx + odd * tx, last.a1 * ny + odd * ty]);
    ctx.moveTo(...from); ctx.lineTo(...to);
  }
  ctx.stroke();
  // working round
  if (o.row != null && g.rounds[o.row]) {
    ctx.strokeStyle = '#7a4fd6'; ctx.lineWidth = 2.5;
    for (const cell of g.rounds[o.row].cells) { path(cell.pts); ctx.stroke(); }
  }
  if (o.hover) {
    const cell = g.rounds[o.hover.r]?.cells[o.hover.x];
    if (cell) { path(cell.pts); ctx.strokeStyle = '#7a4fd6'; ctx.lineWidth = 2.5; ctx.stroke(); }
  }
  ctx.lineWidth = 1;
  return { cx, cy, size };
}

export function polyEditorHit(p, c, view, mx, my) {
  const size = polyBox(p) * c;
  const ox = Math.max(0, (view.vw - size) / 2) - (size > view.vw ? view.sx : 0);
  const oy = Math.max(0, (view.vh - size) / 2) - (size > view.vh ? view.sy : 0);
  const h = polyHit(p, (mx - ox - size / 2) / c, -(my - oy - size / 2) / c);
  return h ? { ...h, zone: 'cell', inside: true } : { r: -1, x: -1, zone: 'none', inside: false };
}

// ---------- fabric ----------
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, f = Math.abs(amt);
  return `rgb(${Math.round((t - r) * f + r)},${Math.round((t - g) * f + g)},${Math.round((t - b) * f + b)})`;
}
export function drawPolyFabric(cv, p, { back = false, zoom = 1, tiles = 1 } = {}) {
  const g = shapeGeometry(p);
  const box = cv.parentElement.getBoundingClientRect();
  const tl = p.poly.n === 4 ? Math.max(1, tiles) : 1;
  const one = 2 * g.rounds[p.h - 1].a1;     // square: side to side
  const span = p.poly.n === 4 ? one * tl : 2 * g.ext;
  const c = Math.max(2, Math.min((box.width - 24) / span, (box.height - 24) / span) * zoom);
  const W = Math.ceil(span * c), H = W;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.ceil(W * dpr); cv.height = Math.ceil(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const hex = p.yarns.map(y => y.hex);
  for (let ti = 0; ti < tl; ti++) for (let tj = 0; tj < tl; tj++) {
    const cx = p.poly.n === 4 ? (ti + 0.5) * one * c : W / 2, cy = p.poly.n === 4 ? (tj + 0.5) * one * c : H / 2;
    const S = ([x, y]) => [cx + (back ? -x : x) * c, cy - y * c];
    const path = pts => { ctx.beginPath(); pts.forEach((q, i) => { const [X, Y] = S(q); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); };
    ctx.fillStyle = shade(hex[p.rowYarn[0]] || '#ccc', -0.2);
    ctx.beginPath(); ctx.arc(cx, cy, g.inner * c, 0, 7); ctx.fill();
    for (let r = 0; r < p.h; r++) {
      const y = hex[p.rowYarn[r]] || '#ccc';
      const rd = g.rounds[r];
      rd.cells.forEach((cell, x) => {
        path(cell.pts);
        ctx.fillStyle = shade(y, -0.35); ctx.fill();
        if (isGap(p, r, x)) return;
        const [X, Y] = S([cell.cx, cell.cy]);
        ctx.fillStyle = cell.corner && r > 0 ? shade(y, -0.1) : y;
        const rot = back ? cell.ang : -cell.ang;
        ctx.beginPath(); ctx.ellipse(X, Y, c * 0.42, c * 0.36, rot, 0, 7); ctx.fill();
        if (c >= 6 && !back) {
          ctx.save(); ctx.translate(X, Y); ctx.rotate(rot);
          ctx.strokeStyle = shade(y, -0.25); ctx.lineWidth = Math.max(0.6, c * 0.07);
          ctx.beginPath(); ctx.moveTo(-c * 0.2, -c * 0.05); ctx.lineTo(0, c * 0.12); ctx.lineTo(c * 0.2, -c * 0.05); ctx.stroke();
          ctx.restore();
        }
      });
      if (back) continue;
      // DCs of this round drop over the round below into the one before
      rd.cells.forEach((cell, x) => {
        const v = p.cells[r * p.w + x];
        if (v === SC) return;
        for (const o of legs(v)) {
          const L = landing(p, r, x, o);
          if (!L || L.off) continue;
          const to = g.rounds[L.r].cells[L.x];
          post(ctx, S([cell.cx, cell.cy]), S([to.cx, to.cy]), c, y);
        }
      });
    }
  }
  return { s: c, W, H, tiles: tl, one };
}
function post(ctx, a, b, s, hex) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) - Math.PI / 2;
  ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(ang);
  const w = s * 0.74;
  ctx.fillStyle = shade(hex, -0.38);
  ctx.beginPath(); ctx.roundRect(-w / 2 - 0.5, -s * 0.4, w + 1, len + s * 0.6, s * 0.3); ctx.fill();
  const gr = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  gr.addColorStop(0, shade(hex, -0.12)); gr.addColorStop(0.45, shade(hex, 0.14)); gr.addColorStop(1, shade(hex, -0.18));
  ctx.fillStyle = gr;
  ctx.beginPath(); ctx.roundRect(-w / 2 + 0.5, -s * 0.35, w - 1, len + s * 0.5, s * 0.28); ctx.fill();
  if (s >= 6) {
    ctx.strokeStyle = shade(hex, -0.3); ctx.lineWidth = Math.max(0.6, s * 0.07); ctx.lineCap = 'round';
    for (let t = 0; t < len; t += s * 0.34) { ctx.beginPath(); ctx.moveTo(-w * 0.34, t); ctx.lineTo(0, t + s * 0.26); ctx.lineTo(w * 0.34, t); ctx.stroke(); }
  }
  ctx.restore();
}
// fabric pixel → stitch
export function polyFabricHit(p, info, mx, my, back) {
  let x = mx, y = my;
  if (info.tiles > 1) { x = mx % (info.one * info.s); y = my % (info.one * info.s); }
  const half = info.tiles > 1 ? info.one * info.s / 2 : info.W / 2;
  let px = (x - half) / info.s; const py = -(y - half) / info.s;
  if (back) px = -px;
  return polyHit(p, px, py);
}

// ---------- SVG (her diagram) & thumbnail ----------
const FONT = 'Calibri, Carlito, "Segoe UI", Arial, sans-serif';
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
export function polySVG(p, { cell = 16, colored = true, look, title = '', symbolSVG } = {}) {
  const g = shapeGeometry(p);
  const size = polyBox(p) * cell, top = title ? cell * 2.2 : 0;
  const Wd = (2 * g.ex + 1) * cell, Hd = (2 * g.ey + 1) * cell;
  const cx = Wd / 2, cy = top + Hd / 2;
  const S = ([x, y]) => `${(cx + x * cell).toFixed(2)},${(cy - y * cell).toFixed(2)}`;
  const hex = p.yarns.map(y => y.hex);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wd.toFixed(1)} ${(Hd + top).toFixed(1)}" width="${Wd.toFixed(1)}" height="${(Hd + top).toFixed(1)}"><rect width="100%" height="100%" fill="#fff"/>`;
  if (title) s += `<text x="${Wd / 2}" y="${cell * 1.4}" text-anchor="middle" font-family='${FONT}' font-weight="700" font-size="${cell * 0.9}">${esc(title)}</text>`;
  for (let r = 0; r < p.h; r++) {
    g.rounds[r].cells.forEach((c, x) => {
      const fill = colored ? hex[look[r * p.w + x]] || '#fff' : '#fff';
      s += `<path d="M${c.pts.map(S).join('L')}Z" fill="${fill}" stroke="#222" stroke-width="${(cell * 0.04).toFixed(2)}"/>`;
      const v = p.cells[r * p.w + x];
      const ink = colored ? inkFor(fill) : '#111';
      const X = cx + c.cx * cell, Y = cy - c.cy * cell;
      if (v) {
        const sym = symbolSVG(v, -cell / 2, -cell / 2, cell, ink);
        s += v === 1 ? `<g transform="translate(${X.toFixed(2)},${Y.toFixed(2)})">${sym}</g>` : `<g transform="translate(${X.toFixed(2)},${Y.toFixed(2)}) rotate(${(-c.ang * 180 / Math.PI).toFixed(1)})">${sym}</g>`;
      } else if (r === 0 && p.poly.first !== 'SC') {
        s += `<text x="${X.toFixed(2)}" y="${(Y + cell * 0.2).toFixed(2)}" text-anchor="middle" font-family='${FONT}' font-size="${(cell * 0.55).toFixed(2)}" fill="${ink}">${p.poly.first === 'HDC' ? 'T' : 'X'}</text>`;
      }
    });
    if (r > 0) {
      const c = g.rounds[r].cells[roundStart(p, r)];
      s += `<path d="M${c.pts.map(S).join('L')}Z" fill="none" stroke="${PINK}" stroke-width="${(cell * 0.12).toFixed(2)}"/>`;
    }
  }
  let d = '';
  for (let i = 0; i < g.n; i++) {
    const [nx, ny] = g.N(i), [tx, ty] = g.T(i), odd = (p.poly.s1 % 2) ? 0.5 : 0, last = g.rounds[p.h - 1];
    d += `M${S([g.inner * nx + odd * tx, g.inner * ny + odd * ty])}L${S([last.a1 * nx + odd * tx, last.a1 * ny + odd * ty])}`;
  }
  s += `<path d="${d}" stroke="#111" stroke-width="${(cell * 0.12).toFixed(2)}" fill="none"/>`;
  void size;
  return { svg: s + '</svg>', W: Wd, H: Hd + top };
}

export function polyThumb(p, look, size = 120) {
  const g = shapeGeometry(p);
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const c = size / (2 * g.ext + 0.5), cx = size / 2, cy = size / 2;
  const hex = p.yarns.map(y => y.hex);
  for (let r = 0; r < p.h; r++) g.rounds[r].cells.forEach((cell, x) => {
    ctx.beginPath(); cell.pts.forEach(([X, Y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, cx + X * c, cy - Y * c)); ctx.closePath();
    ctx.fillStyle = hex[look[r * p.w + x]] || '#ccc'; ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.6; ctx.stroke();
  });
  return cv.toDataURL('image/png');
}

// Cell centres, for picture → chart (unit square 0..1, y down)
export function cellCentres(p) {
  const g = shapeGeometry(p), R = g.ext;
  const out = [];
  for (let r = 0; r < p.h; r++) g.rounds[r].cells.forEach((c, x) => out.push({ r, x, u: (c.cx / R + 1) / 2, v: (1 - c.cy / R) / 2 }));
  return out;
}
export { below, isChain, count, polyPos };
