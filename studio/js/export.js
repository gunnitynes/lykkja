import { polySVG } from './poly.js';
import { isPoly } from './model.js';
// Lykkja — export: vector charts, chart pages, PDF (print), PNG, text.
import { SC, X, L1, L2, R1, R2, T2, T3, lookGrid, toJSON, SYMBOLS } from './model.js';
import { inkFor } from './chart.js';
import { writtenRows, summary, toPlainText, rowHTML } from './written.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FONT = 'Calibri, Carlito, "Segoe UI", Arial, sans-serif';

export function symbolSVG(v, px, py, c, ink) {
  const sw = (c * 0.085).toFixed(2);
  const P = (fx, fy) => `${(px + fx * c).toFixed(2)},${(py + fy * c).toFixed(2)}`;
  const line = (a, b) => `<path d="M${P(...a)}L${P(...b)}" stroke="${ink}" stroke-width="${sw}" stroke-linecap="round" fill="none"/>`;
  switch (v) {
    case X: return `<text x="${(px + c / 2).toFixed(2)}" y="${(py + c * 0.74).toFixed(2)}" font-size="${(c * 0.64).toFixed(2)}" font-family='${FONT}' text-anchor="middle" fill="${ink}">X</text>`;
    case L1: return line([0.72, 0.2], [0.28, 0.8]);
    case L2: return line([0.58, 0.2], [0.18, 0.8]) + line([0.84, 0.2], [0.44, 0.8]);
    case R1: return line([0.28, 0.2], [0.72, 0.8]);
    case R2: return line([0.16, 0.2], [0.56, 0.8]) + line([0.42, 0.2], [0.82, 0.8]);
    case T2: return `<path d="M${P(0.22, 0.8)}L${P(0.5, 0.2)}L${P(0.78, 0.8)}" stroke="${ink}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" fill="none"/>`;
    case T3: return `<path d="M${P(0.2, 0.8)}L${P(0.5, 0.2)}L${P(0.8, 0.8)}M${P(0.5, 0.2)}L${P(0.5, 0.8)}" stroke="${ink}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" fill="none"/>`;
  }
  return '';
}

function arrowSVG(px, py, c, ink, dir) {
  const sw = (c * 0.07).toFixed(2);
  const [x1, y1, x2, y2] = (dir < 0 ? [0.72, 0.72, 0.3, 0.3] : [0.28, 0.72, 0.7, 0.3]).map((v, i) => (i % 2 ? py : px) + v * c);
  const s = c * 0.2;
  return `<path d="M${x1},${y1}L${x2},${y2}M${x2 + dir * s},${y2}L${x2},${y2}L${x2},${y2 + s}" stroke="${ink}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
}

// A chart (or a piece of one) as SVG, in Tinna's chart layout.
export function chartSVG(p, o = {}) {
  if (isPoly(p)) return polySVG(p, { cell: o.cell || 16, colored: o.colored !== false, look: o.look || lookGrid(p), title: o.title || '', symbolSVG });
  const c = o.cell || 20;
  const x0 = o.x0 ?? 0, x1 = o.x1 ?? p.w - 1, r0 = o.r0 ?? 0, r1 = o.r1 ?? p.h - 1;
  const colored = o.colored !== false;
  const look = o.look || lookGrid(p);
  const bordered = p.border && p.mode !== 'round';
  const showEnd = bordered && x1 === p.w - 1 ? 1 : 0;   // ↖ begin border on the right
  const showStart = bordered && x0 === 0 ? 1 : 0;       // ↗ end border on the left
  const titleH = o.title ? c * 2 : 0;
  const leftCols = 1 + showStart, numW = c * 1.6;
  const cols = x1 - x0 + 1, rows = r1 - r0 + 1;
  // Tinna's charts show the two foundation rows (not counted) under row 1
  const found = o.foundation !== false && r0 === 0 && p.mode !== 'round' ? 2 : 0;
  // and a bracket under the repeat: REPEAT THIS PART (n ST)
  const rp = p.repeat, rxR = p.w - 1 - rp.pre, rxL = rxR - rp.size + 1; // the first repeat worked (rightmost)
  const bracket = o.bracket !== false && rp.count > 1 && rxL >= x0 && rxR <= x1 && p.mode !== 'round';
  const W = leftCols * c + cols * c + showEnd * c + numW;
  const H = titleH + (rows + found) * c + c * 1.2 + (bracket ? c * 1.5 : 0);
  const gx = leftCols * c;
  const yOf = r => titleH + (r1 - r) * c;
  const xOf = x => gx + (x - x0) * c;
  const hex = p.yarns.map(y => y.hex);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" width="${W.toFixed(1)}" height="${H.toFixed(1)}">`;
  s += `<rect width="100%" height="100%" fill="#fff"/>`;
  if (o.title) s += `<text x="${(W / 2).toFixed(1)}" y="${(c * 1.25).toFixed(1)}" text-anchor="middle" font-family='${FONT}' font-weight="700" font-size="${(c * 0.8).toFixed(1)}" fill="#111">${esc(o.title)}</text>`;
  for (let r = r0; r <= r1; r++) {
    const py = yOf(r);
    const y = p.yarns[p.rowYarn[r]] || p.yarns[0];
    const yfill = colored ? y.hex : '#fff', yink = colored ? inkFor(y.hex) : '#111';
    s += `<rect x="0" y="${py}" width="${c}" height="${c}" fill="${yfill}"/>`;
    s += `<text x="${c / 2}" y="${(py + c * 0.72).toFixed(2)}" text-anchor="middle" font-family='${FONT}' font-size="${(c * 0.56).toFixed(2)}" fill="${yink}">${esc(y.letter)}</text>`;
    if (showStart) s += `<rect x="${c}" y="${py}" width="${c}" height="${c}" fill="${yfill}"/>` + arrowSVG(c, py, c, yink, 1);
    for (let x = x0; x <= x1; x++) {
      const fill = colored ? hex[look[r * p.w + x]] || '#fff' : '#fff';
      if (fill.toLowerCase() !== '#fff' && fill.toLowerCase() !== '#ffffff') s += `<rect x="${xOf(x)}" y="${py}" width="${c}" height="${c}" fill="${fill}"/>`;
      const v = p.cells[r * p.w + x];
      if (v) s += symbolSVG(v, xOf(x), py, c, colored ? inkFor(fill) : '#111');
    }
    const ex = xOf(x1) + c;
    if (showEnd) s += `<rect x="${ex}" y="${py}" width="${c}" height="${c}" fill="${yfill}"/>` + arrowSVG(ex, py, c, yink, -1);
    s += `<text x="${(ex + showEnd * c + numW / 2).toFixed(2)}" y="${(py + c * 0.72).toFixed(2)}" text-anchor="middle" font-family='${FONT}' font-size="${(c * 0.5).toFixed(2)}" fill="#111">${r + 1}</text>`;
  }
  // foundation rows: 1 is A, all SC; 2 is B, all SC, covered where row 1 has a DC
  for (let f = 0; f < found; f++) {
    const py = titleH + (rows + found - 1 - f) * c;
    const y = p.yarns[f % 2] || p.yarns[0];
    const yfill = colored ? y.hex : '#fff';
    s += `<rect x="0" y="${py}" width="${leftCols * c}" height="${c}" fill="${yfill}"/>`;
    s += `<text x="${(leftCols * c / 2).toFixed(2)}" y="${(py + c * 0.7).toFixed(2)}" text-anchor="middle" font-family='${FONT}' font-size="${(c * 0.38).toFixed(2)}" fill="${colored ? inkFor(y.hex) : '#111'}">F${f + 1}</text>`;
    for (let x = x0; x <= x1; x++) {
      let yi = f % 2;
      if (f === 1 && p.cells[x]) yi = p.rowYarn[0];
      const fill = colored ? hex[yi] || '#fff' : '#fff';
      if (fill.toLowerCase() !== '#fff' && fill.toLowerCase() !== '#ffffff') s += `<rect x="${xOf(x)}" y="${py}" width="${c}" height="${c}" fill="${fill}"/>`;
    }
    if (showEnd) s += `<rect x="${xOf(x1) + c}" y="${py}" width="${c}" height="${c}" fill="${yfill}"/>`;
  }
  // grid
  const top = titleH, bot = titleH + (rows + found) * c;
  let d = '';
  for (let i = 0; i <= leftCols + cols + showEnd; i++) { const X0 = i * c; d += `M${X0},${top}V${bot}`; }
  d += `M${W - numW + 0},${top}V${bot}M${W},${top}V${bot}`;
  for (let j = 0; j <= rows + found; j++) { const Y = top + j * c; d += `M0,${Y}H${W}`; }
  s += `<path d="${d}" stroke="#222" stroke-width="${(c * 0.04).toFixed(2)}" fill="none"/>`;
  // thick repeat lines
  const { pre, size, count } = p.repeat;
  let t = '';
  for (let k = 0; k <= count; k++) {
    const xb = p.w - (pre + k * size); // left edge of this visual column
    if (xb < x0 || xb > x1 + 1) continue;
    t += `M${xOf(xb)},${top}V${bot}`;
  }
  t += `M0,${top}H${W}M0,${bot}H${W}`;
  for (const k of Object.keys(p.lines || {})) { const u = +k; if (u - 1 >= r0 && u <= r1) t += `M0,${yOf(u - 1)}H${W - numW}`; }
  if (found) t += `M0,${top + rows * c}H${W}`; // thick line between row 1 and the foundation
  s += `<path d="${t}" stroke="#111" stroke-width="${(c * 0.14).toFixed(2)}" fill="none"/>`;
  // stitch numbers
  const every = o.every || 1;
  for (let x = x0; x <= x1; x++) {
    const n = p.w - x;
    if (n % every && n !== 1) continue;
    s += `<text x="${(xOf(x) + c / 2).toFixed(2)}" y="${(bot + c * 0.8).toFixed(2)}" text-anchor="middle" font-family='${FONT}' font-size="${(c * 0.42).toFixed(2)}" fill="#111">${n}</text>`;
  }
  if (bracket) {
    const bx0 = xOf(rxL), bx1 = xOf(rxR) + c, by = bot + c * 1.15, bh = c * 1.2;
    s += `<rect x="${bx0}" y="${by.toFixed(2)}" width="${bx1 - bx0}" height="${bh.toFixed(2)}" fill="#fff" stroke="#111" stroke-width="${(c * 0.1).toFixed(2)}"/>`;
    const long = `REPEAT THIS PART (${rp.size} ST) · ${rp.count} TIMES IN THE CHART`, mid = `REPEAT THIS PART (${rp.size} ST)`, short = `REPEAT (${rp.size} ST)`;
    const fits = t => t.length * c * 0.42 * 0.62 < bx1 - bx0 - c * 0.4;
    const label = fits(long) ? long : fits(mid) ? mid : short;
    s += `<text x="${((bx0 + bx1) / 2).toFixed(2)}" y="${(by + bh * 0.68).toFixed(2)}" text-anchor="middle" font-family='${FONT}' font-weight="700" font-size="${(c * 0.42).toFixed(2)}" fill="#111">${label}</text>`;
  }
  s += '</svg>';
  return { svg: s, W, H };
}

// Split into pages: columns from the right (stitch 1 first), rows from the bottom.
export function chartPages(p, maxCols, maxRows) {
  if (isPoly(p)) return [{ label: 'CHART 1' }];
  const pages = [];
  const colChunks = [];
  for (let s = 0; s < p.w; s += maxCols) {
    const x1 = p.w - 1 - s, x0 = Math.max(0, x1 - maxCols + 1);
    colChunks.push([x0, x1]);
  }
  let n = 0;
  for (let r0 = 0; r0 < p.h; r0 += maxRows) {
    n++;
    const r1 = Math.min(p.h - 1, r0 + maxRows - 1);
    colChunks.forEach(([x0, x1], i) => {
      pages.push({ x0, x1, r0, r1, label: `CHART ${n}${colChunks.length > 1 ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i] : ''}` });
    });
  }
  return pages;
}

export function keySVG(p) {
  const used = new Set(p.cells);
  const c = 26;
  const items = [{ v: SC, name: 'SC into the back loop of next ST' }, ...SYMBOLS.filter(s => used.has(s.v)).map(s => ({ v: s.v, name: s.name.replace('DC (or FPDC)', `DC (or FPDC around a DC two ${isPoly(p) ? 'rounds' : 'rows'} down)`) }))];
  if (isPoly(p)) items.push({ txt: p.poly.first === 'HDC' ? 'T' : p.poly.first === 'DC' ? 'X' : '', name: `${p.poly.first} — round 1, into the magic loop` }, { txt: 'ch', name: `${p.poly.chains} CH in the corner. Next round, work into each chain like a stitch (back loop)` }, { pink: 1, name: 'first stitch of the round — join here with the next colour' });
  if (p.border && p.mode !== 'round' && !isPoly(p)) items.push({ arrow: 1, name: 'border stitch at the end of row' }, { arrow: -1, name: 'border stitch at the beginning of row' });
  const H = items.length * (c + 10) + 10, W = 520;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
  items.forEach((it, i) => {
    const y = 6 + i * (c + 10);
    s += `<rect x="1" y="${y}" width="${c}" height="${c}" fill="#fff" stroke="${it.pink ? '#ec2c8c' : '#222'}" stroke-width="${it.pink ? 3 : 1}"/>`;
    if (it.txt != null) s += `<text x="${1 + c / 2}" y="${y + c * 0.68}" text-anchor="middle" font-family='${FONT}' font-size="${it.txt === 'ch' ? 12 : 15}" fill="#555">${it.txt}</text>`;
    else if (!it.pink) s += it.arrow ? arrowSVG(1, y, c, '#111', it.arrow) : symbolSVG(it.v, 1, y, c, '#111');
    s += `<text x="${c + 14}" y="${y + c * 0.68}" font-family='${FONT}' font-size="15" fill="#111">= ${esc(it.name)}</text>`;
  });
  return s + '</svg>';
}

function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const safeName = s => (s || 'pattern').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '_') || 'pattern';

export function downloadProject(p) {
  download(`${safeName(p.name)}.lykkja`, new Blob([JSON.stringify(toJSON(p))], { type: 'application/json' }));
}

export function downloadSVG(p, o) {
  const { svg } = chartSVG(p, o);
  download(`${safeName(p.name)}_chart.svg`, new Blob([svg], { type: 'image/svg+xml' }));
}

export async function svgToPNG(svg, W, H, scale = 3) {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const max = 16000;
  const k = Math.min(scale, max / W, max / H);
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  URL.revokeObjectURL(url);
  return new Promise(res => cv.toBlob(res, 'image/png'));
}

export async function downloadPNG(p, o, suffix = 'chart') {
  const { svg, W, H } = chartSVG(p, o);
  const blob = await svgToPNG(svg, W, H, o.scale || 3);
  download(`${safeName(p.name)}_${suffix}.png`, blob);
}

export async function downloadPagesPNG(p, o) {
  const pages = chartPages(p, o.cols, o.rows);
  const look = lookGrid(p);
  for (const pg of pages) {
    const title = `${pg.label} – ${(o.title || p.name).toUpperCase()}`;
    await downloadPNG(p, { ...o, ...pg, look, title }, pg.label.replace(/\s+/g, '_'));
    await new Promise(r => setTimeout(r, 350));
  }
}

export function downloadText(p) {
  download(`${safeName(p.name)}_written.txt`, new Blob([toPlainText(p)], { type: 'text/plain;charset=utf-8' }));
}

export async function copyRich(p) {
  const rows = writtenRows(p);
  let html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">`;
  for (const w of rows) {
    html += `<p style="margin:0 0 8pt">${rowHTML(w.text)}</p>`;
    if (w.note) html += `<p style="margin:0 0 8pt"><i>${esc(w.note)}</i></p>`;
  }
  html += '</div>';
  const text = rows.map(w => w.text + (w.note ? '\n' + w.note : '')).join('\n');
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    })]);
  } catch {
    await navigator.clipboard.writeText(text);
  }
}

// Build a printable document and open the print dialog (→ Save as PDF).
export function printPattern(p, o) {
  const look = lookGrid(p);
  const name = o.title || p.name;
  const parts = [];
  if (o.key) {
    parts.push(`<section class="pg"><h2>Symbols for the chart</h2>${keySVG(p)}
      <p class="small">If the box is empty you work a SC there; if there is a symbol you work a DC there. ${isPoly(p) ? 'Each round is one ring of boxes, worked with one colour, counter-clockwise from the pink box. The thick lines mark the middle of each side.' : 'Each row is worked with one colour — the colour in the first column.'}</p></section>`);
  }
  if (o.charts) {
    for (const pg of chartPages(p, o.cols, o.rows)) {
      const { svg, W, H } = chartSVG(p, { ...pg, look, cell: isPoly(p) ? 18 : 20, colored: o.colored, title: `${pg.label} – ${name.toUpperCase()}` });
      parts.push(`<section class="pg chart ${W > H * 1.15 ? 'land' : ''}">${svg}</section>`);
    }
  }
  if (o.written) {
    const rows = writtenRows(p);
    parts.push(`<section class="written"><h2>${esc(name)} — written instructions</h2>${summary(p).map(l => `<p class="small">${esc(l)}</p>`).join('')}
      ${rows.map(w => `<p>${rowHTML(w.text)}</p>${w.note ? `<p><i>${esc(w.note)}</i></p>` : ''}`).join('')}</section>`);
  }
  if (o.preview && o.previewURL) {
    parts.push(`<section class="pg"><h2>${esc(name)}</h2><img src="${o.previewURL}" style="max-width:100%;max-height:240mm"></section>`);
  }
  const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(name)}</title><style>
    @page { margin: 14mm; }
    @page land { size: landscape; }
    body { font-family: ${FONT}; color: #111; margin: 0; }
    h2 { font-size: 15pt; margin: 0 0 10pt; }
    .pg { page-break-after: always; break-after: page; }
    .pg:last-child { page-break-after: auto; }
    .chart { display: flex; align-items: flex-start; justify-content: center; }
    .chart svg { max-width: 100%; height: auto; max-height: 265mm; }
    .chart.land { page: land; }
    .chart.land svg { max-height: 178mm; }
    .written { columns: 2; column-gap: 9mm; font-size: 10.5pt; line-height: 1.35; }
    .written h2 { column-span: all; }
    .written p { margin: 0 0 7pt; break-inside: avoid; }
    .small { font-size: 9.5pt; color: #333; }
  </style></head><body>${parts.join('')}</body></html>`;
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(fr);
  fr.contentDocument.open(); fr.contentDocument.write(doc); fr.contentDocument.close();
  if (o.noPrint) return fr;
  setTimeout(() => {
    fr.contentWindow.focus();
    fr.contentWindow.print();
    setTimeout(() => fr.remove(), 60000);
  }, 400);
}

// Share the recipe from the phone (or the computer's share menu): the written
// rows as text, the chart and the fabric as pictures. Without a share sheet,
// the text is copied and the chart picture saved.
// The recipe, made ready before she presses Share (a phone only opens its
// share menu straight after the tap, so the pictures are made first).
export async function prepareRecipe(p, { title, fabricURL } = {}) {
  const name = title || p.name || 'Pattern';
  const rows = writtenRows(p).map(w => w.text + (w.note ? '\n' + w.note : ''));
  const { svg, W, H } = chartSVG(p, { colored: true, cell: 22, title: name.toUpperCase() });
  const chart = new File([await svgToPNG(svg, W, H, 2)], `${safeName(name)}_chart.png`, { type: 'image/png' });
  let fabric = null;
  // the fabric as a photo-sized JPEG: light enough for a text message
  if (fabricURL) {
    try {
      const img = new Image(); img.src = fabricURL; await img.decode();
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
      const b = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.88));
      if (b) fabric = new File([b], `${safeName(name)}_fabric.jpg`, { type: 'image/jpeg' });
    } catch { fabric = null; }
  }
  return { name, head: summary(p), rows, chart, fabric };
}
// what goes: { rows, chart, fabric } true/false, sign = a line at the end
export function recipeText(R, { sign = '' } = {}) {
  return `${R.name}\n\n${R.head.join('\n')}\n\n${R.rows.join('\n')}\n` + (sign.trim() ? `\n${sign.trim()}\n` : '');
}
export function recipeData(R, pick, sign) {
  const files = [pick.chart && R.chart, pick.fabric && R.fabric].filter(Boolean);
  const text = pick.rows ? recipeText(R, { sign }) : (sign.trim() ? `${R.name}\n${sign.trim()}` : R.name);
  const tries = [];
  if (files.length) tries.push({ title: R.name, text, files });
  if (files.length && !pick.rows) tries.push({ title: R.name, files });
  if (!files.length || pick.rows) tries.push({ title: R.name, text });
  return tries.find(d => navigator.canShare?.(d)) || null;
}
export const canShareFiles = () => { try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }); } catch { return false; } };
export function saveFile(f) { download(f.name, f); }
