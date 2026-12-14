// Lykkja — chart drawing (editor canvas). Geometry is shared with export.
import { SC, X, L1, L2, R1, R2, T2, T3, legs, isFP, fpOverride, region } from './model.js';

export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const f = c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export const inkFor = hex => luminance(hex) > 0.32 ? '#1d1b22' : '#ffffff';

// Draw one symbol in a cell box at (px,py) size c.
export function drawSymbol(ctx, v, px, py, c, ink) {
  if (v === SC) return;
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, c * 0.085);
  const P = (fx, fy) => [px + fx * c, py + fy * c];
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(...P(...a)); ctx.lineTo(...P(...b)); ctx.stroke(); };
  switch (v) {
    case X:
      if (c >= 9) {
        ctx.font = `600 ${Math.round(c * 0.64)}px "Inter", system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('X', px + c / 2, py + c * 0.54);
      } else { line([0.25, 0.25], [0.75, 0.75]); line([0.75, 0.25], [0.25, 0.75]); }
      break;
    case L1: line([0.72, 0.2], [0.28, 0.8]); break;
    case L2: line([0.58, 0.2], [0.18, 0.8]); line([0.84, 0.2], [0.44, 0.8]); break;
    case R1: line([0.28, 0.2], [0.72, 0.8]); break;
    case R2: line([0.16, 0.2], [0.56, 0.8]); line([0.42, 0.2], [0.82, 0.8]); break;
    case T2: ctx.beginPath(); ctx.moveTo(...P(0.22, 0.8)); ctx.lineTo(...P(0.5, 0.2)); ctx.lineTo(...P(0.78, 0.8)); ctx.stroke(); break;
    case T3:
      ctx.beginPath(); ctx.moveTo(...P(0.2, 0.8)); ctx.lineTo(...P(0.5, 0.2)); ctx.lineTo(...P(0.8, 0.8)); ctx.stroke();
      line([0.5, 0.2], [0.5, 0.8]); break;
  }
}

function arrow(ctx, px, py, c, ink, dir) { // dir -1 = ↖, +1 = ↗
  ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1, c * 0.07); ctx.lineCap = 'round';
  const a = dir < 0 ? [0.72, 0.72, 0.3, 0.3] : [0.28, 0.72, 0.7, 0.3];
  const [x1, y1, x2, y2] = a.map((v, i) => (i % 2 ? py : px) + v * c);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  const hx = x2, hy = y2, s = c * 0.2;
  ctx.beginPath();
  ctx.moveTo(hx - dir * -s, hy); ctx.lineTo(hx, hy); ctx.lineTo(hx, hy + s);
  ctx.stroke();
}

// ---- Editor geometry ----
export function geometry(p, c) {
  const gl = c * (p.border && p.mode !== 'round' ? 2 : 1);   // letter + end border
  const gr = c * (p.border && p.mode !== 'round' ? 1 : 0) + Math.max(c * 1.8, 30) + ((p.rowPlan || []).length ? 8 : 0); // begin border + number
  const gb = Math.max(c, 18);                                // stitch numbers
  return { c, gl, gr, gb, W: gl + p.w * c + gr, H: p.h * c + gb };
}

// Draw the visible part of the chart into ctx (already scaled by dpr).
// view: {sx, sy, vw, vh}  opts: {colored, look, issues, sel, hover, row, showFP, guides, paste}
export function drawEditor(ctx, p, c, view, o) {
  const g = geometry(p, c);
  const { vw, vh } = view;
  const ox = Math.max(0, (vw - g.W) / 2), oy = Math.max(0, (vh - g.H) / 2);
  const sx = view.sx - (g.W < vw ? 0 : 0), sy = view.sy;
  ctx.clearRect(0, 0, vw, vh);
  const cellX = x => ox + g.gl + x * c - (g.W > vw ? sx : 0);
  const cellY = r => oy + (p.h - 1 - r) * c - (g.H > vh ? sy : 0);
  const areaL = ox + g.gl, areaR = Math.min(vw, ox + g.W) - g.gr;
  const areaB = Math.min(vh, oy + g.H) - g.gb;

  const x0 = Math.max(0, Math.floor((areaL - cellX(0)) / c));
  const x1 = Math.min(p.w - 1, Math.ceil((areaR - cellX(0)) / c));
  const rTop = Math.max(0, p.h - 1 - Math.ceil((0 - cellY(p.h - 1)) / c) - Math.ceil(vh / c) - 1);
  const r0 = Math.max(0, Math.min(p.h - 1, p.h - 1 - Math.floor((areaB - cellY(p.h - 1)) / c)));
  const r1 = Math.min(p.h - 1, p.h - 1 - Math.floor((0 - cellY(p.h - 1)) / c));
  void rTop;
  const look = o.look;
  const hex = p.yarns.map(y => y.hex);

  ctx.save();
  ctx.beginPath(); ctx.rect(areaL, 0, areaR - areaL, areaB); ctx.clip();
  for (let r = r0; r <= r1; r++) {
    const py = cellY(r);
    for (let x = x0; x <= x1; x++) {
      const px = cellX(x);
      const fill = o.colored ? hex[look[r * p.w + x]] || '#fff' : '#ffffff';
      ctx.fillStyle = fill;
      ctx.fillRect(px, py, c, c);
      const v = p.cells[r * p.w + x];
      if (v) {
        drawSymbol(ctx, v, px, py, c, inkFor(fill));
        if (o.showFP && c >= 8) {
          const fp = legs(v).some(l => isFP(p, r, x, l));
          const ov = fpOverride(p, r, x);
          if (fp || ov !== undefined) {
            ctx.fillStyle = ov !== undefined ? '#e2445c' : '#7a4fd6';
            const s = Math.max(3, c * 0.26);
            ctx.beginPath(); ctx.moveTo(px + c, py); ctx.lineTo(px + c - s, py); ctx.lineTo(px + c, py + s); ctx.fill();
            if (ov === 0) { ctx.fillStyle = '#fff'; ctx.fillRect(px + c - s * 0.7, py + s * 0.22, s * 0.5, Math.max(1, s * 0.14)); }
          }
        }
      }
    }
  }
  // grid
  if (c >= 5) {
    ctx.strokeStyle = 'rgba(30,28,40,0.22)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = x0; x <= x1 + 1; x++) { const px = Math.round(cellX(x)) + 0.5; ctx.moveTo(px, cellY(r1)); ctx.lineTo(px, cellY(r0) + c); }
    for (let r = r0; r <= r1 + 1; r++) { const py = Math.round(cellY(r) + c) + 0.5; ctx.moveTo(cellX(x0), py); ctx.lineTo(cellX(x1) + c, py); }
    ctx.stroke();
  }
  // guides every 10 stitches / rows (editor only)
  if (o.guides && c >= 6) {
    ctx.strokeStyle = 'rgba(30,28,40,0.38)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = x0; x <= x1 + 1; x++) if ((p.w - x) % 10 === 0) { const px = Math.round(cellX(x)) + 0.5; ctx.moveTo(px, cellY(r1)); ctx.lineTo(px, cellY(r0) + c); }
    for (let r = r0; r <= r1 + 1; r++) if (r % 10 === 0 && r) { const py = Math.round(cellY(r) + c) + 0.5; ctx.moveTo(cellX(x0), py); ctx.lineTo(cellX(x1) + c, py); }
    ctx.stroke();
  }
  // repeat lines (thick, like her charts)
  ctx.strokeStyle = '#17151d'; ctx.lineWidth = Math.max(2, c * 0.14);
  ctx.beginPath();
  const { pre, size, count } = p.repeat;
  for (let k = 0; k <= count; k++) {
    const s = pre + k * size; // boundary in working order
    const x = p.w - s;       // visual column boundary (left edge of column x)
    if (x < x0 || x > x1 + 1) continue;
    const px = Math.round(cellX(x));
    ctx.moveTo(px, cellY(r1)); ctx.lineTo(px, cellY(r0) + c);
  }
  // section lines: a thick line above row n
  for (const k of Object.keys(p.lines || {})) {
    const u = +k; // 0-based row above the line
    if (u - 1 < r0 || u > r1) continue;
    const py = Math.round(cellY(u) + c);
    ctx.moveTo(cellX(x0), py); ctx.lineTo(cellX(x1) + c, py);
  }
  ctx.stroke();
  // issues
  if (o.issues) {
    for (const is of o.issues) {
      if (is.x < 0 || is.r < r0 || is.r > r1 || is.x < x0 || is.x > x1) continue;
      ctx.strokeStyle = is.level === 'error' ? '#e0263e' : is.level === 'warn' ? '#f08c00' : 'rgba(0,0,0,0)';
      ctx.lineWidth = 2;
      ctx.strokeRect(cellX(is.x) + 1.5, cellY(is.r) + 1.5, c - 3, c - 3);
    }
  }
  // working row highlight
  if (o.row != null && o.row >= r0 && o.row <= r1) {
    ctx.strokeStyle = '#7a4fd6'; ctx.lineWidth = 2;
    ctx.strokeRect(cellX(x0) - 1, cellY(o.row) + 0.5, (x1 - x0 + 1) * c + 2, c - 1);
  }
  // paste ghost / shape preview
  if (o.ghost) {
    const { r: gr0, x: gx0, w, h, cells } = o.ghost;
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) {
      const r = gr0 + i, x = gx0 + j;
      if (r < 0 || r >= p.h || x < 0 || x >= p.w) continue;
      const v = cells[i * w + j];
      ctx.fillStyle = 'rgba(122,79,214,0.18)';
      ctx.fillRect(cellX(x), cellY(r), c, c);
      if (v) drawSymbol(ctx, v, cellX(x), cellY(r), c, '#4b2aa8');
    }
    ctx.globalAlpha = 1;
  }
  // selection
  if (o.sel) {
    const { r0: a, r1: b, x0: l, x1: rr } = o.sel;
    ctx.setLineDash([5, 4]); ctx.strokeStyle = '#7a4fd6'; ctx.lineWidth = 2;
    ctx.fillStyle = 'rgba(122,79,214,0.10)';
    ctx.fillRect(cellX(l), cellY(b), (rr - l + 1) * c, (b - a + 1) * c);
    ctx.strokeRect(cellX(l) + 1, cellY(b) + 1, (rr - l + 1) * c - 2, (b - a + 1) * c - 2);
    ctx.setLineDash([]);
  }
  // hover
  if (o.hover && o.hover.x >= 0) {
    ctx.strokeStyle = '#7a4fd6'; ctx.lineWidth = 2;
    ctx.strokeRect(cellX(o.hover.x) + 1, cellY(o.hover.r) + 1, c - 2, c - 2);
  }
  ctx.restore();

  // ---- pinned gutters ----
  const paper = '#fbf8f3';
  const bordered = p.border && p.mode !== 'round';
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, vw, areaB); ctx.clip();
  ctx.fillStyle = paper; ctx.fillRect(ox, 0, g.gl, areaB); ctx.fillRect(areaR, 0, g.gr + 2, areaB);
  const fs = Math.max(9, Math.min(14, c * 0.5));
  for (let r = r0; r <= r1; r++) {
    const py = cellY(r);
    const y = p.yarns[p.rowYarn[r]] || p.yarns[0];
    const isRow = o.row === r;
    // letter
    ctx.fillStyle = y.hex; ctx.fillRect(ox, py, c, c);
    ctx.fillStyle = inkFor(y.hex); ctx.font = `600 ${fs}px "Inter", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (c >= 9) ctx.fillText(y.letter, ox + c / 2, py + c * 0.54);
    if (bordered) {
      ctx.fillStyle = y.hex; ctx.fillRect(ox + c, py, c, c);
      if (c >= 10) arrow(ctx, ox + c, py, c, inkFor(y.hex), 1);
      ctx.fillStyle = y.hex; ctx.fillRect(areaR, py, c, c);
      if (c >= 10) arrow(ctx, areaR, py, c, inkFor(y.hex), -1);
    }
    // row number
    const nx = areaR + (bordered ? c : 0);
    ctx.fillStyle = isRow ? '#7a4fd6' : paper; ctx.fillRect(nx, py, g.gr - (bordered ? c : 0), c);
    if (c >= 9 || (r + 1) % 5 === 0) {
      ctx.fillStyle = isRow ? '#fff' : '#4a4652'; ctx.font = `${isRow ? 700 : 500} ${fs}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(String(r + 1), nx + 5, py + c * 0.54);
    }
  }
  ctx.strokeStyle = 'rgba(30,28,40,0.22)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let r = r0; r <= r1 + 1; r++) {
    const py = Math.round(cellY(r) + c) + 0.5;
    ctx.moveTo(ox, py); ctx.lineTo(ox + g.gl, py);
    if (bordered) { ctx.moveTo(areaR, py); ctx.lineTo(areaR + c, py); }
  }
  for (const gx of bordered ? [ox, ox + c, ox + 2 * c, areaR, areaR + c] : [ox, ox + c]) {
    ctx.moveTo(Math.round(gx) + 0.5, cellY(r1)); ctx.lineTo(Math.round(gx) + 0.5, cellY(r0) + c);
  }
  ctx.stroke();
  // rows worked again in bigger sizes: a bracket at the far right of the numbers
  if (o.plans !== false) for (const q of p.rowPlan || []) {
    if (!q.extra.some(n => n > 0) || q.r1 < r0 || q.r0 > r1) continue;
    const a = Math.max(q.r0, r0), b = Math.min(q.r1, r1);
    const bx = areaR + g.gr - 4, top = cellY(b) + 2, bot = cellY(a) + c - 2;
    ctx.strokeStyle = '#7a4fd6'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx - 5, top); ctx.lineTo(bx, top); ctx.lineTo(bx, bot); ctx.lineTo(bx - 5, bot); ctx.stroke();
  }
  ctx.restore();

  // stitch numbers along the bottom
  ctx.fillStyle = paper; ctx.fillRect(0, areaB, vw, vh - areaB);
  ctx.save();
  ctx.beginPath(); ctx.rect(areaL, areaB, areaR - areaL, g.gb); ctx.clip();
  const every = c >= 16 ? 1 : c >= 10 ? 5 : 10;
  ctx.fillStyle = '#4a4652'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.font = `500 ${Math.max(8, Math.min(11, c * 0.42))}px "JetBrains Mono", ui-monospace, monospace`;
  for (let x = x0; x <= x1; x++) {
    const s = p.w - x;
    const hl = o.hover && o.hover.x === x;
    if (s % every && s !== 1 && !hl) continue;
    ctx.fillStyle = hl ? '#7a4fd6' : '#4a4652';
    ctx.fillText(String(s), cellX(x) + c / 2, areaB + 4);
  }
  ctx.restore();
  return { g, ox, oy, cellX, cellY, areaL, areaR, areaB };
}

// Hit test: pixel in viewport → {r, x, zone}
export function hit(p, c, view, mx, my) {
  const g = geometry(p, c);
  const ox = Math.max(0, (view.vw - g.W) / 2), oy = Math.max(0, (view.vh - g.H) / 2);
  const sx = g.W > view.vw ? view.sx : 0, sy = g.H > view.vh ? view.sy : 0;
  const areaL = ox + g.gl, areaR = Math.min(view.vw, ox + g.W) - g.gr;
  const areaB = Math.min(view.vh, oy + g.H) - g.gb;
  const r = p.h - 1 - Math.floor((my - oy + sy) / c);
  const x = Math.floor((mx - ox - g.gl + sx) / c);
  let zone = 'cell';
  if (my > areaB) zone = 'bottom';
  else if (mx < areaL) zone = mx < ox + c ? 'letter' : 'left';
  else if (mx > areaR) zone = 'right';
  return { r, x, zone, inside: r >= 0 && r < p.h && x >= 0 && x < p.w };
}

export { region };
