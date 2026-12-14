// Lykkja — the pattern model.
// A chart is a grid of stitches. Row 0 is row 1 (bottom). Column x is the
// visual column (0 = left). Work goes right to left, so stitch 1 is x = w-1.
//
// Shapes in the round (p.shape === 'poly': squares, hexagon stars …) use the
// same storage: row r is round r+1, and x is the stitch's place in the round
// in WORKING order: side 0 (j = 0 … s-1), then the corner after side 0, side
// 1, … Each side grows by 2 stitches per round; every corner is a chain space
// (round 1's corners are real stitches). Everything that needs "the stitch
// below" goes through below() / above() / landing(), so the mosaic rules are
// the same for rows and for rounds.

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

export function newProject({ name = 'Untitled pattern', pre = 1, size = 20, count = 3, post = 0, rows = 30, mode = 'flat', plain = false } = {}) {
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
      { letter: 'A', name: plain ? 'Background' : 'Main colour', hex: PALETTE[0] },
      { letter: 'B', name: plain ? 'Pattern' : 'Contrast colour', hex: PALETTE[1] },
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
    shape: 'grid',
    poly: { n: 4, s1: 3, chains: 2, first: 'HDC', startBefore: 4, noCh: {}, join: {} },
    lines: {},
    rowPlan: [],
  };
  if (plain) startPlain(p);
  return p;
}

// Start from one plain background colour, the way Tinna's charts look before
// the pattern is drawn: every A row is all DCs, so it covers the B row below.
// Then she paints the pattern colour on with the Look tool.
export function startPlain(p) {
  solveLook(p, new Uint8Array(p.w * p.h));
  return p;
}

export const POLY_END = '. Skip the chain stitch and join with a SS using color {next} in the back loop of the first {first} of the round.';

// A square / hexagon / any polygon worked from the centre.
export function newPoly({ name = 'Untitled square', n = 4, s1 = 3, rounds = 16, chains = 2, first = 'HDC', startBefore = 4, plain = false } = {}) {
  const p = newProject({ name, pre: 0, size: 1, count: 1, rows: rounds, mode: 'round', plain });
  p.shape = 'poly';
  p.poly = { n, s1, chains, first, startBefore, noCh: {}, join: {} };
  p.border = false;
  p.wording.roundWord = 'Rnd.';
  p.wording.roundStart = 'CH 1';
  p.wording.roundEnd = POLY_END;
  p.wording.colorEveryRow = false;
  p.w = maxCount(p);
  p.cells = new Uint8Array(p.w * p.h);
  if (plain) startPlain(p);
  return p;
}

export function nextYarnColour(p) {
  return PALETTE[p.yarns.length % PALETTE.length];
}

// ---------- cell access ----------
export const idx = (p, r, x) => r * p.w + x;
export const isPoly = p => p.shape === 'poly';
export const sideLen = (p, r) => p.poly.s1 + 2 * r;            // stitches on one side of round r+1
export const count = (p, r) => isPoly(p) ? p.poly.n * (sideLen(p, r) + 1) : p.w;
export const maxCount = p => isPoly(p) ? p.poly.n * (sideLen(p, p.h - 1) + 1) : p.w;
export const get = (p, r, x) => (r < 0 || r >= p.h || x < 0 || x >= count(p, r)) ? SC : p.cells[r * p.w + x];

// ---- polygon positions
export function polyPos(p, r, x) {
  const L = sideLen(p, r) + 1;
  const j = x % L;
  return { side: Math.floor(x / L), j, corner: j === L - 1 };
}
export function polyIndex(p, r, side, j) {
  const n = p.poly.n, L = sideLen(p, r) + 1;
  return (((side % n) + n) % n) * L + j;
}
// Corners after round 1 are chain spaces, or — in a round that makes no
// corner chains (p.poly.noCh) — a gap. Nothing can be drawn in either.
export const isCorner = (p, r, x) => isPoly(p) && r > 0 && polyPos(p, r, x).corner;
export const noChains = (p, r) => !!(p.poly.noCh && p.poly.noCh[r]);
export const isChain = (p, r, x) => isCorner(p, r, x) && !noChains(p, r);
export const isGap = (p, r, x) => isCorner(p, r, x) && noChains(p, r);
export const joinKind = (p, r) => (p.poly.join && p.poly.join[r]) || 'st';
// Stitches before the corner at which round r starts. A join into the first
// chain of the round moves the next round's start on by one stitch.
export function startBefore(p, r) {
  let a = p.poly.startBefore;
  for (let q = 1; q < r; q++) if (joinKind(p, q) === 'ch') a++;
  return Math.max(r === 1 ? 1 : 0, Math.min(a, sideLen(p, r)));
}
export function roundStart(p, r) {
  const s = sideLen(p, r), a = startBefore(p, r);
  return a > 0 ? polyIndex(p, r, 0, s - a) : polyIndex(p, r, 0, s);
}
// With a join into the first chain, the last place of the round is last
// round's slip stitch: it is skipped.
export function droppedSlot(p, r) {
  if (!isPoly(p) || r < 1 || joinKind(p, r) !== 'ch') return -1;
  const c = count(p, r);
  return (roundStart(p, r) - 1 + c) % c;
}

// The stitch this one is worked into, one row/round down (index), or -1.
export function below(p, r, x) {
  if (r <= 0) return -1;
  if (!isPoly(p)) return x;
  const { side, j, corner } = polyPos(p, r, x);
  if (corner) return -1;                       // new chains
  const s0 = sideLen(p, r - 1), jj = j - 1;
  if (jj < 0) return polyIndex(p, r - 1, side - 1, s0); // corner before this side
  if (jj >= s0) return polyIndex(p, r - 1, side, s0);   // corner after
  return polyIndex(p, r - 1, side, jj);
}
// The stitches worked into (r,x) in the row/round above.
export function above(p, r, x) {
  if (r + 1 >= p.h) return [];
  if (!isPoly(p)) return [x];
  const { side, j, corner } = polyPos(p, r, x);
  const s1 = sideLen(p, r + 1);
  if (corner) return [polyIndex(p, r + 1, side, s1 - 1), polyIndex(p, r + 1, side + 1, 0)];
  return [polyIndex(p, r + 1, side, j + 1)];
}
// Neighbour in the same row/round, d visual steps (d = -1 is left).
export function beside(p, r, x, d) {
  if (!isPoly(p)) return x + d;
  const c = count(p, r);
  return (((x - d) % c) + c) % c;
}
// Where a leg with visual offset o lands, two rows/rounds down.
// null = nothing to work into; {off:true} = off the edge of a flat chart.
export function landing(p, r, x, o) {
  if (r < 2) return null;
  if (!isPoly(p)) {
    const tx = x + o;
    return tx < 0 || tx >= p.w ? { off: true } : { r: r - 2, x: tx };
  }
  const b1 = below(p, r, x); if (b1 < 0) return null;
  let b2;
  if (r - 1 > 0 && polyPos(p, r - 1, b1).corner) {
    // above a corner of the round below: the DC goes into the corner chains
    // two rounds down ("2 DC both into the next stitch (the first CH …)")
    b2 = polyIndex(p, r - 2, polyPos(p, r - 1, b1).side, sideLen(p, r - 2));
  } else b2 = below(p, r - 1, b1);
  if (b2 < 0 || isGap(p, r - 2, b2)) return null;
  return { r: r - 2, x: o ? beside(p, r - 2, b2, o) : b2 };
}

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
export function linkedColumns(p, x, r = 0) {
  if (isPoly(p)) {
    if (!p.link) return [x];
    const { j } = polyPos(p, r, x);
    return Array.from({ length: p.poly.n }, (_, side) => polyIndex(p, r, side, j));
  }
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
export function mirrorColumn(p, x, r = 0) {
  if (isPoly(p)) {
    const { side, j, corner } = polyPos(p, r, x), s0 = sideLen(p, r);
    return corner ? polyIndex(p, r, side - 1, s0) : polyIndex(p, r, side, s0 - 1 - j);
  }
  const reg = region(p, x);
  if (reg.zone === 'rep') {
    const s = p.repeat.pre + reg.k * p.repeat.size + (p.repeat.size - 1 - reg.o);
    return p.w - 1 - s;
  }
  return p.w - 1 - x;
}

// Set a cell, following repeat links and mirror. Returns nothing.
export function setCell(p, r, x, v) {
  if (r < 0 || r >= p.h || x < 0 || x >= count(p, r)) return;
  if (v !== SC && isPoly(p) && (r < 2 || polyPos(p, r, x).corner)) return; // chains and the first rounds hold no DCs
  const targets = [[x, v]];
  if (p.mirror) {
    const mx = mirrorColumn(p, x, r);
    if (mx !== x) targets.push([mx, mirrorSymbol(v)]);
  }
  for (const [tx, tv] of targets) {
    for (const lx of linkedColumns(p, tx, r)) p.cells[r * p.w + lx] = tv;
  }
}

// ---------- appearance ----------
// The yarn you see at (r, x): the row's own yarn, unless a DC from the row
// above passes down over it.
export function lookGrid(p) {
  const g = new Uint8Array(p.w * p.h);
  for (let r = 0; r < p.h; r++) {
    const c = count(p, r), y = p.rowYarn[r];
    for (let x = 0; x < c; x++) g[r * p.w + x] = y;
  }
  for (let r = 1; r < p.h; r++) {
    const c = count(p, r), y = p.rowYarn[r];
    for (let x = 0; x < c; x++) {
      if (p.cells[r * p.w + x] === SC) continue;
      const b = below(p, r, x);
      if (b >= 0) g[(r - 1) * p.w + b] = y;
    }
  }
  return g;
}
export function lookYarn(p, r, x) {
  for (const a of above(p, r, x)) if (get(p, r + 1, a) !== SC) return p.rowYarn[r + 1];
  return p.rowYarn[r];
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
  const L = landing(p, r, x, o);
  if (!L || L.off) return false;
  if (get(p, L.r, L.x) === SC) return false;
  const ov = fpOverride(p, r, x);
  if (ov !== undefined) return !!ov;
  if (p.fpdc === 'never') return false;
  if (o !== 0 || p.fpdc === 'always') return true;
  return get(p, L.r, beside(p, L.r, L.x, -1)) === SC && get(p, L.r, beside(p, L.r, L.x, 1)) === SC;
}

export function legInfo(p, r, x) {
  return legs(get(p, r, x)).map(o => { const L = landing(p, r, x, o); return { o, tx: L && !L.off ? L.x : x + o, fp: isFP(p, r, x, o) }; });
}

// Cycle the FPDC choice of a stitch: automatic → FPDC → DC → automatic.
export function cycleFP(p, r, x) {
  if (get(p, r, x) === SC) return;
  if (!p.fpOv) p.fpOv = {};
  const cur = fpOverride(p, r, x);
  const next = cur === undefined ? 1 : cur === 1 ? 0 : undefined;
  for (const lx of linkedColumns(p, x, r)) {
    const row = p.fpOv[r] || (p.fpOv[r] = {});
    if (next === undefined) delete row[lx]; else row[lx] = next;
    if (!Object.keys(row).length) delete p.fpOv[r];
  }
}

// ---------- checks ----------
export function check(p) {
  const out = [];
  const add = (r, x, level, msg, kind) => out.push({ r, x, level, msg, kind });
  const poly = isPoly(p), row = poly ? 'round' : 'row';
  for (let r = 0; r < p.h; r++) {
    const c = count(p, r);
    for (let x = 0; x < c; x++) {
      const v = p.cells[r * p.w + x];
      if (v === SC) continue;
      const ls = legs(v);
      if (ls.includes(0)) {
        const b = below(p, r, x);
        if (b >= 0 && get(p, r - 1, b) !== SC) add(r, x, 'error', `A DC sits straight on top of another DC. It can't reach the stitch two ${row}s down — that stitch is behind the DC below. Slant it, or move one of them.`, 'stacked');
      }
      if (!poly && r === 1) { add(r, x, 'warn', 'A DC in row 2 has no stitch two rows below it. Fine only if you work a foundation row first.', 'row2'); continue; }
      if (!poly && r === 0) continue;
      if (poly && x === droppedSlot(p, r)) add(r, x, 'warn', 'This is where last round\'s slip stitch sits — the round skips it (it joins into the first chain). Leave it empty.', 'dropped');
      for (const o of ls) {
        const L = landing(p, r, x, o);
        if (!L) add(r, x, 'error', poly ? 'This DC has nothing to go into two rounds down — the stitch below it sits on a corner chain space.' : 'Nothing two rows down to work into.', 'noland');
        else if (L.off) add(r, x, 'error', 'This slanted DC points off the edge of the chart.', 'offedge');
        else if (o !== 0 && above(p, L.r, L.x).some(a => get(p, L.r + 1, a) !== SC)) add(r, x, 'warn', `This slanted DC lands on a stitch that is hidden behind a DC from the ${row} below.`, 'hidden');
      }
    }
  }
  if (poly) for (let r = 2; r < p.h; r++) {
    if (!noChains(p, r - 1)) continue;
    const s = sideLen(p, r), drop = droppedSlot(p, r);
    for (let k = 0; k < p.poly.n; k++) for (const j of [s - 1, 0]) {
      const x = polyIndex(p, r, k, j);
      if (x === drop) continue;
      if (get(p, r, x) === SC) add(r, x, 'error', `Round ${r} made no corner chains, so there is nothing here for a SC. Put a DC here — it goes into the corner chain two rounds down.`, 'gapsc');
    }
  }
  for (let r = 1; r < p.h; r++) {
    if (p.rowYarn[r] === p.rowYarn[r - 1]) add(r, -1, 'info', `${poly ? 'Rounds' : 'Rows'} ${r} and ${r + 1} are the same colour, so the pattern can't show between them.`, 'samecolour');
  }
  if (p.link && !poly) {
    // repeats should match when linked; report the first mismatch
    const { pre, size, count } = p.repeat;
    outer: for (let r = 0; r < p.h; r++) for (let o = 0; o < size; o++) {
      const base = p.cells[r * p.w + (p.w - 1 - (pre + o))];
      for (let k = 1; k < count; k++) {
        if (p.cells[r * p.w + (p.w - 1 - (pre + k * size + o))] !== base) {
          add(r, p.w - 1 - (pre + k * size + o), 'info', 'The repeats are not all the same here (repeats are linked, but this was drawn before). The written row will list the repeats one by one.', 'linkedrep');
          break outer;
        }
      }
    }
  }
  planIssues(p, add);
  const order = { error: 0, warn: 1, info: 2 };
  out.sort((a, b) => order[a.level] - order[b.level] || a.r - b.r || b.x - a.x);
  return out;
}

// ---------------- fixes ----------------
// What a fix does, in her words; null = no automatic fix.
const FIXES = {
  stacked: 'Make it a SC', noland: 'Make it a SC', dropped: 'Make it a SC', row2: 'Make it a SC',
  offedge: 'Straighten it', hidden: 'Straighten it', gapsc: 'Make it a DC',
  samecolour: 'Change the colour', linkedrep: 'Copy the first repeat to all',
};
// fixed by "Fix everything": the mechanical ones, never a design choice
const FIX_ALL = new Set(['stacked', 'noland', 'dropped', 'offedge', 'gapsc']);
export function fixLabel(p, is) {
  if (is.kind === 'samecolour') { const y = newColour(p, is.r); return y < 0 ? null : `Use colour ${p.yarns[y].letter}`; }
  if (is.kind === 'offedge' || is.kind === 'hidden') return canStraighten(p, is.r, is.x) ? 'Straighten it' : (is.kind === 'offedge' ? 'Make it a SC' : null);
  if (is.fixes) return is.fixes[0].label;
  return FIXES[is.kind] || null;
}
const canStraighten = (p, r, x) => { const L = landing(p, r, x, 0), b = below(p, r, x); return !!(L && !L.off && (b < 0 || get(p, r - 1, b) === SC)); };
function newColour(p, r) {
  const prev = p.rowYarn[r - 1], next = r + 1 < p.h ? p.rowYarn[r + 1] : -1;
  if (r >= 2 && p.rowYarn[r - 2] !== prev && p.rowYarn[r - 2] !== next) return p.rowYarn[r - 2];
  for (let y = 0; y < p.yarns.length; y++) if (y !== prev && y !== next) return y;
  for (let y = 0; y < p.yarns.length; y++) if (y !== prev) return y;
  return -1;
}
// Clear straight DCs that would now sit right on top of the DC at (r, x).
function clearAbove(p, r, x) {
  for (const a of above(p, r, x)) if (legs(get(p, r + 1, a)).includes(0)) p.cells[(r + 1) * p.w + a] = SC;
}
// Apply one issue's fix (which = index into is.fixes for design notes).
export function fixIssue(p, is, which = 0) {
  const i = is.r * p.w + is.x;
  switch (is.kind) {
    case 'stacked': case 'noland': case 'dropped': case 'row2': p.cells[i] = SC; return 1;
    case 'offedge': case 'hidden':
      if (canStraighten(p, is.r, is.x)) { p.cells[i] = X; clearAbove(p, is.r, is.x); return 1; }
      if (is.kind === 'offedge') { p.cells[i] = SC; return 1; }
      return 0;
    case 'gapsc': p.cells[i] = X; clearAbove(p, is.r, is.x); return 1;
    case 'samecolour': { const y = newColour(p, is.r); if (y < 0) return 0; p.rowYarn[is.r] = y; return 1; }
    case 'linkedrep': {
      const { pre, size, count } = p.repeat;
      for (let r = 0; r < p.h; r++) for (let o = 0; o < size; o++) {
        const v = p.cells[r * p.w + (p.w - 1 - (pre + o))];
        for (let k = 1; k < count; k++) p.cells[r * p.w + (p.w - 1 - (pre + k * size + o))] = v;
      }
      return 1;
    }
    default: {
      const f = is.fixes && is.fixes[which];
      if (!f) return 0;
      for (const [r, x, v] of f.set) for (const lx of p.link ? linkedColumns(p, x, r) : [x]) p.cells[r * p.w + lx] = v;
      return 1;
    }
  }
}
// Fix every mechanical problem, again and again until none are left.
export function fixAll(p) {
  let n = 0;
  for (let pass = 0; pass < 8; pass++) {
    const list = check(p).filter(is => FIX_ALL.has(is.kind));
    if (!list.length) break;
    let k = 0;
    for (const is of list) {
      // the issue may be gone after an earlier fix in this pass
      if (!check1(p, is)) continue;
      k += fixIssue(p, is);
    }
    if (!k) break;
    n += k;
  }
  return n;
}
function check1(p, is) {
  const v = get(p, is.r, is.x);
  if (is.kind === 'gapsc') return v === SC;
  if (v === SC) return false;
  if (is.kind === 'stacked') { const b = below(p, is.r, is.x); return b >= 0 && get(p, is.r - 1, b) !== SC; }
  return true;
}
export const fixesEverything = is => FIX_ALL.has(is.kind);

// ---------------- design notes ----------------
// Not mistakes — places where a design is ALMOST even: nearly mirror-
// symmetric, repeats or sides that nearly match. Usually a slip of the mouse.
const nearly = (diff, total) => diff > 0 && total >= 4 && diff <= Math.max(2, Math.round(total * 0.12));
export function designNotes(p) {
  const out = [], poly = isPoly(p);
  if (!poly) {
    const { pre, size, count } = p.repeat;
    const xs = (k, o) => p.w - 1 - (pre + k * size + o);
    // repeats that nearly match the first one
    if (count > 1 && !p.link) {
      const diff = []; let total = 0;
      for (let r = 0; r < p.h; r++) for (let o = 0; o < size; o++) {
        const v = p.cells[r * p.w + xs(0, o)];
        for (let k = 1; k < count; k++) {
          const u = p.cells[r * p.w + xs(k, o)];
          if (v !== SC || u !== SC) total++;
          if (u !== v) diff.push([r, xs(k, o), v, k]);
        }
      }
      if (nearly(diff.length, total)) for (const [r, x, v, k] of diff) out.push({
        r, x, level: 'note', kind: 'repdiff',
        msg: `Repeat ${k + 1} is not the same as the first repeat here.`,
        fixes: [{ label: 'Copy the first repeat here', set: [[r, x, v]] }],
      });
    }
    // a repeat (or the whole chart) that is nearly mirror-symmetric
    const L = count > 1 ? size : p.w, at = o => (count > 1 ? xs(0, o) : p.w - 1 - o);
    const diff = []; let total = 0;
    for (let r = 0; r < p.h; r++) for (let o = 0; o < Math.floor(L / 2); o++) {
      const a = p.cells[r * p.w + at(o)], b = p.cells[r * p.w + at(L - 1 - o)];
      if (a !== SC || b !== SC) total++;
      if (a !== mirrorSymbol(b)) diff.push([r, o, a, b]);
    }
    // when the repeats aren't linked, a fix goes to every repeat that
    // matches the first one at that place
    const same = (r, oo, v) => count > 1 && !p.link ? Array.from({ length: count }, (_, k) => xs(k, oo)).filter(x => p.cells[r * p.w + x] === v) : [at(oo)];
    if (nearly(diff.length, total)) for (const [r, o, a, b] of diff) {
      const xa = at(o), xb = at(L - 1 - o);
      out.push({
        r, x: xb, level: 'note', kind: 'mirrordiff',
        msg: `Almost mirror-symmetric${count > 1 ? ' inside the repeat' : ''} — this stitch doesn't mirror stitch ${stitchNo(p, xa)}.`,
        fixes: [
          { label: `Mirror stitch ${stitchNo(p, xa)} here`, set: same(r, L - 1 - o, b).map(x => [r, x, mirrorSymbol(a)]) },
          { label: `Mirror this onto stitch ${stitchNo(p, xa)}`, set: same(r, o, a).map(x => [r, x, mirrorSymbol(b)]) },
        ],
      });
    }
  } else {
    const n = p.poly.n;
    // sides that nearly match side 1
    if (!p.link) {
      const diff = []; let total = 0;
      for (let r = 2; r < p.h; r++) for (let j = 0; j < sideLen(p, r); j++) {
        const v = get(p, r, polyIndex(p, r, 0, j));
        for (let k = 1; k < n; k++) {
          const x = polyIndex(p, r, k, j), u = get(p, r, x);
          if (v !== SC || u !== SC) total++;
          if (u !== v) diff.push([r, x, v, k]);
        }
      }
      if (nearly(diff.length, total)) for (const [r, x, v, k] of diff) out.push({
        r, x, level: 'note', kind: 'sidediff',
        msg: `Side ${k + 1} is not the same as side 1 here.`,
        fixes: [{ label: 'Copy side 1 here', set: [[r, x, v]] }],
      });
    }
    // each side nearly mirror-symmetric (checked on side 1)
    const diff = []; let total = 0;
    for (let r = 2; r < p.h; r++) {
      const s = sideLen(p, r);
      for (let j = 0; j < Math.floor(s / 2); j++) {
        const xa = polyIndex(p, r, 0, j), xb = polyIndex(p, r, 0, s - 1 - j);
        const a = get(p, r, xa), b = get(p, r, xb);
        if (a !== SC || b !== SC) total++;
        if (a !== mirrorSymbol(b)) diff.push([r, xa, xb, a, b, j, s]);
      }
    }
    if (nearly(diff.length, total)) for (const [r, xa, xb, a, b, j, s] of diff) out.push({
      r, x: xb, level: 'note', kind: 'mirrordiff',
      msg: `Side 1 is almost mirror-symmetric — this stitch doesn't mirror stitch ${j + 1} of the side.`,
      fixes: [
        { label: `Mirror stitch ${j + 1} here`, set: [[r, xb, mirrorSymbol(a)]] },
        { label: `Mirror this onto stitch ${j + 1}`, set: [[r, xa, mirrorSymbol(b)]] },
      ],
    });
  }
  out.sort((a, b) => a.r - b.r || b.x - a.x);
  return out;
}

// Auto-fix stacked DCs by removing the upper one.
export function fixStacked(p) {
  let n = 0;
  for (let r = 1; r < p.h; r++) {
    const c = count(p, r);
    for (let x = 0; x < c; x++) {
      if (!legs(p.cells[r * p.w + x]).includes(0)) continue;
      const b = below(p, r, x);
      if (b >= 0 && p.cells[(r - 1) * p.w + b] !== SC) { p.cells[r * p.w + x] = SC; n++; }
    }
  }
  return n;
}

// Change a polygon's rounds / sides / first round, keeping the drawing
// (each round keeps its stitches, matched by side and place on the side).
export function relayoutPoly(p, { n, s1, rounds }) {
  const old = { ...p, poly: { ...p.poly }, cells: p.cells };
  const q = { ...p, poly: { ...p.poly, n, s1 }, h: rounds };
  q.w = maxCount(q);
  const cells = new Uint8Array(q.w * rounds);
  for (let r = 0; r < Math.min(rounds, old.h); r++) {
    const so = sideLen(old, r), sn = sideLen(q, r), shift = Math.round((sn - so) / 2);
    for (let x = 0; x < count(q, r); x++) {
      const { side, j, corner } = polyPos(q, r, x);
      if (side >= old.poly.n) continue;
      let oj;
      if (corner) oj = so; else { oj = j - shift; if (oj < 0 || oj >= so) continue; }
      cells[r * q.w + x] = old.cells[r * old.w + polyIndex(old, r, side, oj)];
    }
  }
  const rowYarn = Array.from({ length: rounds }, (_, r) => r < old.h ? old.rowYarn[r] : 0);
  for (let r = old.h; r < rounds; r++) rowYarn[r] = r >= 2 ? rowYarn[r - 2] : r % 2;
  p.poly = q.poly; p.w = q.w; p.h = rounds; p.cells = cells; p.rowYarn = rowYarn;
  p.fpOv = {};
  for (const k of Object.keys(p.notes)) if (+k >= rounds) delete p.notes[k];
  for (const k of Object.keys(p.overrides)) if (+k >= rounds) delete p.overrides[k];
  for (const m of [p.poly.noCh || {}, p.poly.join || {}]) for (const k of Object.keys(m)) if (+k >= rounds) delete m[k];
}

// "Hide the corners" from round index r0 on (her Sirius Square, round 13):
// the rounds r0, r0+2, … work 2 DC + 2 CH + 2 DC into the corner chains two
// rounds down, and the rounds between make no corner chains. The last round
// keeps its chains.
export function hideCorners(p, r0) {
  p.poly.noCh = {};
  if (r0 == null || r0 < 2) return;
  for (let r = r0; r < p.h - 1; r += 2) {
    const s = sideLen(p, r);
    for (let k = 0; k < p.poly.n; k++) for (const j of [s - 2, s - 1, 0, 1]) p.cells[r * p.w + polyIndex(p, r, k, j)] = X;
    if (r + 1 < p.h - 1) p.poly.noCh[r + 1] = 1;
  }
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
  for (const k of Object.keys(p.lines || {})) if (+k >= rows) delete p.lines[k];
  p.rowPlan = (p.rowPlan || []).filter(q => q.r1 < rows);
  if (w !== old.w || rows !== old.h) delete p.frame;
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
  p.lines = shiftRowMap(p.lines || {}, at + 1, n, h + 1);
  shiftPlans(p, at, n);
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
  p.lines = shiftRowMap(p.lines || {}, at + 1, -n, h + 1);
  shiftPlans(p, at, -n);
  p.h = h; p.cells = cells;
}

// ---------- stats ----------
export function stats(p) {
  const per = p.yarns.map(() => ({ sc: 0, dc: 0, rows: 0 }));
  const b = p.border && !isPoly(p) && p.mode !== 'round' ? 2 : 0;
  for (let r = 0; r < p.h; r++) {
    const y = per[p.rowYarn[r]];
    if (!y) continue;
    y.rows++;
    y.sc += b;
    const c = count(p, r);
    for (let x = 0; x < c; x++) {
      const v = p.cells[r * p.w + x];
      if (isGap(p, r, x)) continue;
      if (isChain(p, r, x)) y.sc += p.poly.chains * 0.6;
      else if (v === SC) y.sc++; else y.dc += Math.max(1, legs(v).length);
    }
  }
  for (const y of per) y.sc = Math.round(y.sc);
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
  p.poly = { ...newProject().poly, ...(o.poly || {}) };
  p.poly.noCh = { ...(p.poly.noCh || {}) }; p.poly.join = { ...(p.poly.join || {}) };
  p.shape = o.shape || 'grid';
  p.notes = o.notes || {};
  p.overrides = o.overrides || {};
  p.fpOv = o.fpOv || {};
  p.lines = o.lines || {};
  p.rowPlan = (o.rowPlan || []).map(q => ({ r0: q.r0, r1: q.r1, extra: [...(q.extra || [])] }));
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
  for (let r = 0; r < p.h - 1; r++) {
    const c = count(p, r);
    for (let x = 0; x < c; x++) {
      const t = look[r * p.w + x];
      if (t === p.rowYarn[r] || t !== p.rowYarn[r + 1]) continue;
      for (const a of above(p, r, x)) {
        if (isCorner(p, r + 1, a) || (isPoly(p) && r + 1 < 2)) continue;
        if (landing(p, r + 1, a, 0) || !isPoly(p)) { p.cells[(r + 1) * p.w + a] = X; break; }
      }
    }
  }
  // after a round with no corner chains, the stitches either side of each
  // corner have nothing to work a SC into — they must be DCs
  if (isPoly(p)) for (let r = 2; r < p.h; r++) {
    if (!noChains(p, r - 1)) continue;
    const s = sideLen(p, r), drop = droppedSlot(p, r);
    for (let k = 0; k < p.poly.n; k++) for (const j of [s - 1, 0]) {
      const x = polyIndex(p, r, k, j);
      if (x !== drop) p.cells[r * p.w + x] = X;
    }
  }
  return fixStacked(p);
}

// Paint the look in role b (0 = the A rows' colour, 1 = the B rows').
// Keeps the chart crochetable: a straight DC right below or on top of the
// new one gives way — the stroke being painted wins.
export function paintRole(p, r, x, b) {
  if (r < 0 || r >= p.h || x < 0 || x >= count(p, r)) return;
  const ab = above(p, r, x);
  if (r % 2 === b) { for (const a of ab) if (get(p, r + 1, a) !== SC) setCell(p, r + 1, a, SC); return; }
  if (!ab.length || ab.some(a => get(p, r + 1, a) !== SC)) return;
  const a = ab.find(a => !isPoly(p) || (!isCorner(p, r + 1, a) && landing(p, r + 1, a, 0)));
  if (a === undefined) return;
  if (legs(get(p, r, x)).includes(0)) setCell(p, r, x, SC);
  for (const t of above(p, r + 1, a)) if (legs(get(p, r + 2, t)).includes(0)) setCell(p, r + 2, t, SC);
  setCell(p, r + 1, a, X);
}

// ---------- section lines ----------
// p.lines[n] = 1: a thick line above row n (1-based), like hers after row 14.
export function toggleLine(p, n) {
  p.lines = { ...(p.lines || {}) };
  if (p.lines[n]) delete p.lines[n]; else p.lines[n] = 1;
}

// ---------- length per size ----------
// p.rowPlan = [{ r0, r1, extra: [0, 1, 2] }]: rows r0..r1 (0-based) are worked
// that many extra times in each size — "size 2: work rows 15–46 once more".
export function sizeList(p) {
  return String(p.sizes || '').split(/[,;/ ]+/).map(Number).filter(n => n > 0);
}
export function sizeCount(p) {
  return Math.max(1, sizeList(p).length, ...(p.rowPlan || []).map(q => q.extra.length));
}
export function rowsForSize(p, i) {
  return p.h + (p.rowPlan || []).reduce((t, q) => t + (q.r1 - q.r0 + 1) * (q.extra[i] || 0), 0);
}
export function addPlan(p, r0, r1) {
  const n = sizeCount(p) > 1 ? sizeCount(p) : 2;
  p.rowPlan = [...(p.rowPlan || []), { r0, r1, extra: Array.from({ length: n }, (_, i) => i) }];
}
// keep plans and section lines on the same rows when rows come and go
function shiftPlans(p, at, by) {
  if (!p.rowPlan) return;
  const f = (r, end) => r < at ? r : by > 0 ? r + by : r < at - by ? (end ? at - 1 : at) : r + by;
  p.rowPlan = p.rowPlan.map(q => ({ ...q, r0: q.r0 >= at || by < 0 ? f(q.r0, false) : q.r0, r1: f(q.r1, true) }))
    .filter(q => q.r1 >= q.r0 && q.r0 >= 0);
}
function planIssues(p, add) {
  for (const q of p.rowPlan || []) {
    if (!q.extra.some(n => n > 0) || q.r0 < 0 || q.r1 >= p.h || q.r1 < q.r0) continue;
    const label = `rows ${q.r0 + 1}–${q.r1 + 1}`;
    if (p.rowYarn[q.r0] === p.rowYarn[q.r1]) add(q.r0, -1, 'warn', `When ${label} are worked again, row ${q.r0 + 1} follows row ${q.r1 + 1} in the same colour. Repeat an even number of rows.`, 'seamcolour');
    const hits = [];
    for (let x = 0; x < p.w; x++) if (legs(p.cells[q.r0 * p.w + x]).includes(0) && p.cells[q.r1 * p.w + x] !== SC) hits.push(x);
    if (hits.length) add(q.r0, hits[hits.length - 1], 'warn', `When ${label} are worked again, row ${q.r0 + 1} comes after row ${q.r1 + 1}, and ${hits.length === 1 ? 'a DC lands' : `${hits.length} DCs land`} right on a DC there. Choose rows to repeat that start and end in plain background.`, 'seam');
  }
}

// ---------- striped border frame ----------
// Stripes of the pattern colour up both sides, one stitch wide, with the
// background between: 2 × stripes extra stitches at each end, like the
// optional border on her Montana blanket. A stripe stacks DCs in every other
// row, so the stitches come out as FPDC.
function shiftCols(map, by) {
  const out = {};
  for (const [r, row] of Object.entries(map || {})) {
    const o = {};
    for (const [x, v] of Object.entries(row)) if (+x + by >= 0) o[+x + by] = v;
    out[r] = o;
  }
  return out;
}
export function addFrame(p, stripes = 3) {
  if (isPoly(p) || p.mode === 'round') return false;
  if (p.frame) removeFrame(p);
  const k = 2 * stripes, ow = p.w, w = ow + 2 * k, h = p.h, ry = p.rowYarn;
  const pat = p.yarns.length > 1 ? 1 : 0, bg = 0;
  const cells = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) cells.set(p.cells.subarray(r * ow, r * ow + ow), r * w + k);
  for (let r = 2; r < h; r++) for (const x of [...Array(k).keys()].flatMap(i => [i, w - 1 - i])) {
    const d = Math.min(x, w - 1 - x);
    const t = d % 2 === 0 ? pat : bg; // what the row below should show here
    cells[r * w + x] = t === ry[r] && t !== ry[r - 1] ? X : SC;
  }
  p.w = w; p.cells = cells;
  p.repeat = { ...p.repeat, pre: p.repeat.pre + k };
  p.fpOv = shiftCols(p.fpOv || {}, k);
  p.frame = { k, stripes };
  fixStacked(p);
  return true;
}
export function removeFrame(p) {
  if (!p.frame) return false;
  const k = p.frame.k, w = p.w - 2 * k;
  delete p.frame;
  if (w < 1) return false;
  const cells = new Uint8Array(w * p.h);
  for (let r = 0; r < p.h; r++) cells.set(p.cells.subarray(r * p.w + k, r * p.w + k + w), r * w);
  p.fpOv = shiftCols(p.fpOv || {}, -k);
  p.w = w; p.cells = cells;
  p.repeat = { ...p.repeat, pre: Math.max(0, p.repeat.pre - k) };
  return true;
}
