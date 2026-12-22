// Lykkja — the studio.
import * as M from './model.js';
import { drawEditor, hit, geometry } from './chart.js';
import { drawFabric, thumb, columns } from './fabric.js';
import { drawPolyEditor, polyEditorHit, polyBox, drawPolyFabric, polyFabricHit, polyThumb, cellCentres } from './poly.js';
import { writtenRows, summary, WORDING_PRESETS, rowHTML, fmtSizes, proofread, lengthPlan } from './written.js';
import * as EX from './export.js?v=3';
import * as DB from './store.js?v=2';
import { initStudio } from './studio.js';
import { initPhoto } from './photo.js';
import { initLens, seeds } from './lens.js?v=17';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const prefs = JSON.parse(localStorage.getItem('lykkja.prefs') || '{}');
const S = {
  p: null, tool: 'x', sym: M.L1, brush: 1, cell: prefs.cell || 22,
  colored: prefs.colored ?? true, showFP: prefs.showFP ?? true, guides: true,
  hover: null, row: null, sel: null, clip: null, ghost: null,
  look: null, issues: [], tab: prefs.tab || 'preview', space: false,
};
const savePrefs = () => localStorage.setItem('lykkja.prefs', JSON.stringify({ cell: S.cell, colored: S.colored, showFP: S.showFP, tab: S.tab, panelW: prefs.panelW }));

// ---------------- history ----------------
const H = { undo: [], redo: [] };
const deep = o => JSON.parse(JSON.stringify(o));
function snap() {
  const p = S.p;
  return {
    w: p.w, h: p.h, cells: p.cells.slice(), rowYarn: [...p.rowYarn], repeat: { ...p.repeat }, yarns: deep(p.yarns),
    notes: { ...p.notes }, overrides: deep(p.overrides), fpOv: deep(p.fpOv || {}), border: p.border, mode: p.mode,
    sizes: p.sizes, fpdc: p.fpdc, name: p.name, designer: p.designer || "",
    lines: { ...(p.lines || {}) }, rowPlan: deep(p.rowPlan || []), frame: p.frame ? { ...p.frame } : null,
  };
}
function restore(s) {
  Object.assign(S.p, deep({ ...s, cells: null }), { cells: s.cells.slice(), rowYarn: [...s.rowYarn] });
  if (!S.p.frame) delete S.p.frame;
}
function sameSnap(a, b) {
  if (a.w !== b.w || a.h !== b.h || a.cells.length !== b.cells.length) return false;
  for (let i = 0; i < a.cells.length; i++) if (a.cells[i] !== b.cells[i]) return false;
  return JSON.stringify({ ...a, cells: 0 }) === JSON.stringify({ ...b, cells: 0 });
}
function checkpoint(s = snap()) {
  H.undo.push(s);
  if (H.undo.length > 200) H.undo.shift();
  H.redo.length = 0;
  syncUndo();
}
function undo() { if (!H.undo.length) return; H.redo.push(snap()); restore(H.undo.pop()); changed(true); syncUndo(); }
function redo() { if (!H.redo.length) return; H.undo.push(snap()); restore(H.redo.pop()); changed(true); syncUndo(); }
function syncUndo() { $('#btnUndo').disabled = !H.undo.length; $('#btnRedo').disabled = !H.redo.length; }
// Do a change as one undo step
function act(fn, structural = false) {
  const before = snap();
  const r = fn();
  if (!sameSnap(before, snap())) { checkpoint(before); changed(structural); }
  return r;
}

// ---------------- change propagation ----------------
let panelTimer = 0;
function changed(structural = false) {
  S.p.modified = Date.now();
  S.look = M.lookGrid(S.p);
  S.issues = M.check(S.p);
  if (S.row != null && S.row >= S.p.h) S.row = null;
  if (structural) { updateSpacer(); fillPatternForm(); renderColours(); }
  draw();
  clearTimeout(panelTimer);
  panelTimer = setTimeout(renderPanels, 90);
  scheduleSave();
  updateIssuesPill();
}

// ---------------- chart canvas ----------------
const scroll = $('#chartScroll'), canvas = $('#chartCanvas'), spacer = $('#chartSpacer');
const ctx = canvas.getContext('2d');
const view = () => ({ sx: scroll.scrollLeft, sy: scroll.scrollTop, vw: scroll.clientWidth, vh: scroll.clientHeight });
const poly = () => M.isPoly(S.p);
const hitAt = (mx, my) => poly() ? polyEditorHit(S.p, S.cell, view(), mx, my) : hit(S.p, S.cell, view(), mx, my);
const thumbOf = (p, look) => M.isPoly(p) ? polyThumb(p, look) : thumb(p, look);
function updateSpacer() {
  if (!S.p) return;
  if (poly()) { const sz = Math.ceil(polyBox(S.p) * S.cell); spacer.style.width = sz + 'px'; spacer.style.height = sz + 'px'; return; }
  const g = geometry(S.p, S.cell);
  spacer.style.width = g.W + 'px';
  spacer.style.height = g.H + 'px';
}
function resizeCanvas() {
  const v = view(), dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(v.vw * dpr); canvas.height = Math.round(v.vh * dpr);
  canvas.style.width = v.vw + 'px'; canvas.style.height = v.vh + 'px';
  draw();
}
let raf = 0;
function draw() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    if (!S.p) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    (poly() ? drawPolyEditor : drawEditor)(ctx, S.p, S.cell, view(), {
      colored: S.colored, look: S.look, issues: S.issues, sel: S.sel, hover: S.hover, row: S.row,
      showFP: S.showFP, guides: S.guides, ghost: S.ghost,
    });
  });
}
new ResizeObserver(() => { resizeCanvas(); if (S.autoFit) zoomFit(true); }).observe(scroll);
scroll.addEventListener('scroll', draw);

function zoomTo(cell, mx, my) {
  S.autoFit = false;
  const old = S.cell;
  cell = clamp(Math.round(cell), 4, 60);
  if (cell === old) return;
  const v = view();
  if (mx == null) { mx = v.vw / 2; my = v.vh / 2; }
  const px = mx + v.sx, py = my + v.sy;
  S.cell = cell;
  updateSpacer();
  scroll.scrollLeft = px * cell / old - mx;
  scroll.scrollTop = py * cell / old - my;
  draw(); savePrefs();
}
function zoomFit(keep) {
  if (keep !== true) S.autoFit = true;
  const v = view(), g = geometry(S.p, 1);
  if (poly()) S.cell = clamp(Math.floor(Math.min(v.vw - 16, v.vh - 16) / polyBox(S.p)), 4, 40);
  else {
    const cw = (v.vw - 90) / S.p.w, ch = (v.vh - 24) / S.p.h;
    S.cell = clamp(Math.floor(Math.min(cw, ch)), 4, 40);
  }
  updateSpacer(); draw(); savePrefs();
  void g;
}
function scrollToCell(r, x) {
  if (poly()) { draw(); return; }
  const v = view(), g = geometry(S.p, S.cell);
  const py = (S.p.h - 1 - r) * S.cell;
  if (py < v.sy + S.cell || py > v.sy + v.vh - g.gb - 2 * S.cell) scroll.scrollTop = py - v.vh / 2;
  if (x != null) {
    const px = g.gl + x * S.cell;
    if (px < v.sx + g.gl || px > v.sx + v.vw - g.gr - S.cell) scroll.scrollLeft = px - v.vw / 2;
  }
  draw();
}

// ---------------- tools ----------------
function setTool(t) {
  S.tool = t;
  if (t !== 'select') { S.sel = null; S.ghost = null; }
  $$('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  const touch = matchMedia('(max-width: 760px)').matches, click = touch ? 'tap' : 'click', Click = touch ? 'Tap' : 'Click';
  const tip = { paint: `Paint the look: ${click} where colour ${brushLetter()} should show. The DCs are placed for you`, fill: `Fill an area with colour ${brushLetter()}`, fp: `${Click} a DC to switch: automatic → FPDC → DC`, select: touch ? 'Drag to select. Copy, paste and flip work with the keyboard on a computer' : 'Drag to select. Ctrl+C copy · Ctrl+V paste · H flip · Delete clear' }[t];
  showTip(tip);
  draw();
}
function brushLetter() { const y = S.p.yarns[S.p.rowYarn[S.brush] ?? S.brush]; return y ? y.letter : 'AB'[S.brush]; }
let tipTimer = 0;
function showTip(t) {
  const el = $('#tip');
  clearTimeout(tipTimer);
  if (!t) { el.hidden = true; return; }
  el.textContent = t; el.hidden = false;
  tipTimer = setTimeout(() => (el.hidden = true), 3200);
}
$$('.tool').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
$$('#slants button').forEach(b => b.addEventListener('click', () => { setSym(+b.dataset.sym); setTool('slant'); }));
function setSym(v) {
  S.sym = v;
  const sy = M.SYMBOLS.find(s => s.v === v);
  $('#slantGlyph').textContent = sy.glyph;
  $('#slantName').textContent = v === M.T2 ? '2tog' : v === M.T3 ? '3tog' : 'slant';
  $$('#slants button').forEach(b => b.classList.toggle('on', +b.dataset.sym === v));
}
$$('#brushes button').forEach(b => b.addEventListener('click', () => { setBrush(+b.dataset.brush); if (!['paint', 'fill'].includes(S.tool)) setTool('paint'); }));
function setBrush(b) {
  S.brush = b;
  $$('#brushes button').forEach(x => x.classList.toggle('on', +x.dataset.brush === b));
}
function syncBrushes() {
  [0, 1].forEach(b => {
    const y = S.p.yarns[S.p.rowYarn[b] ?? b] || S.p.yarns[0];
    const el = b ? $('#brushB') : $('#brushA');
    el.style.background = y.hex; el.style.color = inkOf(y.hex); el.textContent = y.letter;
  });
}
function inkOf(hex) { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 150 ? '#1d1b22' : '#fff'; }

$$('.tog').forEach(b => b.addEventListener('click', () => toggle(b.dataset.toggle)));
function toggle(k) {
  if (k === 'link' || k === 'mirror') { S.p[k] = !S.p[k]; scheduleSave(); }
  else { S[k] = !S[k]; savePrefs(); }
  syncToggles(); draw();
  if (k === 'link') showTip(S.p.link ? 'Drawing in every repeat at once' : 'Drawing in this repeat only');
  if (k === 'mirror') showTip(S.p.mirror ? 'Mirror on: the other half is drawn for you' : 'Mirror off');
}
function syncToggles() {
  $$('.tog').forEach(b => {
    const k = b.dataset.toggle;
    b.classList.toggle('on', !!(k === 'link' || k === 'mirror' ? S.p[k] : S[k]));
  });
}

// Paint the look in role b (0 = A rows' colour, 1 = B rows' colour).
const paintRole = (r, x, b) => M.paintRole(S.p, r, x, b);
const roleAt = (r, x) => M.above(S.p, r, x).some(a => M.get(S.p, r + 1, a) !== M.SC) ? 1 - (r % 2) : r % 2;
function neighbours(r, x) {
  const p = S.p;
  if (!M.isPoly(p)) return [[r + 1, x], [r - 1, x], [r, x + 1], [r, x - 1]];
  const out = [[r, M.beside(p, r, x, 1)], [r, M.beside(p, r, x, -1)]];
  const b = M.below(p, r, x); if (b >= 0) out.push([r - 1, b]);
  for (const a of M.above(p, r, x)) out.push([r + 1, a]);
  return out;
}
function floodFill(r, x, b) {
  const p = S.p, start = roleAt(r, x);
  if (start === b) return;
  const seen = new Uint8Array(p.w * p.h), stack = [[r, x]], region = [];
  while (stack.length) {
    const [rr, xx] = stack.pop();
    if (rr < 0 || rr >= p.h || xx < 0 || xx >= M.count(p, rr)) continue;
    const i = rr * p.w + xx;
    if (seen[i] || roleAt(rr, xx) !== start) continue;
    seen[i] = 1; region.push([rr, xx]);
    stack.push(...neighbours(rr, xx));
  }
  for (const [rr, xx] of region) paintRole(rr, xx, b);
}

function lineCells(a, b) {
  const out = [];
  let x0 = a.x, y0 = a.r; const x1 = b.x, y1 = b.r;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push({ r: y0, x: x0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return out;
}

let stroke = null, pan = null;
function evPos(e) { const rc = scroll.getBoundingClientRect(); return { mx: e.clientX - rc.left, my: e.clientY - rc.top }; }

// touch: one finger draws (after a short wait, so a second finger can still make it a gesture);
// two fingers move and pinch-zoom the chart
const touches = new Map();
let pending = null, pendingT = 0, gesture = null, gestureLock = false;
const capture = id => { try { scroll.setPointerCapture(id); } catch {} };
function firePending() {
  clearTimeout(pendingT);
  const p = pending; pending = null;
  if (p) chartDown(p);
}
function twoPoints() {
  const [a, b] = [...touches.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
function startGesture() {
  clearTimeout(pendingT); pending = null;
  if (stroke) {
    if (stroke.before) { restore(stroke.before); changedLight(); }
    if (stroke.kind === 'sel') { S.sel = null; updateSelStatus(); draw(); }
    stroke = null;
  }
  const q = twoPoints();
  gesture = { d0: Math.max(q.d, 1), c0: S.cell, x: q.x, y: q.y };
}
function moveGesture() {
  const q = twoPoints(), rc = scroll.getBoundingClientRect();
  zoomTo(gesture.c0 * q.d / gesture.d0, q.x - rc.left, q.y - rc.top);
  scroll.scrollLeft -= q.x - gesture.x; scroll.scrollTop -= q.y - gesture.y;
  gesture.x = q.x; gesture.y = q.y;
}
scroll.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return chartDown(e);
  e.preventDefault();
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) return startGesture();
  if (touches.size > 2 || gestureLock) return;
  pending = { clientX: e.clientX, clientY: e.clientY, button: 0, pointerId: e.pointerId, preventDefault() {} };
  pendingT = setTimeout(firePending, 90);
});
function chartDown(e) {
  closeMenu();
  const { mx, my } = evPos(e);
  if (mx > scroll.clientWidth || my > scroll.clientHeight) return; // scrollbar
  if (e.button === 1 || (e.button === 0 && S.space)) {
    pan = { x: e.clientX, y: e.clientY, sx: scroll.scrollLeft, sy: scroll.scrollTop };
    capture(e.pointerId); e.preventDefault(); return;
  }
  if (e.button !== 0) return;
  const h = hitAt(mx, my);
  if (h.r < 0 || h.r >= S.p.h) return;
  if (poly() && S.tool === 'select') { showTip('Select & copy works on flat charts. In a shape, Link draws every side at once and Mirror both halves of a side.'); return; }
  if (h.zone === 'letter') { openYarnMenu(h.r, e.clientX, e.clientY); return; }
  if (h.zone === 'right') { openRowMenu(h.r, e.clientX, e.clientY); return; } // the row number: the row's options
  if (h.zone === 'left') { setRow(h.r, true); return; }
  if (h.zone !== 'cell' || !h.inside) return;
  e.preventDefault();
  const p = S.p;
  if (S.tool === 'select') {
    if (S.ghost) { placeGhost(); return; }
    stroke = { kind: 'sel', a: h };
    S.sel = { r0: h.r, r1: h.r, x0: h.x, x1: h.x };
    capture(e.pointerId); draw(); updateSelStatus(); return;
  }
  if (S.tool === 'fill') { act(() => floodFill(h.r, h.x, S.brush)); return; }
  if (S.tool === 'fp') {
    if (M.get(p, h.r, h.x) === M.SC) { showTip('Click a DC (a box with a symbol) to choose DC or FPDC'); return; }
    act(() => M.cycleFP(p, h.r, h.x));
    const fp = M.legInfo(p, h.r, h.x).some(l => l.fp);
    const ov = M.fpOverride(p, h.r, h.x);
    showTip(`${ov === undefined ? 'Automatic' : 'Your choice'}: written as ${fp ? 'FPDC' : 'DC'}${M.legInfo(p, h.r, h.x).every(l => M.get(p, h.r - 2, l.tx) === M.SC) ? ' (it lands on a SC, so it is always a DC)' : ''}`);
    return;
  }
  let value = null;
  if (S.tool === 'x' || S.tool === 'slant') {
    const v = S.tool === 'x' ? M.X : S.sym;
    value = M.get(p, h.r, h.x) === v ? M.SC : v;
  } else if (S.tool === 'erase') value = M.SC;
  if (poly() && value && value !== M.SC && (h.r < 2 || M.isChain(p, h.r, h.x))) { showTip(h.r < 2 ? 'The first two rounds are plain — DCs start in round 3' : 'This is a corner chain space — DCs go on the sides'); }
  stroke = { kind: S.tool, value, last: h, lastPx: { mx, my }, before: snap() };
  applyAt(h);
  capture(e.pointerId);
  changedLight();
}

function applyAt(h) {
  if (h.r < 0 || h.r >= S.p.h || h.x < 0 || h.x >= M.count(S.p, h.r)) return;
  if (stroke.kind === 'paint') paintRole(h.r, h.x, S.brush);
  else M.setCell(S.p, h.r, h.x, stroke.value);
}
// during a stroke: redraw fast, update panels after
function changedLight() {
  S.look = M.lookGrid(S.p);
  S.issues = M.check(S.p);
  draw();
}

scroll.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture) return moveGesture();
    if (gestureLock) return;
    if (pending && Math.hypot(e.clientX - pending.clientX, e.clientY - pending.clientY) > 5) firePending();
  }
  const { mx, my } = evPos(e);
  if (pan) {
    scroll.scrollLeft = pan.sx - (e.clientX - pan.x);
    scroll.scrollTop = pan.sy - (e.clientY - pan.y);
    return;
  }
  const h = hitAt(mx, my);
  const inside = h.inside && h.zone === 'cell';
  const nh = inside ? { r: h.r, x: h.x } : null;
  if (JSON.stringify(nh) !== JSON.stringify(S.hover)) {
    S.hover = nh;
    if (S.ghost && nh) { S.ghost.r = nh.r - S.ghost.h + 1; S.ghost.x = nh.x; }
    updateHoverStatus(h);
    draw();
  }
  if (!stroke) return;
  if (poly()) { // walk the pointer path in small steps
    const a = stroke.lastPx, d = Math.hypot(mx - a.mx, my - a.my), n = Math.max(1, Math.ceil(d / (S.cell / 3)));
    let any = false;
    for (let i = 1; i <= n; i++) {
      const q = polyEditorHit(S.p, S.cell, view(), a.mx + (mx - a.mx) * i / n, a.my + (my - a.my) * i / n);
      if (!q.inside || (q.r === stroke.last.r && q.x === stroke.last.x)) continue;
      applyAt(q); stroke.last = q; any = true;
    }
    stroke.lastPx = { mx, my };
    if (any) changedLight();
    return;
  }
  const hr = { r: clamp(h.r, 0, S.p.h - 1), x: clamp(h.x, 0, S.p.w - 1) };
  if (stroke.kind === 'sel') {
    S.sel = { r0: Math.min(stroke.a.r, hr.r), r1: Math.max(stroke.a.r, hr.r), x0: Math.min(stroke.a.x, hr.x), x1: Math.max(stroke.a.x, hr.x) };
    updateSelStatus(); draw(); return;
  }
  if (hr.r === stroke.last.r && hr.x === stroke.last.x) return;
  for (const c of lineCells(stroke.last, hr).slice(1)) applyAt(c);
  stroke.last = hr;
  changedLight();
});

function endStroke() {
  if (pan) { pan = null; return; }
  if (!stroke) return;
  if (stroke.before && !sameSnap(stroke.before, snap())) { checkpoint(stroke.before); changed(); }
  stroke = null;
}
function touchUp(e, cancel) {
  if (e.pointerType !== 'touch') return;
  if (pending && pending.pointerId === e.pointerId) { if (cancel) { clearTimeout(pendingT); pending = null; } else firePending(); }
  touches.delete(e.pointerId);
  if (gesture && touches.size < 2) { gesture = null; gestureLock = touches.size > 0; }
  if (!touches.size) { gestureLock = false; if (S.hover) { S.hover = null; setTimeout(draw, 0); } }
}
scroll.addEventListener('pointerup', e => { touchUp(e); endStroke(); });
scroll.addEventListener('pointercancel', e => { touchUp(e, true); endStroke(); });
scroll.addEventListener('pointerleave', () => { if (!stroke && S.hover) { S.hover = null; draw(); $('#stHover').textContent = 'Point at the chart · click a row number for row options'; } });

scroll.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  const { mx, my } = evPos(e);
  zoomTo(S.cell * Math.exp(-e.deltaY * 0.01), mx, my);
}, { passive: false });

scroll.addEventListener('contextmenu', e => {
  e.preventDefault();
  const { mx, my } = evPos(e);
  const h = hitAt(mx, my);
  if (h.r < 0 || h.r >= S.p.h) return;
  openRowMenu(h.r, e.clientX, e.clientY);
});

function updateHoverStatus(h) {
  const p = S.p;
  if (!h.inside || h.zone !== 'cell') {
    $('#stHover').textContent = h.r >= 0 && h.r < p.h ? `Row ${h.r + 1} · colour ${p.yarns[p.rowYarn[h.r]]?.letter}` : 'Point at the chart';
    return;
  }
  const v = M.get(p, h.r, h.x);
  let what = 'SC';
  if (v) {
    const L = M.legInfo(p, h.r, h.x);
    const sy = M.SYMBOLS.find(s => s.v === v);
    what = (L.every(l => l.fp) ? sy.name.replace(/^DC/, 'FPDC') : sy.name).replace(' (or FPDC)', '');
  }
  if (M.isPoly(p)) {
    const q = M.polyPos(p, h.r, h.x);
    const where = q.corner ? (h.r ? `corner ${q.side + 1} (${p.poly.chains} CH)` : `side ${q.side + 1}, last st`) : `side ${q.side + 1}, stitch ${q.j + 1} of ${M.sideLen(p, h.r)}`;
    $('#stHover').textContent = `Round ${h.r + 1} (${p.yarns[p.rowYarn[h.r]]?.letter}) · ${where}${q.corner && h.r ? '' : ' · ' + (h.r === 0 ? p.poly.first : what)}`;
    return;
  }
  const reg = M.region(p, h.x);
  const where = reg.zone === 'rep' ? `repeat ${reg.k + 1}, st ${reg.o + 1}` : reg.zone === 'pre' ? 'before the repeat' : 'after the repeat';
  $('#stHover').textContent = `Row ${h.r + 1} (${p.yarns[p.rowYarn[h.r]]?.letter}) · stitch ${M.stitchNo(p, h.x)} · ${where} · ${what}`;
}
function updateSelStatus() {
  const s = S.sel;
  $('#stSel').textContent = s ? `${s.x1 - s.x0 + 1} × ${s.r1 - s.r0 + 1} selected` : '';
}

// ---------------- selection & clipboard ----------------
function copySel() {
  const s = S.sel; if (!s) return false;
  const w = s.x1 - s.x0 + 1, h = s.r1 - s.r0 + 1, cells = new Uint8Array(w * h);
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) cells[i * w + j] = M.get(S.p, s.r0 + i, s.x0 + j);
  S.clip = { w, h, cells };
  return true;
}
function clearSel() {
  const s = S.sel; if (!s) return;
  act(() => { for (let r = s.r0; r <= s.r1; r++) for (let x = s.x0; x <= s.x1; x++) M.setCell(S.p, r, x, M.SC); });
}
function flipSel() {
  const s = S.sel; if (!s) return;
  act(() => {
    const p = S.p, link = p.link, mir = p.mirror;
    p.link = false; p.mirror = false;
    for (let r = s.r0; r <= s.r1; r++) {
      const row = [];
      for (let x = s.x0; x <= s.x1; x++) row.push(M.get(p, r, x));
      row.reverse().forEach((v, j) => { p.cells[r * p.w + s.x0 + j] = M.mirrorSymbol(v); });
    }
    p.link = link; p.mirror = mir;
    if (link) { // re-spread into the other repeats
      for (let r = s.r0; r <= s.r1; r++) for (let x = s.x0; x <= s.x1; x++) M.setCell(p, r, x, M.get(p, r, x));
    }
  });
}
function startPaste() {
  if (!S.clip) { showTip('Select something and copy it first (Ctrl+C)'); return; }
  setTool('select');
  S.sel = null;
  const h = S.hover || { r: Math.max(0, S.p.h - S.clip.h), x: 0 };
  S.ghost = { ...S.clip, r: h.r - S.clip.h + 1, x: h.x };
  showTip('Click to place · Esc to cancel · H to flip');
  draw();
}
function placeGhost() {
  const g = S.ghost; if (!g) return;
  act(() => {
    for (let i = 0; i < g.h; i++) for (let j = 0; j < g.w; j++) M.setCell(S.p, g.r + i, g.x + j, g.cells[i * g.w + j]);
  });
  S.sel = { r0: Math.max(0, g.r), r1: Math.min(S.p.h - 1, g.r + g.h - 1), x0: Math.max(0, g.x), x1: Math.min(S.p.w - 1, g.x + g.w - 1) };
  S.ghost = null; updateSelStatus(); draw();
}
function flipGhost() {
  const g = S.ghost; if (!g) return;
  const out = new Uint8Array(g.cells.length);
  for (let i = 0; i < g.h; i++) for (let j = 0; j < g.w; j++) out[i * g.w + (g.w - 1 - j)] = M.mirrorSymbol(g.cells[i * g.w + j]);
  g.cells = out; draw();
}

// ---------------- row menu ----------------
const menu = $('#menu');
function closeMenu() { menu.hidden = true; }
// (the chart closes or opens the menu itself, so its own clicks are left alone here)
document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !scroll.contains(e.target) && !e.target.closest('#btnIdeas')) closeMenu(); });
function showMenu(html, x, y) {
  menu.innerHTML = html; menu.hidden = false;
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  menu.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
}
function yarnChips(r) {
  return S.p.yarns.map((y, i) => `<button data-yarn="${i}" data-row="${r}"><i style="background:${y.hex}"></i>${esc(y.letter)} · ${esc(y.name)}${S.p.rowYarn[r] === i ? ' ✓' : ''}</button>`).join('');
}
function openYarnMenu(r, x, y) {
  showMenu(`<div class="lbl">Colour of row ${r + 1}</div>${yarnChips(r)}`, x, y);
}
function openRowMenu(r, x, y) {
  if (M.isPoly(S.p)) {
    const p = S.p, noCh = M.noChains(p, r), ch = M.joinKind(p, r) === 'ch';
    showMenu(`<div class="lbl">Round ${r + 1}</div><button data-m="setrow">Show round ${r + 1} in the written pattern</button>
      ${r > 0 ? `<hr><div class="lbl">Corners</div>
      <button data-m="chains">${noCh ? '' : '✓ '}Make ${p.poly.chains} CH in each corner</button>
      <button data-m="nochains">${noCh ? '✓ ' : ''}No corner chains — SC over the corner</button>
      <hr><div class="lbl">Join at the end of the round</div>
      <button data-m="joinst">${ch ? '' : '✓ '}Into the first stitch (skip the chain)</button>
      <button data-m="joinch">${ch ? '✓ ' : ''}Into the first chain (skip last round's SS) — the next round starts one stitch on</button>` : ''}
      <hr><div class="lbl">Colour of round ${r + 1}</div>${yarnChips(r)}`, x, y);
    menu.dataset.row = r; return;
  }
  const pair = r - (r % 2);
  const sel = S.sel && S.sel.r1 > S.sel.r0 ? S.sel : null;
  showMenu(`<div class="lbl">Row ${r + 1}</div>
    <button data-m="above">Insert 2 rows above</button>
    <button data-m="below">Insert 2 rows below</button>
    <button data-m="dup">Duplicate rows ${pair + 1}–${pair + 2}</button>
    ${sel ? `<button data-m="dupsel">Duplicate selected rows ${sel.r0 + 1}–${sel.r1 + 1}</button>` : ''}
    <hr>
    <button data-m="line">${S.p.lines && S.p.lines[r + 1] ? '✓ ' : ''}Thick line above row ${r + 1}</button>
    ${sel ? `<button data-m="plan">Work rows ${sel.r0 + 1}–${sel.r1 + 1} again in bigger sizes</button>` : ''}
    <hr>
    <button data-m="del1">Delete row ${r + 1}</button>
    <button data-m="del2">Delete rows ${pair + 1}–${pair + 2}</button>
    ${sel ? `<button data-m="delsel">Delete selected rows ${sel.r0 + 1}–${sel.r1 + 1}</button>` : ''}
    <hr><div class="lbl">Colour of row ${r + 1}</div>${yarnChips(r)}`, x, y);
  menu.dataset.row = r;
}
menu.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const p = S.p;
  if (b.dataset.yarn) {
    const r = +b.dataset.row;
    act(() => { p.rowYarn[r] = +b.dataset.yarn; }, true);
    closeMenu(); return;
  }
  const r = +menu.dataset.row, pair = r - (r % 2), sel = S.sel;
  if (b.dataset.m === 'setrow') { closeMenu(); setRow(r, true); return; }
  if (b.dataset.m === 'line') { act(() => M.toggleLine(p, r + 1)); closeMenu(); return; }
  if (b.dataset.m === 'plan') { act(() => M.addPlan(p, sel.r0, sel.r1), true); closeMenu(); setTab('pattern'); $('#planBox').scrollIntoView({ block: 'center' }); return; }
  const pm = { chains: q => { delete q.noCh[r]; }, nochains: q => { q.noCh[r] = 1; }, joinst: q => { delete q.join[r]; }, joinch: q => { q.join[r] = 'ch'; } }[b.dataset.m];
  if (pm) { act(() => pm(p.poly), true); closeMenu(); return; }
  act(() => {
    switch (b.dataset.m) {
      case 'above': M.insertRows(p, r + 1, 2); break;
      case 'below': M.insertRows(p, r, 2); break;
      case 'dup': M.insertRows(p, Math.min(pair + 2, p.h), Math.min(2, p.h - pair), pair); break;
      case 'dupsel': M.insertRows(p, sel.r1 + 1, sel.r1 - sel.r0 + 1, sel.r0); break;
      case 'del1': M.deleteRows(p, r, 1); break;
      case 'del2': M.deleteRows(p, pair, 2); break;
      case 'delsel': M.deleteRows(p, sel.r0, sel.r1 - sel.r0 + 1); S.sel = null; break;
    }
  }, true);
  closeMenu();
});

// ---------------- keyboard ----------------
const typing = () => { const a = document.activeElement; return a && (a.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(a.tagName)); };
document.addEventListener('keydown', e => {
  if (e.key === ' ' && !typing() && !document.querySelector('dialog[open]')) { S.space = true; scroll.classList.add('pan'); e.preventDefault(); }
  if (typing() || document.querySelector('dialog[open]')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'c') { if (copySel()) { e.preventDefault(); showTip('Copied'); } return; }
  if (mod && k === 'x') { if (copySel()) { e.preventDefault(); clearSel(); } return; }
  if (mod && k === 'v') { e.preventDefault(); startPaste(); return; }
  if (mod && k === 'a') { e.preventDefault(); setTool('select'); S.sel = { r0: 0, r1: S.p.h - 1, x0: 0, x1: S.p.w - 1 }; updateSelStatus(); draw(); return; }
  if (mod && k === 's') { e.preventDefault(); saveNow(); showTip('Saved in this browser'); return; }
  if (mod) return;
  if (e.key === 'Escape') { S.ghost = null; S.sel = null; closeMenu(); updateSelStatus(); draw(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { if (S.sel) { e.preventDefault(); clearSel(); } return; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    if (S.row == null) return;
    e.preventDefault(); setRow(clamp(S.row + (e.key === 'ArrowUp' ? 1 : -1), 0, S.p.h - 1), true); return;
  }
  const slant = { 1: M.L1, 2: M.L2, 3: M.R1, 4: M.R2, 5: M.T2, 6: M.T3 }[e.key];
  if (slant) { setSym(slant); setTool('slant'); return; }
  switch (k) {
    case 'x': setTool('x'); break;
    case 'e': setTool('erase'); break;
    case 'p': setTool('paint'); break;
    case 'f': setTool('fill'); break;
    case 't': setTool('fp'); break;
    case 's': setTool('select'); break;
    case 'a': setBrush(0); if (!['paint', 'fill'].includes(S.tool)) setTool('paint'); break;
    case 'b': setBrush(1); if (!['paint', 'fill'].includes(S.tool)) setTool('paint'); break;
    case 'l': toggle('link'); break;
    case 'm': toggle('mirror'); break;
    case 'c': toggle('colored'); break;
    case 'h': if (S.ghost) flipGhost(); else flipSel(); break;
    case '+': case '=': zoomTo(S.cell * 1.2); break;
    case '-': case '_': zoomTo(S.cell / 1.2); break;
    case '0': zoomFit(); break;
  }
});
document.addEventListener('keyup', e => { if (e.key === ' ') { S.space = false; scroll.classList.remove('pan'); } });

$('#zoomIn').onclick = () => zoomTo(S.cell * 1.25);
$('#zoomOut').onclick = () => zoomTo(S.cell / 1.25);
$('#zoomFit').onclick = zoomFit;
$('#btnUndo').onclick = undo;
$('#btnRedo').onclick = redo;

// ---------------- working row ----------------
function setRow(r, fromChart) {
  S.row = r;
  draw();
  if (fromChart) {
    if (S.tab !== 'written') setTab('written');
    renderWritten();
  } else scrollToCell(r);
  const li = $(`#wRows li[data-r="${r}"]`) || [...$$('#wRows li')].find(l => +l.dataset.r <= r && +l.dataset.r2 >= r);
  $$('#wRows li.on').forEach(l => l !== li && l.classList.remove('on'));
  if (li) { li.classList.add('on'); li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}

// ---------------- panels ----------------
function setTab(t) {
  S.tab = t; savePrefs();
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $$('.tabbody').forEach(b => (b.hidden = b.dataset.body !== t));
  renderPanels();
}
$$('#tabs button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
function renderPanels() {
  syncBrushes();
  $('#checkCount').textContent = $('#mnavCheck').textContent = S.issues.filter(i => i.level === 'error').length || '';
  if (S.tab === 'preview') renderPreview();
  if (S.tab === 'written') renderWritten();
  if (S.tab === 'size') renderSize();
  if (S.tab === 'check') renderCheck();
}
function updateIssuesPill() {
  const err = S.issues.filter(i => i.level === 'error').length, warn = S.issues.filter(i => i.level === 'warn').length;
  const pill = $('#stIssues');
  pill.hidden = !(err || warn);
  pill.classList.toggle('warn', !err);
  pill.textContent = err ? `${err} problem${err > 1 ? 's' : ''}` : `${warn} to look at`;
  $('#checkCount').textContent = err || '';
}
$('#stIssues').onclick = () => { setTab('check'); showView('panel'); };

// ----- preview
const pv = { side: 'front', reps: 4, tiles: 1, zoom: 1, last: null };
$$('#pvSide button').forEach(b => b.addEventListener('click', () => {
  pv.side = b.dataset.v; $$('#pvSide button').forEach(x => x.classList.toggle('on', x === b)); renderPreview();
}));
// typing: an empty box is allowed while she types; it settles when she leaves it
$('#pvReps').addEventListener('input', e => { const v = parseInt(e.target.value, 10); if (!v) return; pv.reps = clamp(v, 1, 40); renderPreview(); });
$('#pvReps').addEventListener('change', e => { e.target.value = pv.reps; });
$('#pvReps').addEventListener('focus', e => e.target.select());
$('#pvTiles').addEventListener('input', e => { pv.tiles = clamp(+e.target.value || 1, 1, 10); renderPreview(); });
// ----- preview zoom: slider, buttons, pinch, ctrl/⌘ + wheel (trackpad pinch), drag to move
const ZMIN = 1, ZMAX = 8;
let pvRaf = 0, pvWant = null;
function pvZoomTo(z, cx, cy) {
  const box = $('#fabricBox'), cv = $('#fabric'), r = box.getBoundingClientRect();
  if (cx == null) { cx = r.width / 2; cy = r.height / 2; }
  const fx = (box.scrollLeft + cx - cv.offsetLeft) / (cv.offsetWidth || 1);
  const fy = (box.scrollTop + cy - cv.offsetTop) / (cv.offsetHeight || 1);
  z = clamp(Math.round(z * 100) / 100, ZMIN, ZMAX);
  if (z === pv.zoom) return;
  pv.zoom = z; $('#pvZoom').value = z; $('#pvZoomPct').textContent = Math.round(z * 100) + '%';
  renderPreview();
  box.scrollLeft = fx * cv.offsetWidth + cv.offsetLeft - cx;
  box.scrollTop = fy * cv.offsetHeight + cv.offsetTop - cy;
}
// many wheel/pinch events a frame: draw once per frame
function pvZoomSoon(z, cx, cy) { pvWant = [z, cx, cy]; if (!pvRaf) pvRaf = requestAnimationFrame(() => { pvRaf = 0; pvZoomTo(...pvWant); }); }
$('#pvZoom').addEventListener('input', e => pvZoomTo(+e.target.value));
$('#pvZoomIn').onclick = () => pvZoomTo(pv.zoom * 1.4);
$('#pvZoomOut').onclick = () => pvZoomTo(pv.zoom / 1.4);
$('#pvZoomPct').onclick = () => pvZoomTo(1);
{
  const box = $('#fabricBox');
  const at = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  box.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;          // plain wheel scrolls
    e.preventDefault();
    const target = (pvWant && pvRaf ? pvWant[0] : pv.zoom) * Math.exp(-clamp(e.deltaY, -50, 50) * 0.006);
    pvZoomSoon(target, ...at(e));
  }, { passive: false });
  // pointers: two fingers pinch, one mouse/finger drags when zoomed in
  const pts = new Map(); let pinch = null, drag = null;
  box.addEventListener('pointerdown', e => {
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: pv.zoom }; drag = null;
    } else if (pts.size === 1 && e.pointerType === 'mouse' && e.button === 0) {
      drag = { x: e.clientX, y: e.clientY, sl: box.scrollLeft, st: box.scrollTop, moved: false };
    }
  });
  box.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], r = box.getBoundingClientRect();
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      pvZoomSoon(pinch.z * d / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
      pv.dragged = true;
    } else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = pv.dragged = true; box.classList.add('dragging');
      box.scrollLeft = drag.sl - dx; box.scrollTop = drag.st - dy;
    }
  });
  const up = e => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size) { drag = null; box.classList.remove('dragging'); setTimeout(() => { pv.dragged = false; }, 0); }
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  // Safari's own pinch events (it does not always send two pointers)
  let gz = 1;
  box.addEventListener('gesturestart', e => { e.preventDefault(); gz = pv.zoom; });
  box.addEventListener('gesturechange', e => { e.preventDefault(); const r = box.getBoundingClientRect(); pvZoomSoon(gz * e.scale, e.clientX - r.left, e.clientY - r.top); });
}
function renderPreview() {
  if (S.tab !== 'preview') return;
  $('#pvRepsL').hidden = poly();
  $('#pvTilesL').hidden = poly() && S.p.poly.n !== 4;
  if (poly()) { pv.last = drawPolyFabric($('#fabric'), S.p, { tiles: pv.tiles, back: pv.side === 'back', zoom: pv.zoom }); pv.last.poly = true; return; }
  const reps = pv.reps || 4;
  if (document.activeElement !== $('#pvReps')) $('#pvReps').value = reps;
  pv.last = drawFabric($('#fabric'), S.p, { reps, tiles: pv.tiles, back: pv.side === 'back', zoom: pv.zoom });
  pv.last.reps = reps;
}
$('#fabric').addEventListener('click', e => {
  if (!pv.last || pv.dragged) return;
  if (phone.matches) showView('chart');
  const rc = e.target.getBoundingClientRect();
  const s = pv.last.s, p = S.p;
  if (pv.last.poly) {
    const q = polyFabricHit(p, pv.last, e.clientX - rc.left, e.clientY - rc.top, pv.side === 'back');
    if (!q) return;
    S.hover = q; S.row = q.r; draw(); renderWritten(); return;
  }
  const cols = columns(p, pv.last.reps, p.border && p.mode !== 'round');
  let i = Math.floor((e.clientX - rc.left) / s);
  if (pv.side === 'back') i = cols.length - 1 - i;
  const R = Math.floor((rc.bottom - e.clientY) / s);
  const x = cols[i], r = R % p.h;
  if (x == null || r < 0) return;
  S.hover = x >= 0 ? { r, x } : null;
  S.row = r;
  scrollToCell(r, x >= 0 ? x : null);
});
new ResizeObserver(() => S.p && renderPreview()).observe($('#fabricBox'));

// ----- written
function syncWordingForm() {
  const W = S.p.wording;
  $('#wPreset').value = W.style || 'modern';
  $('#wColorEvery').checked = !!W.colorEveryRow;
  $('#wCount').checked = !!W.stitchCount;
  $('#wBegin').value = W.begin; $('#wAsNeeded').value = W.asNeeded; $('#wEnd').value = W.end;
  $('#wRStart').value = W.roundStart; $('#wREnd').value = W.roundEnd;
}
$('#wPreset').addEventListener('change', e => {
  const v = e.target.value;
  act(() => {
    if (WORDING_PRESETS[v]) { const { label, ...rest } = WORDING_PRESETS[v]; Object.assign(S.p.wording, rest); }
    S.p.wording.style = v;
  });
  syncWordingForm(); renderWritten();
  if (v === 'custom') $('#wordingBox').open = true;
});
[['#wColorEvery', 'colorEveryRow', 'checked'], ['#wCount', 'stitchCount', 'checked'], ['#wBegin', 'begin'], ['#wAsNeeded', 'asNeeded'], ['#wEnd', 'end'], ['#wRStart', 'roundStart'], ['#wREnd', 'roundEnd']]
  .forEach(([sel, key, prop = 'value']) => {
    $(sel).addEventListener('change', e => {
      act(() => {
        S.p.wording[key] = e.target[prop];
        if (prop === 'value') { S.p.wording.style = 'custom'; }
      });
      syncWordingForm(); renderWritten();
    });
  });
$('#wCopy').onclick = async () => { await EX.copyRich(S.p); toast('Copied — paste it into Word'); };
$('#wTxt').onclick = () => EX.downloadText(S.p);

function renderWritten(force) {
  if (S.tab !== 'written') return;
  const list = $('#wRows');
  if (!force && list.contains(document.activeElement)) return; // she is typing
  const p = S.p;
  $('#wSummary').innerHTML = summary(p).map(l => `<p>${esc(l)}</p>`).join('');
  const rows = writtenRows(p);
  list.innerHTML = rows.map(w => {
    const y = p.yarns[p.rowYarn[w.r]];
    const on = S.row != null && S.row >= w.r && S.row <= w.r2;
    return `<li data-r="${w.r}" data-r2="${w.r2}" class="${on ? 'on' : ''}">
      <span class="yarn-dot" style="background:${y ? y.hex : '#ccc'}"></span>
      <span class="t">${rowHTML(w.text)}</span>${w.overridden ? '<span class="badge ed">your text</span>' : ''}${w.stale ? '<span class="badge stale" title="The chart changed after you wrote this row">chart changed</span>' : ''}
      ${w.note ? `<div class="note">${esc(w.note)}</div>` : ''}
      ${w.group ? '' : `<div class="acts">
        <button data-a="edit">Edit text</button>
        <button data-a="note">${w.note ? 'Edit note' : 'Add a note'}</button>
        ${w.overridden ? `<button data-a="reset">Use the generated text</button>` : ''}
        ${w.stale ? `<button data-a="show">Show the new text</button>` : ''}
      </div>`}
    </li>`;
  }).join('');
}
$('#wRows').addEventListener('click', e => {
  const li = e.target.closest('li'); if (!li) return;
  const r = +li.dataset.r;
  const a = e.target.closest('button')?.dataset.a;
  if (a === 'edit') return editRow(li, r);
  if (a === 'note') return editNote(li, r);
  if (a === 'reset') { act(() => { delete S.p.overrides[r]; }); renderWritten(true); return; }
  if (a === 'show') { const w = writtenRows(S.p).find(x => x.r === r); toast(w.generated, 9000); return; }
  if (e.target.closest('textarea,[contenteditable=true]')) return;
  $$('#wRows li.on').forEach(l => l.classList.remove('on'));
  li.classList.add('on');
  S.row = r; scrollToCell(r); draw();
});
$('#wRows').addEventListener('dblclick', e => {
  const li = e.target.closest('li'); if (!li || !e.target.closest('.t')) return;
  editRow(li, +li.dataset.r);
});
function editRow(li, r) {
  const w = writtenRows(S.p).find(x => x.r === r); if (!w || w.group) return;
  const t = li.querySelector('.t');
  t.textContent = w.text;
  t.contentEditable = 'true'; t.focus();
  document.getSelection().selectAllChildren(t);
  const done = () => {
    t.removeEventListener('blur', done);
    const txt = t.textContent.trim();
    act(() => {
      if (!txt || txt === w.generated) delete S.p.overrides[r];
      else S.p.overrides[r] = { text: txt, sig: w.generated };
    });
    t.contentEditable = 'false';
    renderWritten(true);
  };
  t.addEventListener('blur', done);
  t.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); t.blur(); } if (ev.key === 'Escape') { t.textContent = w.text; t.blur(); } });
}
function editNote(li, r) {
  if (li.querySelector('textarea')) return;
  const ta = document.createElement('textarea');
  ta.placeholder = 'A note under this row, e.g. “Take care to skip the ST behind your FPDC’s.”';
  ta.value = S.p.notes[r] || '';
  li.querySelector('.acts').before(ta);
  ta.focus();
  const before = snap();
  ta.addEventListener('input', () => { S.p.notes[r] = ta.value; scheduleSave(); });
  ta.addEventListener('blur', () => {
    if (!ta.value.trim()) delete S.p.notes[r];
    if (!sameSnap(before, snap())) checkpoint(before);
    renderWritten(true);
  });
}

// ----- colours
function renderColours() {
  const p = S.p;
  const used = p.yarns.map((_, i) => p.rowYarn.filter(y => y === i).length);
  $('#yarnList').innerHTML = p.yarns.map((y, i) => `<div class="yarn" data-i="${i}">
      <input type="color" value="${y.hex}" data-k="hex" title="Colour">
      <input class="letter" value="${esc(y.letter)}" data-k="letter" maxlength="3" title="Letter in the pattern">
      <input value="${esc(y.name)}" data-k="name" placeholder="Yarn name and colour number">
      <span class="use">${used[i]} rows</span>
      ${p.yarns.length > 2 ? `<button data-del="${i}" title="Remove">×</button>` : '<span></span>'}
    </div>`).join('');
  const opts = p.yarns.map((y, i) => `<option value="${i}">${esc(y.letter)} · ${esc(y.name)}</option>`).join('');
  $('#planYarn').innerHTML = opts;
  $('#planTo').value = Math.min(+$('#planTo').value || p.h, p.h);
  $('#stripeYarns').innerHTML = p.yarns.map((y, i) => `<button data-i="${i}" class="${stripeSet.has(i) ? 'on' : ''}"><i style="background:${y.hex}"></i>${esc(y.letter)}</button>`).join('');
  syncBrushes();
}
const stripeSet = new Set([1]);
let yarnSnap = null;
$('#yarnList').addEventListener('focusin', () => { yarnSnap = snap(); });
$('#yarnList').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  const i = +e.target.closest('.yarn').dataset.i;
  S.p.yarns[i][k] = e.target.value;
  S.look = M.lookGrid(S.p); draw(); syncBrushes();
  clearTimeout(panelTimer); panelTimer = setTimeout(renderPanels, 150);
  scheduleSave();
});
$('#yarnList').addEventListener('change', () => { if (yarnSnap && !sameSnap(yarnSnap, snap())) checkpoint(yarnSnap); yarnSnap = snap(); renderColours(); });
$('#yarnList').addEventListener('click', e => {
  const d = e.target.dataset.del; if (d == null) return;
  const i = +d, p = S.p;
  const n = p.rowYarn.filter(y => y === i).length;
  if (n && !confirm(`${n} rows use ${p.yarns[i].letter}. They will change to ${p.yarns[0].letter}. Remove it?`)) return;
  act(() => {
    p.yarns.splice(i, 1);
    p.rowYarn = p.rowYarn.map(y => y === i ? 0 : y > i ? y - 1 : y);
  }, true);
});
$('#yarnAdd').onclick = () => act(() => {
  const p = S.p, usedL = new Set(p.yarns.map(y => y.letter));
  const letter = [...M.LETTERS].find(l => !usedL.has(l)) || '?';
  p.yarns.push({ letter, name: `Colour ${letter}`, hex: M.nextYarnColour(p) });
}, true);
$('#stripeYarns').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const i = +b.dataset.i;
  stripeSet.has(i) ? stripeSet.delete(i) : stripeSet.add(i);
  b.classList.toggle('on', stripeSet.has(i));
});
$('#planApply').onclick = () => act(() => {
  const p = S.p, a = clamp(+$('#planFrom').value - 1, 0, p.h - 1), b = clamp(+$('#planTo').value - 1, 0, p.h - 1);
  const which = $('#planWhich').value, y = +$('#planYarn').value;
  for (let r = Math.min(a, b); r <= Math.max(a, b); r++) {
    if (which === 'odd' && r % 2) continue;
    if (which === 'even' && !(r % 2)) continue;
    p.rowYarn[r] = y;
  }
}, true);
$('#stripeApply').onclick = () => act(() => {
  const p = S.p, list = [...stripeSet].sort((a, b) => a - b);
  if (!list.length) return;
  const par = $('#stripeWhich').value === 'even' ? 1 : 0, every = Math.max(1, +$('#stripeEvery').value || 1);
  let n = 0;
  for (let r = par; r < p.h; r += 2) { p.rowYarn[r] = list[Math.floor(n / every) % list.length]; n++; }
}, true);
$('#planReset').onclick = () => act(() => { S.p.rowYarn = S.p.rowYarn.map((_, r) => r % 2); }, true);

// ----- pattern
function fillPatternForm() {
  const p = S.p;
  $('#projName').value = p.name; shortName();
  $('#pDesigner').value = p.designer || '';
  $$('#pMode button').forEach(b => b.classList.toggle('on', b.dataset.v === p.mode));
  $('#pMode').hidden = M.isPoly(p); $('#flatForm').hidden = M.isPoly(p); $('#polyForm').hidden = !M.isPoly(p);
  if (M.isPoly(p)) {
    const q = p.poly;
    $('#qSides').value = q.n; $('#qS1').value = q.s1; $('#qRounds').value = p.h;
    $('#qFirst').value = q.first; $('#qChains').value = q.chains; $('#qStart').value = q.startBefore;
    const nc = Object.keys(q.noCh || {}).map(Number).sort((a, b) => a - b);
    $('#qHideFrom').value = nc.length ? nc[0] : '';
  }
  $('#pBorder').checked = !!p.border;
  $('#pBorder').disabled = p.mode === 'round';
  $('#pPre').value = p.repeat.pre; $('#pSize').value = p.repeat.size; $('#pCount').value = p.repeat.count;
  $('#pPost').value = M.post(p); $('#pRows').value = p.h;
  $('#pSizes').value = p.sizes || '';
  $('#pFP').value = p.fpdc;
  renderLayoutPic();
  renderPlans();
  const flat = !M.isPoly(p) && p.mode !== 'round';
  $('#frameBox').hidden = !flat;
  $('#frAdd').textContent = p.frame ? 'Change frame' : 'Add frame';
  $('#frDel').hidden = !p.frame;
  if (p.frame) $('#frStripes').value = p.frame.stripes;
}
function renderPlans() {
  const p = S.p, plans = p.rowPlan || [];
  const word = p.mode === 'round' ? 'Rounds' : 'Rows';
  $('#planList').innerHTML = plans.map((q, i) => `<div class="plan" data-i="${i}">
    <label>${word} <input type="number" data-k="r0" min="1" max="${p.h}" value="${q.r0 + 1}"></label>
    <label>to <input type="number" data-k="r1" min="1" max="${p.h}" value="${q.r1 + 1}"></label>
    <label class="grow">extra times per size <input data-k="extra" value="${q.extra.join(', ')}"></label>
    <button class="x" data-del="${i}" title="Remove">×</button></div>`).join('');
  const lines = lengthPlan(p);
  if (lines.length) $('#planList').insertAdjacentHTML('beforeend', `<div class="plan-out">${lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>`);
}
$('#planList').addEventListener('change', e => {
  const row = e.target.closest('.plan'); if (!row) return;
  const q = S.p.rowPlan[+row.dataset.i], k = e.target.dataset.k;
  act(() => {
    if (k === 'extra') q.extra = e.target.value.split(/[,;/ ]+/).filter(Boolean).map(v => clamp(Math.round(+v || 0), 0, 50));
    else q[k] = clamp(Math.round(+e.target.value || 1), 1, S.p.h) - 1;
    if (q.r1 < q.r0) [q.r0, q.r1] = [q.r1, q.r0];
  }, true);
});
$('#planList').addEventListener('click', e => {
  const d = e.target.closest('[data-del]'); if (!d) return;
  act(() => { S.p.rowPlan.splice(+d.dataset.del, 1); }, true);
});
$('#planAdd').onclick = () => {
  const p = S.p, sel = S.sel && S.sel.r1 > S.sel.r0 ? S.sel : null;
  const r0 = sel ? sel.r0 : Math.min(p.h - 1, Math.max(0, Math.floor(p.h / 2) - (Math.floor(p.h / 2) % 2)));
  const r1 = sel ? sel.r1 : Math.min(p.h - 1, r0 + 1);
  act(() => M.addPlan(p, r0, r1), true);
};
$('#frAdd').onclick = () => {
  const n = +$('#frStripes').value;
  act(() => M.addFrame(S.p, n), true);
  zoomFit();
  toast(`Frame added: ${S.p.frame ? S.p.frame.k : 0} stitches at each end, ${S.p.w} in all`);
};
$('#frDel').onclick = () => { act(() => M.removeFrame(S.p), true); zoomFit(); toast('Frame removed'); };
function renderLayoutPic() {
  const pre = +$('#pPre').value || 0, size = +$('#pSize').value || 1, count = +$('#pCount').value || 1, post = +$('#pPost').value || 0;
  const tot = pre + size * count + post;
  const parts = [];
  if (S.p.border && S.p.mode !== 'round') parts.push(['ex', 1, '↗']);
  if (post) parts.push(['ex', post, post]);
  for (let k = count; k >= 1; k--) parts.push(['rep', size, count > 6 && k > 1 && k < count ? '' : `#${k}`]);
  if (pre) parts.push(['ex', pre, pre]);
  if (S.p.border && S.p.mode !== 'round') parts.push(['ex', 1, '↖']);
  $('#layoutPic').innerHTML = parts.map(([c, n, t]) => `<div class="${c}" style="flex:${n}">${t}</div>`).join('');
  $('#layoutPic').title = `${tot} stitches in the chart, worked right to left`;
}
['#pPre', '#pSize', '#pCount', '#pPost'].forEach(s => $(s).addEventListener('input', renderLayoutPic));
$('#pApply').onclick = () => {
  const v = id => Math.max(0, Math.round(+$(id).value || 0));
  const o = { pre: v('#pPre'), size: Math.max(1, v('#pSize')), count: Math.max(1, v('#pCount')), postN: v('#pPost'), rows: Math.max(2, v('#pRows')) };
  if (o.pre + o.size * o.count + o.postN > 600 || o.rows > 1200) { toast('That is very big — up to 600 stitches and 1200 rows'); return; }
  act(() => M.relayout(S.p, o), true);
  zoomFit();
  toast(`${S.p.w} stitches × ${S.p.h} rows`);
};
$('#qApply').onclick = () => {
  const v = (id, lo, hi) => clamp(Math.round(+$(id).value || lo), lo, hi);
  const o = { n: v('#qSides', 3, 12), s1: v('#qS1', 1, 9), rounds: v('#qRounds', 3, 80) };
  act(() => M.relayoutPoly(S.p, o), true);
  zoomFit();
  toast(`${o.rounds} rounds · ${M.count(S.p, S.p.h - 1) - o.n} stitches in the last round`);
};
$('#qFirst').addEventListener('change', e => act(() => { S.p.poly.first = e.target.value; }));
$('#qChains').addEventListener('change', e => act(() => { S.p.poly.chains = clamp(+e.target.value || 2, 1, 4); }));
$('#qHide').onclick = () => {
  const n = Math.round(+$('#qHideFrom').value || 0);
  if (n && (n < 3 || n >= S.p.h)) { toast(`Choose a round from 3 to ${S.p.h - 1}`); return; }
  act(() => M.hideCorners(S.p, n ? n - 1 : null), true);
  toast(n ? `From round ${n}: corner DCs in every other round, no corner chains in the rounds between` : 'Corners back to 2 CH in every round');
};
$('#qStart').addEventListener('change', e => act(() => { S.p.poly.startBefore = clamp(+e.target.value || 0, 0, 20); }));
$('#projName').addEventListener('change', e => { act(() => { S.p.name = e.target.value.trim() || 'Untitled pattern'; }); shortName(); });
// on a phone the name is cut to six letters; a tap opens the full name to rename
function shortName() {
  const n = [...((S.p && S.p.name) || '')];
  $('#projShort').textContent = n.length > 6 ? n.slice(0, 6).join('').trimEnd() + '...' : n.join('');
}
$('#projShort').addEventListener('click', () => { $('.top').classList.add('naming'); const i = $('#projName'); i.focus(); i.select(); });
$('#projName').addEventListener('blur', () => $('.top').classList.remove('naming'));
$('#projName').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
$('#pDesigner').addEventListener('change', e => act(() => { S.p.designer = e.target.value; }));
$$('#pMode button').forEach(b => b.addEventListener('click', () => act(() => { S.p.mode = b.dataset.v; }, true)));
$('#pBorder').addEventListener('change', e => act(() => { S.p.border = e.target.checked; }, true));
$('#pSizes').addEventListener('change', e => act(() => { S.p.sizes = e.target.value; }));
$('#pFP').addEventListener('change', e => act(() => { S.p.fpdc = e.target.value; }));

// ----- size & yarn
function fillSizeForm() {
  const p = S.p;
  $('#gSt').value = p.gauge.st; $('#gRows').value = p.gauge.rows;
  $('#ySc').value = p.yarnCalc.scCm; $('#yDc').value = p.yarnCalc.dcCm; $('#yTail').value = p.yarnCalc.tailCm;
  $('#yM').value = p.yarnCalc.mPerBall; $('#yG').value = p.yarnCalc.gPerBall;
}
[['#gSt', 'gauge', 'st'], ['#gRows', 'gauge', 'rows'], ['#ySc', 'yarnCalc', 'scCm'], ['#yDc', 'yarnCalc', 'dcCm'], ['#yTail', 'yarnCalc', 'tailCm'], ['#yM', 'yarnCalc', 'mPerBall'], ['#yG', 'yarnCalc', 'gPerBall']]
  .forEach(([sel, grp, k]) => $(sel).addEventListener('input', e => { S.p[grp][k] = +e.target.value || 0; scheduleSave(); renderSize(); }));
function renderSize() {
  if (S.tab !== 'size') return;
  const p = S.p, g = p.gauge, flat = p.mode !== 'round';
  if (M.isPoly(p)) { renderPolySize(); return; }
  const extra = p.w - p.repeat.size * p.repeat.count + (p.border && flat ? 2 : 0);
  const sizes = String(p.sizes || '').split(/[,;/ ]+/).map(Number).filter(n => n > 0);
  const list = sizes.length ? sizes : [p.repeat.count];
  const cm = (n, per) => per ? (n / per * 10) : 0;
  const inch = v => (v / 2.54).toFixed(1);
  const hCm = cm(p.h, g.rows);
  const nS = Math.max(list.length, M.sizeCount(p)), rowsOf = i => M.rowsForSize(p, i);
  $('#sizeOut').innerHTML = `<table class="t"><tr><th>${sizes.length ? 'Size' : ''}</th><th>Repeats</th><th>Stitches</th><th>Width</th><th>Height (chart)</th></tr>
    ${Array.from({ length: nS }, (_, i) => list[i] ?? list[list.length - 1]).map((n, i) => {
      const st = extra + p.repeat.size * n, w = cm(st, g.st), hh = cm(rowsOf(i), g.rows);
      return `<tr><td>${nS > 1 ? i + 1 : 'Chart'}</td><td>${n}</td><td>${st}</td><td>${w.toFixed(1)} cm · ${inch(w)}″</td><td>${hh.toFixed(1)} cm · ${inch(hh)}″${rowsOf(i) !== p.h ? ` · ${rowsOf(i)} rows` : ''}</td></tr>`;
    }).join('')}</table>`;
  const st = M.stats(p), yc = p.yarnCalc;
  const scale = n => (extra + p.repeat.size * n) / (p.w + (p.border && flat ? 2 : 0));
  $('#yarnOut').innerHTML = `<table class="t"><tr><th>Yarn</th><th>Rows</th><th>SC</th><th>DC</th><th>Metres</th><th>Balls / grams</th></tr>
    ${p.yarns.map((y, i) => {
      const s = st[i]; if (!s.rows) return '';
      const m = (s.sc * yc.scCm + s.dc * yc.dcCm + s.rows * 2 * yc.tailCm) / 100;
      const per = Array.from({ length: nS }, (_, i) => [list[i] ?? list[list.length - 1], rowsOf(i) / p.h]).map(([n, long]) => {
        const mm = ((s.sc * yc.scCm + s.dc * yc.dcCm) / 100 * scale(n) + s.rows * 2 * yc.tailCm / 100) * long;
        return `${Math.ceil(mm / yc.mPerBall)} · ${Math.round(mm / yc.mPerBall * yc.gPerBall)} g`;
      }).join('<br>');
      return `<tr><td><i class="sw" style="background:${y.hex}"></i>${esc(y.letter)} ${esc(y.name)}</td><td>${s.rows}</td><td>${s.sc}</td><td>${s.dc}</td><td>${Math.round(m)}</td><td>${per}</td></tr>`;
    }).join('')}</table>
    <p class="hint">Counts are for the chart as drawn${sizes.length ? '; balls and grams are per size' : ''}. Border stitches count as SC.</p>`;
}

function renderPolySize() {
  const p = S.p, g = p.gauge, yc = p.yarnCalc, n = p.poly.n;
  const last = M.sideLen(p, p.h - 1) + p.poly.chains * 0.6;   // a corner adds a little
  const sideCm = last / g.st * 10, apo = p.h / g.rows * 10 + 0.3;
  const across = n === 4 ? sideCm : 2 * apo;
  const inch = v => (v / 2.54).toFixed(1);
  $('#sizeOut').innerHTML = `<table class="t"><tr><th>Rounds</th><th>Stitches, last round</th><th>Side</th><th>${n === 4 ? 'Square' : 'Across (flat to flat)'}</th></tr>
    <tr><td>${p.h}</td><td>${M.count(p, p.h - 1) - n} + ${n} corners</td><td>${sideCm.toFixed(1)} cm · ${inch(sideCm)}″</td><td>${across.toFixed(1)} cm · ${inch(across)}″</td></tr></table>
    <p class="hint">From your gauge: stitches and rounds per 10 cm. Blocking changes it a little.</p>`;
  const st = M.stats(p);
  $('#yarnOut').innerHTML = `<table class="t"><tr><th>Yarn</th><th>Rounds</th><th>SC</th><th>DC</th><th>Metres</th><th>Balls / grams</th></tr>
    ${p.yarns.map((y, i) => {
      const s = st[i]; if (!s.rows) return '';
      const m = (s.sc * yc.scCm + s.dc * yc.dcCm + s.rows * 2 * yc.tailCm) / 100;
      return `<tr><td><i class="sw" style="background:${y.hex}"></i>${esc(y.letter)} ${esc(y.name)}</td><td>${s.rows}</td><td>${s.sc}</td><td>${s.dc}</td><td>${Math.round(m)}</td><td>${Math.ceil(m / yc.mPerBall)} · ${Math.round(m / yc.mPerBall * yc.gPerBall)} g</td></tr>`;
    }).join('')}</table><p class="hint">Corner chains are counted as a little more SC yarn. One motif; multiply for a blanket.</p>`;
}

function issueWhere(is) {
  if (!M.isPoly(S.p)) return `Row ${is.r + 1}${is.x >= 0 ? ` · stitch ${M.stitchNo(S.p, is.x)}` : ''}`;
  if (is.x < 0) return `Round ${is.r + 1}`;
  const q = M.polyPos(S.p, is.r, is.x);
  return `Round ${is.r + 1} · side ${q.side + 1}, stitch ${q.j + 1}`;
}
// ----- check
// Three lists: problems (from the checker), design notes (almost-even
// designs) and her own written rows checked against the chart.
let checkList = [];
function renderCheck() {
  if (S.tab !== 'check') return;
  const p = S.p, probs = S.issues, notes = M.designNotes(p), texts = proofread(p);
  checkList = [...probs, ...notes, ...texts];
  const nFix = probs.filter(M.fixesEverything).length;
  $('#fixAll').disabled = !nFix;
  $('#fixAll').textContent = nFix ? `Fix everything I can (${nFix})` : 'Nothing to fix automatically';
  const kinds = {};
  for (const is of checkList) kinds[is.kind] = (kinds[is.kind] || 0) + 1;
  const item = (is, i) => {
    const btns = [];
    if (is.kind === 'text') btns.push(`<button data-fix="${i}" data-a="usechart">Use the chart's text</button><button data-fix="${i}" data-a="show">Show the row</button>`);
    else if (is.kind === 'textstale') btns.push(`<button data-fix="${i}" data-a="keep">It's right — keep my text</button><button data-fix="${i}" data-a="show">Show the row</button>`);
    else if (is.fixes) is.fixes.forEach((f, k) => btns.push(`<button data-fix="${i}" data-w="${k}">${esc(f.label)}</button>`));
    else { const l = M.fixLabel(p, is); if (l) btns.push(`<button data-fix="${i}">${esc(l)}</button>`); }
    if (btns.length && kinds[is.kind] > 1 && !['text', 'textstale', 'samecolour', 'linkedrep'].includes(is.kind)) btns.push(`<button data-fix="${i}" data-a="all">All ${kinds[is.kind]} like this</button>`);
    return `<li class="${is.level}" data-i="${i}"><span class="lv"></span><span>${esc(is.msg)}<span class="where">${issueWhere(is)}</span>${btns.length ? `<span class="fixes">${btns.join('')}</span>` : ''}</span></li>`;
  };
  const sec = (title, hint, list, off) => list.length ? `<li class="head"><b>${title}</b>${hint ? `<span>${hint}</span>` : ''}</li>` + list.slice(0, 300).map((is, i) => item(is, off + i)).join('') + (list.length > 300 ? `<li class="ok">… and ${list.length - 300} more</li>` : '') : '';
  let h = probs.length ? sec('Problems', 'Things that can\'t be crocheted as drawn, or may need a look.', probs, 0) : '<li class="ok">✓ Everything can be crocheted as drawn.</li>';
  h += sec('Design notes', 'Not mistakes — places where the design is almost even. Often a slip of the mouse.', notes, probs.length);
  h += sec('Your written rows', 'Rows you wrote yourself, counted against the chart.', texts, probs.length + notes.length);
  $('#issueList').innerHTML = h;
}
$('#issueList').addEventListener('click', e => {
  const b = e.target.closest('button[data-fix]');
  const li = e.target.closest('li[data-i]'); if (!li) return;
  const is = checkList[+(b ? b.dataset.fix : li.dataset.i)];
  if (b) { applyFix(is, b.dataset.a, +(b.dataset.w || 0)); return; }
  S.row = is.r; S.hover = is.x >= 0 ? { r: is.r, x: is.x } : null;
  scrollToCell(is.r, is.x >= 0 ? is.x : null);
});
function applyFix(is, a, w) {
  const p = S.p;
  if (a === 'usechart') { act(() => { delete p.overrides[is.r]; }); toast('Back to the chart\'s text'); renderWritten(true); return; }
  if (a === 'keep') { const row = writtenRows(p).find(x => x.r === is.r); act(() => { if (p.overrides[is.r] && row) p.overrides[is.r].sig = row.generated; }); toast('Kept your text'); renderWritten(true); return; }
  if (a === 'show') { setTab('written'); S.row = is.r; draw(); renderWritten(true); return; }
  if (a === 'all') {
    const n = act(() => {
      const list = [...S.issues, ...M.designNotes(p)].filter(x => x.kind === is.kind);
      let k = 0; for (const x of list) k += M.fixIssue(p, x, w);
      return k;
    });
    toast(`${n} fixed`); return;
  }
  const n = act(() => M.fixIssue(p, is, w));
  toast(n ? 'Fixed' : 'That one needs a hand — nothing was changed');
}
$('#fixAll').onclick = () => {
  const n = act(() => M.fixAll(S.p));
  const left = S.issues.filter(i => i.level === 'error').length;
  toast(n ? `Fixed ${n} stitch${n > 1 ? 'es' : ''}${left ? ` — ${left} problem${left > 1 ? 's' : ''} still need${left > 1 ? '' : 's'} you` : ''}` : 'Nothing to fix');
};

// ---------------- saving & library ----------------
let saveTimer = 0, dirty = false;
function scheduleSave() {
  dirty = true; S.p.modified = Date.now();
  $('#saveState').textContent = 'Saving…'; $('#saveState').classList.add('busy');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 700);
}
async function saveNow() {
  clearTimeout(saveTimer);
  const p = S.p;
  dirty = false;
  try {
    await DB.save({ id: p.id, name: p.name, modified: p.modified, w: p.w, h: p.h, thumb: thumbOf(p, S.look || M.lookGrid(p)), data: M.toJSON(p) });
    localStorage.setItem('lykkja.last', p.id);
    $('#saveState').textContent = 'Saved'; $('#saveState').classList.remove('busy');
  } catch (err) {
    if (S.p === p) dirty = true;
    $('#saveState').textContent = 'Not saved!';
    toast('This pattern could not be saved in the browser. Use Export, or File in Patterns, to keep a copy.', 7000);
    console.error(err);
  }
}
// Leaving: save only what changed here, so a second window with an older copy
// of the pattern never writes over newer work. Coming back: take the newer copy.
const leaving = () => { if (dirty) saveNow(); };
async function comeBack() {
  const p = S.p; if (!p || dirty) return;
  const rec = await DB.load(p.id).catch(() => null);
  if (rec && rec.modified > p.modified && S.p === p && !dirty) { openProject(M.fromJSON(rec.data)); toast('Brought up to date from your other window'); }
}
window.addEventListener('beforeunload', leaving);
window.addEventListener('pagehide', leaving);
window.addEventListener('focus', comeBack);
document.addEventListener('visibilitychange', () => { document.hidden ? leaving() : comeBack(); });

function openProject(p) {
  if (dirty && S.p && S.p !== p) saveNow();      // the last strokes of the one before
  S.p = p; S.sel = null; S.ghost = null; S.row = null; S.hover = null;
  H.undo.length = 0; H.redo.length = 0; syncUndo();
  S.look = M.lookGrid(p); S.issues = M.check(p);
  pv.reps = null;
  fillPatternForm(); fillSizeForm(); syncWordingForm(); renderColours(); syncToggles();
  updateSpacer(); zoomFit(); updateIssuesPill(); renderPanels();
  localStorage.setItem('lykkja.last', p.id);
  document.title = `${p.name} — Tinna`;
}

async function renderLibrary() {
  const recs = (await DB.all()).sort((a, b) => b.modified - a.modified);
  $('#libGrid').innerHTML = recs.map(r => `<div class="card ${r.id === S.p.id ? 'cur' : ''}" data-id="${r.id}">
      <div class="th" data-a="open"><img src="${r.thumb}" alt=""></div>
      <div class="meta"><b>${esc(r.name)}</b><span>${r.w} × ${r.h} · ${new Date(r.modified).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
      <div class="acts"><button data-a="open">Open</button><button data-a="dup">Copy</button><button data-a="file">File</button><button data-a="del" class="del">Delete</button></div>
    </div>`).join('') || '<p class="hint">No patterns yet.</p>';
}
$('#btnLibrary').onclick = async () => { await saveNow(); await renderLibrary(); backupNote(); $('#dlgLibrary').showModal(); };
$('#libGrid').addEventListener('click', async e => {
  const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
  const id = e.target.closest('.card').dataset.id;
  const rec = await DB.load(id); if (!rec) return;
  if (a === 'open') { openProject(M.fromJSON(rec.data)); $('#dlgLibrary').close(); }
  if (a === 'dup') {
    const p = M.fromJSON(rec.data); p.id = M.uid(); p.name += ' (copy)'; p.modified = Date.now();
    await DB.save({ ...rec, id: p.id, name: p.name, modified: p.modified, data: M.toJSON(p) });
    renderLibrary();
  }
  if (a === 'file') EX.downloadProject(M.fromJSON(rec.data));
  if (a === 'del') {
    if (!confirm(`Delete “${rec.name}” from this browser? Save it as a file first if you might want it again.`)) return;
    if (id === S.p.id) { dirty = false; clearTimeout(saveTimer); }
    await DB.remove(id);
    if (id === S.p.id) {
      const rest = (await DB.all()).sort((a, b) => b.modified - a.modified);
      openProject(rest.length ? M.fromJSON(rest[0].data) : demoProject());
    }
    renderLibrary();
  }
});
$('#libNew').onclick = () => { $('#dlgLibrary').close(); openNewDialog(); };
$('#libOpen').onclick = () => $('#fileOpen').click();
$('#libBackup').onclick = async () => {
  await saveNow();
  const recs = await DB.all();
  const ideas = await seeds.all().catch(() => []);
  const blob = new Blob([JSON.stringify({ kind: 'tinna-backup', v: 1, patterns: recs.map(r => r.data), seeds: ideas })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tinna-backup-${new Date().toISOString().slice(0, 10)}.lykkja`;
  a.click();
  localStorage.setItem('lykkja.backup', Date.now());
  backupNote();
  toast('Backup saved in your Downloads. Keep a copy somewhere safe, such as email or a USB stick.', 6000);
};
$('#fileOpen').addEventListener('change', async e => {
  let opened = null, n = 0, kept = 0, ideas = 0;
  await saveNow();
  const existing = new Map((await DB.all()).map(r => [r.id, r.modified]));
  for (const f of e.target.files) {
    try {
      const o = JSON.parse(await f.text());
      const many = Array.isArray(o) ? o : o.kind === 'tinna-backup' ? o.patterns : null;
      if (o.kind === 'tinna-backup' || o.kind === 'tinna-seeds') {
        const have = new Set((await seeds.all()).map(s => s.id));
        for (const s of o.seeds || []) if (s?.id && s.thumb && s.photo && !have.has(s.id)) { await seeds.put(s); ideas++; }
        if (!many) continue;
      }
      for (const d of many || [o]) {
        const p = M.fromJSON(d);
        // a backup never writes over work that is newer than it
        if (many && existing.has(p.id) && existing.get(p.id) >= (p.modified || 0)) { kept++; continue; }
        if (!many && existing.has(p.id)) { p.id = M.uid(); }
        await DB.save({ id: p.id, name: p.name, modified: p.modified || Date.now(), w: p.w, h: p.h, thumb: thumbOf(p, M.lookGrid(p)), data: M.toJSON(p) });
        opened = p; n++;
      }
    } catch (err) { toast(`Could not read ${f.name}`); console.error(err); }
  }
  e.target.value = '';
  if (n === 1 && opened && !kept && !ideas) { openProject(opened); $('#dlgLibrary').close(); return; }
  if (!n && !kept && !ideas) return;
  const what = [n && `${n} pattern${n > 1 ? 's' : ''}`, ideas && `${ideas} idea${ideas > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
  toast(`${what ? what + ' brought back' : 'Nothing was missing'}${kept ? `. ${kept} left as ${kept > 1 ? 'they are' : 'it is'}: yours ${kept > 1 ? 'are' : 'is'} the same or newer` : ''}`, 5000);
  renderLibrary(); comeBack();
});
// drop a .lykkja file anywhere
document.addEventListener('dragover', e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) e.preventDefault(); });
document.addEventListener('drop', async e => {
  if ($('#dlgStudio').open) return;
  const f = e.dataTransfer.files[0]; if (!f) return;
  e.preventDefault();
  if (/\.(lykkja|json)$/i.test(f.name)) {
    const dt = new DataTransfer(); dt.items.add(f);
    $('#fileOpen').files = dt.files; $('#fileOpen').dispatchEvent(new Event('change'));
  } else if (f.type.startsWith('image/')) { openPicture(f); }
});

// ---------------- new pattern ----------------
let newMode = 'flat';
function openNewDialog() { $('#dlgNew').showModal(); $('#nName').select(); }
$('#btnNew').onclick = openNewDialog;
$$('#nMode button').forEach(b => b.addEventListener('click', () => {
  newMode = b.dataset.v; $$('#nMode button').forEach(x => x.classList.toggle('on', x === b));
  const pl = newMode === 'square' || newMode === 'star';
  $('#nPolyBox').hidden = !pl; $('#nFlatBox').hidden = pl;
  if (pl) { $('#nSides').value = newMode === 'square' ? 4 : 6; $('#nS1').value = newMode === 'square' ? 3 : 1; }
  if (/^New (pattern|square|star)$/.test($('#nName').value)) $('#nName').value = newMode === 'square' ? 'New square' : newMode === 'star' ? 'New star' : 'New pattern';
}));
// start: a plain background (paint the pattern on), or stripes
let newStart = 'plain';
$$('#nStart button').forEach(b => b.addEventListener('click', () => {
  newStart = b.dataset.v;
  $$('#nStart button').forEach(x => x.classList.toggle('on', x === b));
  $('#nStartHint').textContent = newStart === 'plain' ? 'One background colour: paint the pattern colour on with the Look tool, and the DCs are placed for you. Change both colours under Colours.' : 'The rows take turns, A and B, as stripes; you draw the DCs yourself with X.';
}));
function afterNew() {
  if (newStart !== 'plain') { setTool('x'); return; }
  S.colored = true; setTool('paint'); setBrush(1);
  showTip('Paint your pattern colour on the background. The DCs are placed for you.');
}
$('#newForm').addEventListener('submit', async e => {
  if (e.submitter?.value !== 'ok') return;
  const n = id => Math.max(0, Math.round(+$(id).value || 0));
  await saveNow();
  if (newMode === 'square' || newMode === 'star') {
    const v = (id, lo, hi) => clamp(Math.round(+$(id).value || lo), lo, hi);
    const q = M.newPoly({ name: $('#nName').value.trim() || 'New square', n: v('#nSides', 3, 12), s1: v('#nS1', 1, 9), rounds: v('#nRounds', 3, 80), first: $('#nFirst').value, startBefore: newMode === 'square' ? 4 : 3, plain: newStart === 'plain' });
    openProject(q); afterNew(); saveNow(); return;
  }
  const p = M.newProject({ name: $('#nName').value.trim() || 'New pattern', pre: n('#nPre'), size: Math.max(1, n('#nSize')), count: Math.max(1, n('#nCount')), post: n('#nPost'), rows: Math.max(2, n('#nRows')), mode: newMode, plain: newStart === 'plain' });
  if (newMode === 'round') p.border = false;
  openProject(p); afterNew(); saveNow();
});

// ---------------- export ----------------
$('#btnExport').onclick = () => {
  const p = S.p;
  $('#xTitle').value = p.print.title || p.name;
  $('#xCols').value = p.print.cols; $('#xRows').value = p.print.rows;
  updatePagesHint();
  $('#dlgExport').showModal();
};
function readExport() {
  const p = S.p;
  p.print.title = $('#xTitle').value; p.print.cols = clamp(+$('#xCols').value || 60, 10, 200); p.print.rows = clamp(+$('#xRows').value || 60, 10, 200);
  scheduleSave();
  return { title: p.print.title, cols: p.print.cols, rows: p.print.rows, colored: $('#xColored').checked };
}
function updatePagesHint() {
  const o = readExport();
  if (poly()) { $('#xPages').textContent = 'The shape is printed whole, on its own page.'; return; }
  const n = EX.chartPages(S.p, o.cols, o.rows).length;
  $('#xPages').textContent = `The chart fills ${n} page${n > 1 ? 's' : ''} (Chart 1A, 1B … from the right, rows from the bottom).`;
}
['#xCols', '#xRows'].forEach(s => $(s).addEventListener('input', updatePagesHint));
function fabricURL() {
  const cv = document.createElement('canvas');
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:1400px;height:1400px';
  box.appendChild(cv); document.body.appendChild(box);
  if (poly()) drawPolyFabric(cv, S.p, { tiles: 1 });
  else drawFabric(cv, S.p, { reps: pv.reps || S.p.repeat.count, tiles: pv.tiles });
  const url = cv.toDataURL('image/png');
  box.remove();
  return url;
}
$('#xPrint').onclick = () => {
  const o = readExport();
  EX.printPattern(S.p, { ...o, key: $('#xKey').checked, charts: $('#xCharts').checked, written: $('#xWritten').checked, preview: $('#xPreview').checked, previewURL: $('#xPreview').checked ? fabricURL() : null });
};
$('#xPagesPNG').onclick = async () => { await EX.downloadPagesPNG(S.p, { ...readExport(), cell: 22 }); };
$('#xWholePNG').onclick = () => EX.downloadPNG(S.p, { colored: readExport().colored, cell: 22, title: readExport().title.toUpperCase() });
$('#xSVG').onclick = () => EX.downloadSVG(S.p, { colored: readExport().colored, cell: 20, title: readExport().title.toUpperCase() });
$('#xFabricPNG').onclick = () => {
  const a = document.createElement('a'); a.href = fabricURL(); a.download = `${EX.safeName(S.p.name)}_fabric.png`; a.click();
};
$('#xCopy').onclick = async () => { await EX.copyRich(S.p); toast('Copied — paste it into Word'); };
// Share the recipe: a little sheet that makes the pictures first, shows
// what will go, and sends it with one tap
const SH = { R: null, urls: [], pick: { chart: true, fabric: true, rows: true } };
const SIGN = 'lykkja.share.sign';
const shSign = () => { const v = localStorage.getItem(SIGN); return v == null ? 'Pattern by Tinna Thorudottir Thorvaldar · tinna.art' : v; };
function shFree() { SH.urls.forEach(u => URL.revokeObjectURL(u)); SH.urls = []; }
function shPaint() {
  const R = SH.R, n = ['chart', 'fabric', 'rows'].filter(k => SH.pick[k] && (k !== 'fabric' || R?.fabric)).length;
  $$('#dlgShare .sh-part').forEach(b => b.classList.toggle('on', !!SH.pick[b.dataset.k]));
  $('#shFabricB').hidden = !!R && !R.fabric;
  $('#shShare').disabled = !R || !n;
  $('#shShare').textContent = !R ? 'Getting it ready…' : 'Share…';
  $('#shCopy').disabled = !R; $('#shSave').disabled = !R || !(SH.pick.chart || (SH.pick.fabric && R.fabric));
}
async function shareRecipe() {
  const gen = SH.gen = (SH.gen || 0) + 1;
  shFree(); SH.R = null;
  SH.pick = { chart: true, fabric: !poly(), rows: true };
  $('#shChart').removeAttribute('src'); $('#shFabric').removeAttribute('src'); $('#shRows').textContent = '';
  $('#shSign').value = shSign();
  const share = EX.canShareFiles() || !!navigator.share;
  $('#shShare').hidden = !share;
  $('#shCopy').classList.toggle('primary', !share);
  $('#shNote').textContent = share ? 'Opens the share menu: Messages, Mail, AirDrop…'
    : 'This browser can’t share straight to an app: copy the rows into a message or email, and save the pictures to attach.';
  shPaint();
  if ($('#dlgExport').open) $('#dlgExport').close();
  $('#dlgShare').showModal();
  const p = S.p;
  let R = null;
  try { R = await EX.prepareRecipe(p, { title: p.name, fabricURL: poly() ? null : fabricURL() }); }
  catch (err) { console.error(err); if (gen === SH.gen) $('#dlgShare').close(); toast('The recipe could not be made ready. Try again, or use Copy for Word', 4000); return; }
  if (gen !== SH.gen || S.p !== p || !$('#dlgShare').open) return;
  SH.R = R;
  const url = f => { const u = URL.createObjectURL(f); SH.urls.push(u); return u; };
  $('#shChart').src = url(R.chart);
  if (R.fabric) $('#shFabric').src = url(R.fabric);
  $('#shRows').textContent = R.rows.slice(0, 4).join('\n') + (R.rows.length > 4 ? `\n… ${R.rows.length} rows in all` : '');
  shPaint();
}
$$('#dlgShare .sh-part').forEach(b => b.onclick = () => { SH.pick[b.dataset.k] = !SH.pick[b.dataset.k]; shPaint(); });
$('#shSign').onchange = () => localStorage.setItem(SIGN, $('#shSign').value.trim());
$('#shShare').onclick = async () => {
  const R = SH.R; if (!R) return;
  localStorage.setItem(SIGN, $('#shSign').value.trim());
  const data = EX.recipeData(R, SH.pick, $('#shSign').value);
  if (!data) { toast('This browser can’t share that: use Copy and Save instead', 3200); return; }
  try {
    await navigator.share(data);   // straight from the tap: nothing to wait for
    $('#dlgShare').close(); toast('Shared');
  } catch (e) {
    if (e.name !== 'AbortError') toast('Sharing didn’t work here: use Copy and Save instead', 3200);
  }
};
$('#shCopy').onclick = async () => {
  const R = SH.R; if (!R) return;
  try { await navigator.clipboard.writeText(EX.recipeText(R, { sign: $('#shSign').value })); toast('Copied: paste it into a message or email'); }
  catch { toast('Copying isn’t allowed here', 2600); }
};
$('#shSave').onclick = () => {
  const R = SH.R; if (!R) return;
  const fs = [SH.pick.chart && R.chart, SH.pick.fabric && R.fabric].filter(Boolean);
  fs.forEach((f, i) => setTimeout(() => EX.saveFile(f), i * 400));
  toast(fs.length > 1 ? 'The two pictures are saved' : 'The picture is saved');
};
$('#xShare').onclick = shareRecipe;
$('#wShare').onclick = shareRecipe;
$('#xTxt').onclick = () => EX.downloadText(S.p);
$('#xProject').onclick = () => EX.downloadProject(S.p);

// ---------------- picture studio ----------------
const studio = initStudio({
  getP: () => S.p,
  toast,
  commit(fn, bad) {
    act(() => fn(S.p), true);
    zoomFit();
    toast(bad ? `Chart made. ${bad} stitch${bad > 1 ? 'es were' : ' was'} simplified so every DC can be worked.` : 'Chart made — every DC can be worked.', 3600);
  },
});
$('#btnPicture').onclick = () => studio.open();
$('#btnStudioLogo').onclick = () => lens.open('live');

// ---------------- pattern from a photo ----------------
async function makeFromIdea(p, tune, idea) {
  await saveNow();
  p.name = idea.title || `${idea.name} from a photo`;
  openProject(p);
  setTool('paint'); setBrush(1);
  await saveNow();
  if (tune) studio.open();
  else toast(p.simplified ? `${p.w} st × ${p.h} rows. ${p.simplified} stitch${p.simplified > 1 ? 'es were' : ' was'} simplified so every DC can be worked.` : `${p.w} st × ${p.h} rows — every DC can be worked.`, 3600);
}
const photo = initPhoto({ getP: () => S.p, toast, make: makeFromIdea });
const lensToast = (t, ms = 2000, act) => {
  // inside the Lens its own line; with the Lens closed (an idea arriving from
  // the phone) the studio's
  const el = $('#dlgLens').open ? $('#lnToast') : $('#toast');
  if (el.id === 'toast') { clearTimeout(toastTimer); }
  el.textContent = t; el.hidden = false; if (el.id === 'toast') toFront(el);
  if (act) { const b = document.createElement('button'); b.textContent = act.label; b.onclick = () => { el.hidden = true; act.run(); }; el.append(b); }
  clearTimeout(lensToast.t); lensToast.t = setTimeout(() => (el.hidden = true), ms);
  if (el.id === 'toast') toastTimer = lensToast.t;
};
const lens = initLens({ getP: () => S.p, toast: lensToast, make: makeFromIdea });
$('#btnBook').onclick = () => lens.open('book');
$('#btnPhoto').onclick = () => photo.open();
$('#nPhoto').onclick = () => { $('#dlgNew').close(); photo.open(); };
function openPicture(file) { studio.open(file); }

// ---------------- misc ----------------
$('#btnHelp').onclick = () => $('#dlgHelp').showModal();
$('#btnLib').onclick = () => $('#btnLibrary').click();

// the picture tools, gathered in one menu that says what each one does
$('#btnIdeas').addEventListener('click', e => {
  if (!menu.hidden && menu.querySelector('[data-idea]')) { closeMenu(); return; }
  const r = e.currentTarget.getBoundingClientRect();
  const ideas = [
    ['lens', 'The Lens', 'Point the camera at anything and see it as crochet, live'],
    ['photo', 'From a photo', 'Eight crochetable ideas from one photo'],
    ['book', 'Sketchbook', 'The ideas you kept with the Lens'],
    ['picture', 'Picture studio', 'Paint and clean up a design before the chart is made'],
  ];
  showMenu(ideas.map(([k, t, d]) => `<button class="rich" data-idea="${k}"><b>${t}</b><small>${d}</small></button>`).join(''), r.left, r.bottom + 6);
  menu.querySelectorAll('[data-idea]').forEach(b => b.addEventListener('click', () => {
    closeMenu();
    ({ lens: () => lens.open('live'), photo: () => photo.open(), book: () => lens.open('book'), picture: () => studio.open() })[b.dataset.idea]();
  }));
});

// ---------------- welcome ----------------
const welcome = $('#dlgWelcome');
function showWelcome() { welcome.showModal(); }
$('#helpWelcome').onclick = () => { $('#dlgHelp').close(); showWelcome(); };
$$('#dlgWelcome [data-w]').forEach(b => b.addEventListener('click', async () => {
  welcome.close();
  const w = b.dataset.w;
  if (w === 'new') openNewDialog();
  else if (w === 'photo') photo.open();
  else if (w === 'lens') lens.open('live');
  else if (w === 'lib') $('#btnLibrary').click();
  else if (w === 'sample') { // the sample she already has, or a fresh one
    const rec = (await DB.all()).find(r => r.name === 'Sampler — diamonds');
    if (rec && rec.id !== S.p.id) openProject(M.fromJSON(rec.data));
    else if (!rec) { openProject(demoProject()); saveNow(); }
    zoomFit();
  }
}));
welcome.addEventListener('close', () => localStorage.setItem('lykkja.welcomed', '1'));

// ---------------- backups ----------------
// Patterns live only in this browser. Now and then, a gentle reminder to keep a copy elsewhere.
const DAY = 864e5;
const lastBackup = () => +localStorage.getItem('lykkja.backup') || 0;
if (!localStorage.getItem('lykkja.since')) localStorage.setItem('lykkja.since', Date.now());
async function backupNote() {
  const b = lastBackup();
  $('#libNote').textContent = `Patterns are kept in this browser on this computer. ${b ? `Last backup: ${new Date(b).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.` : 'Not backed up yet.'}`;
  const recs = await DB.all();
  const from = Math.max(b, +localStorage.getItem('lykkja.since'), +localStorage.getItem('lykkja.later') || 0);
  const work = recs.filter(r => r.modified > b && r.name !== 'Sampler — diamonds');
  const due = Date.now() - from > 14 * DAY && work.length > 0;
  $('#nudge').hidden = !due;
  if (due) $('#nudgeText').textContent = b
    ? `Your last backup was ${Math.round((Date.now() - b) / DAY)} days ago, and ${work.length === 1 ? 'a pattern has' : `${work.length} patterns have`} changed since. A backup file keeps them safe if this computer is lost.`
    : 'Your patterns are only in this browser. A backup file keeps them safe if this computer is lost.';
}
$('#nudgeGo').onclick = () => $('#libBackup').click();
$('#nudgeLater').onclick = () => { localStorage.setItem('lykkja.later', Date.now() - 7 * DAY); $('#nudge').hidden = true; };
$$('[data-close]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); b.closest('dialog').close(); }));
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

let toastTimer = 0;
// above any open window (a dialog covers everything that is not in the top layer)
function toFront(el) { try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } catch { /* an older browser: under the window, as before */ } }
function toast(t, ms = 2600) {
  const el = $('#toast'); el.textContent = t; el.hidden = false; toFront(el);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.hidden = true), ms);
}

// panel splitter
(() => {
  const sp = $('#splitter');
  if (prefs.panelW) document.documentElement.style.setProperty('--panel-w', prefs.panelW + 'px');
  sp.addEventListener('pointerdown', e => {
    sp.setPointerCapture(e.pointerId); sp.classList.add('drag');
    const move = ev => {
      const w = clamp(innerWidth - ev.clientX, 300, innerWidth * 0.6);
      document.documentElement.style.setProperty('--panel-w', w + 'px'); prefs.panelW = Math.round(w);
    };
    const up = () => { sp.removeEventListener('pointermove', move); sp.classList.remove('drag'); savePrefs(); renderPreview(); };
    sp.addEventListener('pointermove', move);
    sp.addEventListener('pointerup', up, { once: true });
  });
})();

// ---------------- the first pattern ----------------
function demoProject() {
  // An original sampler: nested diamonds on a 16-stitch repeat.
  const p = M.newProject({ name: 'Sampler — diamonds', pre: 1, size: 16, count: 4, post: 0, rows: 34 });
  p.yarns[0] = { letter: 'A', name: 'Main colour', hex: '#f4efe6' };
  p.yarns[1] = { letter: 'B', name: 'Contrast colour', hex: '#1aa6b7' };
  const target = new Uint8Array(p.w * p.h);
  for (let r = 0; r < p.h; r++) for (let x = 0; x < p.w; x++) {
    const reg = M.region(p, x);
    let role = 0;
    if (reg.zone === 'rep' && r >= 2 && r < p.h - 2) {
      const d = Math.abs(reg.o - 7.5) + Math.abs(((r - 2) % 16) - 7.5);
      role = (d < 3 || (d >= 6 && d < 8) || d >= 13) ? 1 : 0;
    }
    target[r * p.w + x] = (r % 2 === role) ? p.rowYarn[r] : (r + 1 < p.h ? p.rowYarn[r + 1] : p.rowYarn[r]);
  }
  M.solveLook(p, target);
  return p;
}

async function boot() {
  setSym(M.L1); setBrush(1);
  DB.persist();
  let p = null;
  try {
    const last = localStorage.getItem('lykkja.last');
    const rec = last && await DB.load(last);
    if (rec) p = M.fromJSON(rec.data);
    else {
      const recs = await DB.all();
      if (recs.length) p = M.fromJSON(recs.sort((a, b) => b.modified - a.modified)[0].data);
    }
  } catch (err) { console.error(err); }
  if (!p) p = demoProject();
  openProject(p);
  setTab(S.tab);
  setTool(matchMedia('(max-width: 760px)').matches ? 'paint' : 'x'); // on a phone, start with the easy painting tool
  $('#tip').hidden = true;
  saveNow();
  if (!localStorage.getItem('lykkja.welcomed')) showWelcome(); else coach();
  backupNote();
}
boot();

// ---------------- install & offline ----------------
// The offline copy (sw.js) is only used on the real site — on this machine's
// test server it would hide fresh edits. Add ?offline to test it locally.
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
if ('serviceWorker' in navigator && (!local || /[?&]offline/.test(location.search))) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('offline copy not set up', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had) toast('Tinna has been updated — the new version opens next time you start it.', 5000);
  });
}
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installPrompt = e;
  $('#btnInstall').hidden = false;
});
$('#btnInstall').onclick = async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  const { outcome } = await installPrompt.userChoice;
  installPrompt = null;
  $('#btnInstall').hidden = true;
  if (outcome === 'accepted') toast('Tinna is installed — open it from its icon on the desktop or in the Start menu.', 6000);
};
window.addEventListener('appinstalled', () => { $('#btnInstall').hidden = true; });

// for checking in the console
window.lykkja = { S, M, writtenRows, act, openProject, zoomFit };
void fmtSizes;

// ---------------- phone: one view at a time ----------------
const phone = matchMedia('(max-width: 760px)');
function showView(v) {
  document.body.dataset.view = v;
  $$('#mnav button').forEach(b => b.classList.toggle('on', b.dataset.v === (v === 'chart' ? 'chart' : S.tab)));
  if (v === 'panel') renderPanels();
}
$$('#mnav button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.v === 'chart') return showView('chart');
  if (S.tab !== b.dataset.v) setTab(b.dataset.v);
  showView('panel');
}));
showView('chart');
// the first time on a phone: how touch works on the chart
function coach() {
  if (!phone.matches || localStorage.getItem('lykkja.coached') || welcome.open) return;
  $('#coach').hidden = false;
}
$('#coachOk').onclick = () => { $('#coach').hidden = true; localStorage.setItem('lykkja.coached', '1'); };
welcome.addEventListener('close', () => setTimeout(coach, 300));
// the buttons that do not fit the header go in the ⋯ menu
$('#btnMore').addEventListener('click', e => {
  const phone = matchMedia('(max-width: 760px)').matches;
  const B = id => ({ label: $(id).textContent.trim(), run: () => $(id).click() });
  // on a phone, catching ideas comes first; the desk work after
  const items = phone
    ? [{ label: 'The Lens', run: () => lens.open('live') }, B('#btnBook'), B('#btnPhoto'), 'hr', B('#btnLib'), B('#btnNew'), B('#btnExport'), 'hr', B('#btnWebsite'), B('#btnHelp')]
    : [...$$('.top-actions .ghost')].filter(b => b.id !== 'btnIdeas').map(b => ({ label: b.textContent.trim(), run: () => b.click() }));
  if (!$('#btnInstall').hidden) items.push(B('#btnInstall'));
  const r = e.currentTarget.getBoundingClientRect();
  showMenu(items.map((b, i) => b === 'hr' ? '<hr>' : `<button data-more="${i}">${esc(b.label)}</button>`).join(''), r.right - 210, r.bottom + 6);
  menu.querySelectorAll('[data-more]').forEach(x => x.addEventListener('click', () => { closeMenu(); items[+x.dataset.more].run(); }));
});
// the picture studio on a phone: the design or its settings, one at a time
$$('#stMnav button').forEach(b => b.addEventListener('click', () => {
  $('#dlgStudio').dataset.view = b.dataset.v;
  $$('#stMnav button').forEach(x => x.classList.toggle('on', x === b));
  dispatchEvent(new Event('resize'));
}));
$('#dlgStudio').dataset.view = 'draw';
