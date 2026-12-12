// Lykkja — the pattern model.
// A chart is a grid of stitches. Row 0 is row 1 (bottom). Column x is the
// visual column (0 = left). Work goes right to left, so stitch 1 is x = w-1.

export const SC = 0, X = 1, L1 = 2, L2 = 3, R1 = 4, R2 = 5, T2 = 6, T3 = 7;

export const SYMBOLS = [
  { v: X,  key: 'x', glyph: 'X',  name: 'DC (or FPDC)', short: 'DC' },
  { v: L1, key: '1', glyph: '/',  name: 'DC slanted 1 ST to the left', short: '/' },
  { v: L2, key: '2', glyph: '//', name: 'DC slanted 2 ST to the left', short: '//' },
  { v: R1, key: '3', glyph: '\\', name: 'DC slanted 1 ST to the right', short: '\\' },
  { v: R2, key: '4', glyph: '\\\\', name: 'DC slanted 2 ST to the right', short: '\\\\' },
  { v: T2, key: '5', glyph: 'Ʌ',  name: 'DC 2tog (1 ST right + 1 ST left)', short: 'Ʌ' },
  { v: T3, key: '6', glyph: 'Ѧ',  name: 'DC 3tog (right, straight, left)', short: 'Ѧ' },
];

// Where the legs of a stitch land, as visual x offsets, two rows down.
// Listed in working order (right first).
export function legs(v) {
  switch (v) {
    case X: return [0];
    case L1: return [-1];
    case L2: return [-2];
    case R1: return [1];
    case R2: return [2];
    case T2: return [1, -1];
    case T3: return [1, 0, -1];
    default: return [];
  }
}

export function mirrorSymbol(v) {
  switch (v) {
    case L1: return R1;
    case R1: return L1;
    case L2: return R2;
    case R2: return L2;
    default: return v;
  }
}

const PALETTE = ['#f4efe6', '#1aa6b7', '#2b2a33', '#e2725b', '#e9b949', '#7a9e7e', '#8e6c8a', '#4a6fa5', '#c8553d', '#9bc1bc'];
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const DEFAULT_WORDING = {
  style: 'modern',
  colorEveryRow: true,
  begin: 'work border stitch at the beginning of row',
  end: '. Work border stitch at the end of row.',
  asNeeded: 'repeats as needed',
  roundStart: 'chain 1',
  roundEnd: '. Join as before.',
  stitchCount: false,
};

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function newProject({ name = 'Untitled pattern', pre = 1, size = 20, count = 3, post = 0, rows = 30, mode = 'flat' } = {}) {
  const w = pre + size * count + post;
  const p = {
    v: 1,
    id: uid(),
    name,
    designer: 'Tinna Thorudottir Thorvaldar',
    created: Date.now(),
    modified: Date.now(),
    w, h: rows,
    cells: new Uint8Array(w * rows),
    yarns: [
      { letter: 'A', name: 'Main colour', hex: PALETTE[0] },
      { letter: 'B', name: 'Contrast colour', hex: PALETTE[1] },
    ],
    rowYarn: Array.from({ length: rows }, (_, r) => r % 2),
    repeat: { pre, size, count },
    border: true,
    mode,
    sizes: '',
    fpdc: 'auto',
    fpOv: {},
    notes: {},
    overrides: {},
    wording: { ...DEFAULT_WORDING },
    gauge: { st: 20, rows: 20 },
    yarnCalc: { scCm: 5, dcCm: 9, tailCm: 10, mPerBall: 100, gPerBall: 50 },
    print: { cols: 60, rows: 60, title: '' },
    link: true,
    mirror: false,
  };
  return p;
}

export function nextYarnColour(p) {
  return PALETTE[p.yarns.length % PALETTE.length];
}

// ---------- cell access ----------
export const idx = (p, r, x) => r * p.w + x;
export const get = (p, r, x) => (r < 0 || r >= p.h || x < 0 || x >= p.w) ? SC : p.cells[r * p.w + x];

// stitch number in working order (1-based) for a visual column
export const stitchNo = (p, x) => p.w - x;
export const xOfStitch = (p, s) => p.w - s; // s 1-based

export function post(p) { return p.w - p.repeat.pre - p.repeat.size * p.repeat.count; }

// Which region a column is in: {zone:'pre'|'rep'|'post', k, o}
export function region(p, x) {
  const s = p.w - 1 - x; // 0-based working order
  const { pre, size, count } = p.repeat;
  if (s < pre) return { zone: 'pre', o: s };
  if (s < pre + size * count) {
    const k = Math.floor((s - pre) / size);
    return { zone: 'rep', k, o: (s - pre) % size };
  }
  return { zone: 'post', o: s - pre - size * count };
}

// All visual columns linked to column x (same place in every repeat).
export function linkedColumns(p, x) {
  const reg = region(p, x);
  if (!p.link || reg.zone !== 'rep') return [x];
  const out = [];
  for (let k = 0; k < p.repeat.count; k++) {
    const s = p.repeat.pre + k * p.repeat.size + reg.o;
    out.push(p.w - 1 - s);
  }
  return out;
}

// Mirror column: across the middle of the repeat (if in one) or the chart.
export function mirrorColumn(p, x) {
  const reg = region(p, x);
  if (reg.zone === 'rep') {
    const s = p.repeat.pre + reg.k * p.repeat.size + (p.repeat.size - 1 - reg.o);
    return p.w - 1 - s;
  }
  return p.w - 1 - x;
}

// Set a cell, following repeat links and mirror. Returns nothing.
export function setCell(p, r, x, v) {
  if (r < 0 || r >= p.h || x < 0 || x >= p.w) return;
  const targets = [[x, v]];
  if (p.mirror) {
    const mx = mirrorColumn(p, x);
    if (mx !== x) targets.push([mx, mirrorSymbol(v)]);
  }
  for (const [tx, tv] of targets) {
    for (const lx of linkedColumns(p, tx)) p.cells[r * p.w + lx] = tv;
  }
}

// ---------- appearance ----------
// The yarn you see at (r, x): the row's own yarn, unless a DC from the row
// above passes down over it.
export function lookYarn(p, r, x) {
  if (r + 1 < p.h && p.cells[(r + 1) * p.w + x] !== SC) return p.rowYarn[r + 1];
  return p.rowYarn[r];
}

export function lookGrid(p) {
  const g = new Uint8Array(p.w * p.h);
  for (let r = 0; r < p.h; r++) for (let x = 0; x < p.w; x++) g[r * p.w + x] = lookYarn(p, r, x);
  return g;
}

// Paint the look: make (r,x) show yarn y if the mosaic rules allow it.
// Returns false if impossible (the yarn is neither this row's nor the next).
export function paintLook(p, r, x, y) {
  const own = p.rowYarn[r];
  const above = r + 1 < p.h ? p.rowYarn[r + 1] : -1;
  const cur = get(p, r + 1, x);
  if (y === own) {
    if (r + 1 < p.h && cur !== SC) setCell(p, r + 1, x, SC);
    return true;
  }
  if (y === above) {
    if (cur === SC) setCell(p, r + 1, x, X);
    return true;
  }
  return false;
}

// Is each leg of the stitch at (r,x) worked as a front post DC?
// A DC that lands on a DC is a FPDC when it is slanted, or (rule 'auto')
// when the DC below stands alone — a line, not a wall of DCs. Tinna can
// force any stitch either way (p.fpOv).
export function fpOverride(p, r, x) {
  const row = p.fpOv && p.fpOv[r];
  return row && x in row ? row[x] : undefined;
}

export function isFP(p, r, x, o) {
  if (r < 2) return false;
  const tx = x + o;
  if (get(p, r - 2, tx) === SC) return false;
  const ov = fpOverride(p, r, x);
  if (ov !== undefined) return !!ov;
  if (p.fpdc === 'never') return false;
  if (o !== 0 || p.fpdc === 'always') return true;
  return get(p, r - 2, tx - 1) === SC && get(p, r - 2, tx + 1) === SC;
}

export function legInfo(p, r, x) {
  return legs(get(p, r, x)).map(o => ({ o, tx: x + o, fp: isFP(p, r, x, o) }));
}

// Cycle the FPDC choice of a stitch: automatic → FPDC → DC → automatic.
export function cycleFP(p, r, x) {
  if (get(p, r, x) === SC) return;
  if (!p.fpOv) p.fpOv = {};
  const cur = fpOverride(p, r, x);
  const next = cur === undefined ? 1 : cur === 1 ? 0 : undefined;
  for (const lx of linkedColumns(p, x)) {
    const row = p.fpOv[r] || (p.fpOv[r] = {});
    if (next === undefined) delete row[lx]; else row[lx] = next;
    if (!Object.keys(row).length) delete p.fpOv[r];
  }
}

// ---------- checks ----------
export function check(p) {
  const out = [];
  const add = (r, x, level, msg) => out.push({ r, x, level, msg });
  for (let r = 0; r < p.h; r++) {
    for (let x = 0; x < p.w; x++) {
      const v = p.cells[r * p.w + x];
      if (v === SC) continue;
      if (r + 1 < p.h && legs(p.cells[(r + 1) * p.w + x]).includes(0)) {
        add(r + 1, x, 'error', 'A DC sits straight on top of another DC. It can\'t reach the stitch two rows down — that stitch is behind the DC below. Slant it, or move one of them.');
      }
      if (r === 1) add(r, x, 'warn', 'A DC in row 2 has no stitch two rows below it. Fine only if you work a foundation row first.');
      for (const o of legs(v)) {
        const tx = x + o;
        if (tx < 0 || tx >= p.w) add(r, x, 'error', 'This slanted DC points off the edge of the chart.');
        else if (o !== 0 && r >= 1 && get(p, r - 1, tx) !== SC) add(r, x, 'warn', 'This slanted DC lands on a stitch that is hidden behind a DC from the row below.');
      }
    }
  }
  for (let r = 1; r < p.h; r++) {
    if (p.rowYarn[r] === p.rowYarn[r - 1]) add(r, -1, 'info', `Rows ${r} and ${r + 1} are the same colour, so the pattern can't show between them.`);
  }
  if (p.link) {
    // repeats should match when linked; report the first mismatch
    const { pre, size, count } = p.repeat;
    outer: for (let r = 0; r < p.h; r++) for (let o = 0; o < size; o++) {
      const base = p.cells[r * p.w + (p.w - 1 - (pre + o))];
      for (let k = 1; k < count; k++) {
        if (p.cells[r * p.w + (p.w - 1 - (pre + k * size + o))] !== base) {
          add(r, p.w - 1 - (pre + k * size + o), 'info', 'The repeats are not all the same here (repeats are linked, but this was drawn before). The written row will list the repeats one by one.');
          break outer;
        }
      }
    }
  }
  const order = { error: 0, warn: 1, info: 2 };
  out.sort((a, b) => order[a.level] - order[b.level] || a.r - b.r || b.x - a.x);
  return out;
}

// Auto-fix stacked DCs by removing the upper one.
export function fixStacked(p) {
  let n = 0;
  for (let r = 1; r < p.h; r++) for (let x = 0; x < p.w; x++) {
    if (legs(p.cells[r * p.w + x]).includes(0) && p.cells[(r - 1) * p.w + x] !== SC) {
      p.cells[r * p.w + x] = SC; n++;
    }
  }
  return n;
}

// ---------- structure changes ----------
// Rebuild the grid for a new repeat layout / row count, keeping the drawing.
export function relayout(p, { pre, size, count, postN, rows }) {
  const old = { ...p, cells: p.cells, repeat: { ...p.repeat } };
  const oldPost = post(old);
  const w = pre + size * count + postN;
  const cells = new Uint8Array(w * rows);
  const oldStitch = (s) => { // new 0-based working-order stitch → old one, or -1
    if (s < pre) return s < old.repeat.pre ? s : -1;
    if (s < pre + size * count) {
      const o = (s - pre) % size;
      if (o >= old.repeat.size) return -1;
      const k = Math.min(Math.floor((s - pre) / size), old.repeat.count - 1);
      return old.repeat.pre + k * old.repeat.size + o;
    }
    const q = s - pre - size * count;
    return q < oldPost ? old.repeat.pre + old.repeat.size * old.repeat.count + q : -1;
  };
  for (let s = 0; s < w; s++) {
    const os = oldStitch(s);
    if (os < 0 || os >= old.w) continue;
    const ox = old.w - 1 - os, nx = w - 1 - s;
    for (let r = 0; r < Math.min(rows, old.h); r++) cells[r * w + nx] = old.cells[r * old.w + ox];
  }
  const rowYarn = Array.from({ length: rows }, (_, r) => r < old.h ? old.rowYarn[r] : 0);
  // new rows continue the alternation of the rows two below
  for (let r = old.h; r < rows; r++) rowYarn[r] = r >= 2 ? rowYarn[r - 2] : r % 2;
  p.w = w; p.h = rows; p.cells = cells; p.rowYarn = rowYarn;
  p.repeat = { pre, size, count };
  p.fpOv = {};
  for (const k of Object.keys(p.notes)) if (+k >= rows) delete p.notes[k];
  for (const k of Object.keys(p.overrides)) if (+k >= rows) delete p.overrides[k];
}

function shiftRowMap(map, at, by, h) {
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const r = +k;
    if (r < at) out[r] = v;
    else if (by < 0 && r < at - by) continue;
    else if (r + by < h) out[r + by] = v;
  }
  return out;
}

export function insertRows(p, at, n, copyFrom = -1) {
  const h = p.h + n;
  const cells = new Uint8Array(p.w * h);
  for (let r = 0; r < h; r++) {
    let src = -1;
    if (r < at) src = r;
    else if (r >= at + n) src = r - n;
    else if (copyFrom >= 0) src = copyFrom + (r - at);
    if (src >= 0 && src < p.h) cells.set(p.cells.subarray(src * p.w, src * p.w + p.w), r * p.w);
  }
  const ry = [];
  for (let r = 0; r < h; r++) {
    if (r < at) ry.push(p.rowYarn[r]);
    else if (r >= at + n) ry.push(p.rowYarn[r - n]);
    else if (copyFrom >= 0) ry.push(p.rowYarn[copyFrom + (r - at)]);
    else ry.push(r >= 2 ? ry[r - 2] : r % 2);
  }
  p.notes = shiftRowMap(p.notes, at, n, h);
  p.overrides = shiftRowMap(p.overrides, at, n, h);
  p.fpOv = shiftRowMap(p.fpOv || {}, at, n, h);
  p.h = h; p.cells = cells; p.rowYarn = ry;
}

export function deleteRows(p, at, n) {
  n = Math.min(n, p.h - at);
  if (p.h - n < 1) return;
  const h = p.h - n;
  const cells = new Uint8Array(p.w * h);
  for (let r = 0; r < h; r++) {
    const src = r < at ? r : r + n;
    cells.set(p.cells.subarray(src * p.w, src * p.w + p.w), r * p.w);
  }
  p.rowYarn = p.rowYarn.filter((_, r) => r < at || r >= at + n);
  p.notes = shiftRowMap(p.notes, at + n, -n, h);
  p.overrides = shiftRowMap(p.overrides, at + n, -n, h);
  p.fpOv = shiftRowMap(p.fpOv || {}, at + n, -n, h);
  p.h = h; p.cells = cells;
}

// ---------- stats ----------
export function stats(p) {
  const per = p.yarns.map(() => ({ sc: 0, dc: 0, rows: 0 }));
  const b = p.border ? 2 : 0;
  for (let r = 0; r < p.h; r++) {
    const y = per[p.rowYarn[r]];
    if (!y) continue;
    y.rows++;
    y.sc += b;
    for (let x = 0; x < p.w; x++) {
      const v = p.cells[r * p.w + x];
      if (v === SC) y.sc++; else y.dc += Math.max(1, legs(v).length);
    }
  }
  return per;
}

// ---------- serialisation ----------
export function toJSON(p) {
  const rows = [];
  for (let r = 0; r < p.h; r++) rows.push(Array.from(p.cells.subarray(r * p.w, r * p.w + p.w)).join(''));
  const { cells, ...rest } = p;
  return { ...rest, rows, app: 'lykkja' };
}

export function fromJSON(o) {
  const p = newProject();
  Object.assign(p, o);
  p.wording = { ...DEFAULT_WORDING, ...(o.wording || {}) };
  p.gauge = { st: 20, rows: 20, ...(o.gauge || {}) };
  p.yarnCalc = { ...newProject().yarnCalc, ...(o.yarnCalc || {}) };
  p.print = { cols: 60, rows: 60, title: '', ...(o.print || {}) };
  p.notes = o.notes || {};
  p.overrides = o.overrides || {};
  p.fpOv = o.fpOv || {};
  if (p.fpdc === true) p.fpdc = 'auto';
  if (p.fpdc === false) p.fpdc = 'never';
  p.cells = new Uint8Array(p.w * p.h);
  (o.rows || []).forEach((line, r) => {
    for (let x = 0; x < Math.min(line.length, p.w); x++) p.cells[r * p.w + x] = +line[x] || 0;
  });
  delete p.rows; delete p.app;
  if (!p.rowYarn || p.rowYarn.length !== p.h) p.rowYarn = Array.from({ length: p.h }, (_, r) => r % 2);
  return p;
}

export function clone(p) { return fromJSON(JSON.parse(JSON.stringify(toJSON(p)))); }

// Solve a target look (yarn index per cell) into DCs. Returns stacked fixes.
export function solveLook(p, look) {
  p.cells.fill(0);
  for (let r = 0; r < p.h - 1; r++) for (let x = 0; x < p.w; x++) {
    const t = look[r * p.w + x];
    if (t !== p.rowYarn[r] && t === p.rowYarn[r + 1]) p.cells[(r + 1) * p.w + x] = X;
  }
  return fixStacked(p);
}
