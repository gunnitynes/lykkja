// Lykkja — written instructions, in Tinna's own pattern wording.
import { SC, X, L1, L2, R1, R2, T2, T3, get, legInfo, landing, below, isPoly, sideLen, polyIndex, polyPos, isGap, noChains, joinKind, startBefore, roundStart, droppedSlot, count as roundCount } from './model.js';

export const WORDING_PRESETS = {
  modern: {
    label: 'Arabia style',
    begin: 'work border stitch at the beginning of row',
    asNeeded: 'repeats as needed',
    end: '. Work border stitch at the end of row.',
    roundStart: 'chain 1',
    roundEnd: '. Join as before.',
  },
  classic: {
    label: 'ALDA style',
    begin: 'work border stitch',
    asNeeded: 'repeat until there is only one stitch left of the row',
    end: ', work border stitch.',
    roundStart: 'chain 1',
    roundEnd: '. Join as before.',
  },
};

const dc = fp => fp ? 'FPDC' : 'DC';
const side = o => `slanted ${Math.abs(o)} ST to the ${o < 0 ? 'left' : 'right'}`;

// One stitch → token. Simple tokens merge into counts ("6 SC").
function token(p, r, x) {
  const v = get(p, r, x);
  if (v === SC) return { k: 'SC' };
  const L = legInfo(p, r, x);
  if (v === X) return { k: dc(L[0].fp) };
  if (v === L1 || v === L2 || v === R1 || v === R2) {
    return { t: `1 ${dc(L[0].fp)} (${side(L[0].o)})` };
  }
  const all = L.every(l => l.fp), none = L.every(l => !l.fp);
  const leg = (l, i) => {
    const nth = ['the first one', 'the second one', 'the third one'][i];
    const kind = (!all && !none && l.fp) ? 'a FPDC ' : '';
    return l.o === 0 ? `${nth} ${kind}straight down` : `${nth} ${kind}${side(l.o)}`;
  };
  const name = all ? 'FPDC' : 'DC';
  if (v === T2) return { t: `work ${name} 2tog (${L.map(leg).join(', ')})` };
  if (v === T3) return { t: `work ${name} 3tog (${L.map(leg).join(', ')})` };
  return { k: 'SC' };
}

function merge(tokens) {
  const out = [];
  let run = null, n = 0, note = '';
  const flush = () => { if (run) out.push(`${n} ${run}${note ? ` (${note})` : ''}`); run = null; n = 0; note = ''; };
  for (const tk of tokens) {
    if (tk.k) {
      if (tk.k === run) n++;
      else { flush(); run = tk.k; n = 1; }
      if (tk.note && !note) note = tk.note;
    } else { flush(); out.push(tk.t); }
  }
  flush();
  return out;
}

// How long each size is worked: "Size 2: work rows 1–46, then rows 15–46
// 1 more time, then rows 47–80 (112 rows)."
export function lengthPlan(p) {
  const plans = (p.rowPlan || []).filter(q => q.extra.some(n => n > 0) && q.r1 < p.h).sort((a, b) => a.r1 - b.r1 || a.r0 - b.r0);
  if (!plans.length) return [];
  const round = p.mode === 'round', word = round ? 'rounds' : 'rows';
  const sizes = String(p.sizes || '').split(/[,;/ ]+/).map(s => s.trim()).filter(Boolean);
  const n = Math.max(sizes.length, ...plans.map(q => q.extra.length));
  const times = k => k === 1 ? '1 more time' : `${k} more times`;
  const out = [];
  for (let i = 0; i < n; i++) {
    const parts = []; let from = 0, total = p.h;
    for (const q of plans) {
      const k = q.extra[i] || 0;
      if (!k) continue;
      if (from <= q.r1) parts.push(`${word} ${from + 1}–${q.r1 + 1}`);
      parts.push(`${word} ${q.r0 + 1}–${q.r1 + 1} ${times(k)}`);
      from = q.r1 + 1; total += (q.r1 - q.r0 + 1) * k;
    }
    const name = `Size ${i + 1}${sizes[i] ? ` (${sizes[i]} repeats)` : ''}`;
    if (!parts.length) { out.push(`${name}: work the chart as it is, ${word} 1–${p.h}.`); continue; }
    if (from < p.h) parts.push(`${word} ${from + 1}–${p.h}`);
    out.push(`${name}: work ${parts.join(', then ')} (${total} ${word} in all).`);
  }
  return out;
}

export function fmtSizes(str) {
  const list = String(str || '').split(/[,;/ ]+/).map(s => s.trim()).filter(Boolean);
  if (!list.length) return '';
  return list.map((v, i) => i % 2 ? `(${v})` : v).join(' ');
}

function rowTokens(p, r) {
  const toks = [];
  for (let s = 0; s < p.w; s++) toks.push(token(p, r, p.w - 1 - s));
  return toks;
}

// The body of a row: "1 DC, [9 DC, 1 SC, 10 DC] x repeats as needed"
// ---- shapes in the round: "1 DC, 3 SC, 2 CH, [3 SC, 1 DC, 3 SC, 2 CH] x 3, 3 SC"
const FIRST_CH = { SC: 1, HDC: 2, DC: 3 };
function polyBody(p, r) {
  const { n, s1, chains, first } = p.poly;
  const s = sideLen(p, r), CH = `${chains} CH`;
  const a = startBefore(p, r);
  if (r === 0) {
    const ch = FIRST_CH[first] || 2;
    return `make a magic loop and work the first round into it: CH ${ch} (${ch > 1 ? `these ${ch} CH do` : 'this CH does'} not count as a stitch), ${n * (s1 + 1)} ${first} into the magic loop`;
  }
  if (r === 1) { // the increase round, all SC
    const parts = ['1 SC in the same stitch as you joined in at the end of last round'];
    if (a > 1) parts.push(`${a - 1} SC`);
    parts.push(CH);
    if (n > 1) parts.push(`[1 SC in the same stitch as you worked your last SC, ${s - 1} SC, ${CH}] x ${n - 1}`);
    const rest = s - a;
    if (rest > 0) parts.push('1 SC in the same stitch as you worked your last SC');
    if (rest > 1) parts.push(`${rest - 1} SC`);
    return parts.join(', ');
  }
  return roundBody(p, r).text;
}

// ---- a round with corners: the corner DC pairs, chain-less corners, joins
const isPairAt = (p, r, k, j) => { // DCs at j and j+1 both into one corner chain, two rounds down
  const a = polyIndex(p, r, k, j), b = polyIndex(p, r, k, j + 1);
  if (get(p, r, a) !== X || get(p, r, b) !== X) return false;
  const La = landing(p, r, a, 0), Lb = landing(p, r, b, 0);
  return !!(La && Lb && !La.off && La.x === Lb.x && polyPos(p, La.r, La.x).corner);
};
function cornerRounds(p) {
  const pairs = [], gaps = [];
  for (let r = 2; r < p.h; r++) {
    const s = sideLen(p, r);
    if (isPairAt(p, r, 0, s - 2) || isPairAt(p, r, 1, 0)) pairs.push(r);
    if (noChains(p, r)) gaps.push(r);
  }
  return { pairs, gaps };
}
function roundBody(p, r) {
  const { n, chains } = p.poly;
  const s = sideLen(p, r), L = s + 1, N = n * L;
  const CR = cornerRounds(p);
  const pairNo = CR.pairs.indexOf(r), gapNo = CR.gaps.indexOf(r);
  if (noChains(p, r)) {
    let plain = true;
    for (let x = 0; x < N && plain; x++) if (get(p, r, x) !== SC) plain = false;
    if (plain) return { text: `1 SC into the back loop of each stitch around, also over the corners${gapNo === 0 ? ' (from now on we don\'t work the corner chains in these rounds)' : ' (no corner chains)'}` };
  }
  const tok = new Array(N);            // token for every place of the round, by index
  const pairOf = new Array(N).fill(0); // 1 = into the first corner chain, 2 = the second
  for (let k = 0; k < n; k++) {
    if (isPairAt(p, r, k, s - 2)) { pairOf[polyIndex(p, r, k, s - 2)] = 1; pairOf[polyIndex(p, r, k, s - 1)] = -1; }
    if (isPairAt(p, r, k + 1, 0)) { pairOf[polyIndex(p, r, k + 1, 0)] = 2; pairOf[polyIndex(p, r, k + 1, 1)] = -1; }
  }
  const PAIR = ['', 'the first CH in the corner', 'the second CH in the corner'];
  let firstPair = true;
  for (let x = 0; x < N; x++) {
    const { j, corner } = polyPos(p, r, x);
    if (corner) tok[x] = isGap(p, r, x) ? null : { t: `${chains} CH`, ch: true };
    else if (pairOf[x] > 0) tok[x] = { t: '', pair: pairOf[x] };
    else if (pairOf[x] < 0) tok[x] = null;
    else tok[x] = token(p, r, x);
    void j;
  }
  // SC runs over a chain-less corner, DC runs that finish a corner
  const overNote = gapNo === 0 ? "these SC's go over the corner — from now on we don't work the corner chains in these rounds" : 'over the corner';
  for (let k = 0; k < n; k++) {
    if (noChains(p, r)) for (const j of [s - 1, 0]) {
      const x = polyIndex(p, r, j === 0 ? k + 1 : k, j), t = tok[x];
      if (t && t.k === 'SC') t.note = overNote;
    }
    if (pairNo >= 2) {
      const x = polyIndex(p, r, k + 1, 2), t = tok[x];
      if (pairOf[polyIndex(p, r, k + 1, 0)] === 2 && t && t.k === 'DC') t.note = 'corner';
    }
  }
  // where each corner's group starts and ends (by index)
  const group = k => {
    const c = polyIndex(p, r, k, s);
    if (pairOf[polyIndex(p, r, k, s - 2)] === 1 || pairOf[polyIndex(p, r, k + 1, 0)] === 2) {
      let a = pairOf[polyIndex(p, r, k, s - 2)] === 1 ? s - 2 : s;
      while (a > 0 && a <= s && a - 1 >= 0 && a !== s && get(p, r, polyIndex(p, r, k, a - 1)) === X && !pairOf[polyIndex(p, r, k, a - 1)]) a--;
      let e = pairOf[polyIndex(p, r, k + 1, 0)] === 2 ? 2 : 0;
      while (e < s && get(p, r, polyIndex(p, r, k + 1, e)) === X && !pairOf[polyIndex(p, r, k + 1, e)]) e++;
      return { a: a === s ? c : polyIndex(p, r, k, a), e: polyIndex(p, r, k + 1, e) % N };
    }
    if (noChains(p, r)) {
      let a = s; while (a > 0 && get(p, r, polyIndex(p, r, k, a - 1)) === SC) a--;
      let e = 0; while (e < s && get(p, r, polyIndex(p, r, k + 1, e)) === SC) e++;
      return { a: a === s ? c : polyIndex(p, r, k, a), e: polyIndex(p, r, k + 1, e) % N };
    }
    return { a: (c + 1) % N, e: (c + 1) % N }; // a plain chain corner ends the unit
  };
  const st = roundStart(p, r), drop = droppedSlot(p, r);
  const off = x => (x - st + N) % N;
  const groups = Array.from({ length: n }, (_, k) => group(k));
  const inside = groups.find(g => g.a !== g.e && off(g.a) > off(g.e));
  const cuts = groups.map(g => off(inside ? g.e : g.a)).sort((a, b) => a - b);
  const order = Array.from({ length: N }, (_, i) => (st + i) % N).filter(x => x !== drop);
  const seg = (i0, i1) => order.slice(i0, i1).map(x => tok[x]).filter(Boolean);
  const lenAdj = i => (drop >= 0 && off(drop) < i ? i - 1 : i);
  const segs = [];
  segs.push(seg(0, lenAdj(cuts[0])));
  for (let i = 0; i < n; i++) segs.push(seg(lenAdj(cuts[i]), i + 1 < n ? lenAdj(cuts[i + 1]) : order.length));
  const render = toks => {
    const out = [];
    for (const t of merge(toks.map(t => t.pair ? { t: `\u0000${t.pair}` } : t))) out.push(t);
    return out;
  };
  const txt = segs.map(sg => render(sg));
  const parts = [...txt[0]];
  let i = 1;
  const key = a => a.join(', ');
  while (i < n) { // the last unit holds the join: always written out
    let m = 1;
    while (i + m < n && key(txt[i + m]) === key(txt[i])) m++;
    if (m > 1) { parts.push(`[${key(txt[i])}] x ${m}`); i += m; }
    else { parts.push(...txt[i]); i++; }
  }
  parts.push(...txt[n]);
  let text = parts.filter(Boolean).join(', ');
  // the corner pairs: explained in full the first time
  const covered = () => { // stitches of the round below hidden behind one corner group
    const g = groups[0], set = new Set();
    for (let x = g.a, guard = 0; x !== g.e && guard < N; x = (x + 1) % N, guard++) {
      if (get(p, r, x) === SC) continue;
      const b = below(p, r, x);
      if (b >= 0 && !isGap(p, r - 1, b)) set.add(b);
    }
    let c = 0; for (const b of set) c += polyPos(p, r - 1, b).corner ? chains : 1;
    return c;
  };
  text = text.replace(/\u0000(\d)/g, (m, k) => {
    if (pairNo === 0 && firstPair) {
      if (k === '2') firstPair = false;
      return `2 DC both into the next stitch (${PAIR[k]}, 2 rounds down)`;
    }
    return pairNo === 0 ? `2 DC into the next stitch (${PAIR[k]})` : '2 DC into the next ST';
  });
  if (pairNo === 0 || pairNo === 1) {
    const note = pairNo === 0 ? `now skip the ${covered()} stitches in the corner (behind the DC's)` : `take care to skip the ${covered()} stitches in the corner from round ${r} (behind the DC's)`;
    // after the first corner group: the second pair, and a DC run after it
    const re = pairNo === 0 ? /2 DC both into the next stitch \(the second CH in the corner, 2 rounds down\)/ : /2 CH, 2 DC into the next ST/;
    const m = re.exec(text);
    if (m) {
      let end = m.index + m[0].length;
      const dm = text.slice(end).match(/^, \d+ DC(?! into)(?: \([^)]*\))?/);
      if (dm) end += dm[0].length;
      text = text.slice(0, end) + `, ${note}` + text.slice(end);
    }
  }
  return { text, st };
}

function firstKind(p, r) {
  if (!isPoly(p)) return 'stitch';
  if (r === 0) return p.poly.first;
  if (r === 1) return 'SC';
  const x = roundStart(p, r);
  if (polyPos(p, r, x).corner) return 'chain';
  const s = sideLen(p, r), { side, j } = polyPos(p, r, x);
  if (isPairAt(p, r, side, j) || (j > 0 && isPairAt(p, r, side, j - 1) && j - 1 === s - 2)) return 'DC';
  const t = token(p, r, x);
  return t.k || (t.t.includes('FPDC') ? 'FPDC' : 'DC');
}

const POLY_END_CH = '. Skip the next ST (the SS from the end of last round) and join with a SS in the back loop of the first chain made in this round, using color {next}.';
export function rowBody(p, r) {
  if (isPoly(p)) return polyBody(p, r);
  const W = p.wording, round = p.mode === 'round';
  const toks = rowTokens(p, r);
  const { pre, size, count } = p.repeat;
  const first = toks[0];
  if (first.k && toks.every(t => t.k === first.k)) {
    const until = round ? ' around' : (p.border ? ' until there is only one stitch left' : '');
    if (first.k === 'SC') return `1 SC into the back loop of each stitch${until}`;
    if (first.k === 'DC') return `1 DC into each stitch, always into the front loop of the stitch one row down${until}`;
    return `1 FPDC around each DC from two rows down${until}`;
  }
  const preT = toks.slice(0, pre);
  const postT = toks.slice(pre + size * count);
  const reps = [];
  for (let k = 0; k < count; k++) reps.push(toks.slice(pre + k * size, pre + (k + 1) * size));
  const key = t => merge(t).join(', ');
  const groups = [];
  for (const rep of reps) {
    const kk = key(rep);
    const g = groups[groups.length - 1];
    if (g && g.key === kk) g.n++; else groups.push({ key: kk, toks: rep, n: 1 });
  }
  const sizes = fmtSizes(p.sizes);
  const segs = []; // {plain: toks} | {br: text, times}
  const pushPlain = t => {
    const last = segs[segs.length - 1];
    if (last && last.plain) last.plain.push(...t); else segs.push({ plain: [...t] });
  };
  pushPlain(preT);
  if (groups.length === 1 && size > 0) {
    const times = sizes || (round ? String(count) : W.asNeeded);
    segs.push({ br: groups[0].key, times });
  } else {
    for (const g of groups) {
      if (g.n > 1) segs.push({ br: g.key, times: String(g.n) });
      else pushPlain(g.toks);
    }
  }
  pushPlain(postT);
  const parts = [];
  for (const s of segs) {
    if (s.plain) parts.push(...merge(s.plain));
    else parts.push(`[${s.br}] x ${s.times}`);
  }
  return parts.join(', ');
}

function strictlyAlternating(p) {
  if (p.h < 2) return false;
  const a = p.rowYarn[0], b = p.rowYarn[1];
  if (a === b) return false;
  return p.rowYarn.every((y, r) => y === (r % 2 ? b : a));
}

function letter(p, r) {
  const y = p.yarns[p.rowYarn[r]];
  return y ? y.letter : '?';
}

// Build the full list of written rows.
export function writtenRows(p) {
  const W = p.wording, round = p.mode === 'round';
  const poly = isPoly(p);
  const word = round ? (W.roundWord || 'Round') : 'Row';
  const words = round ? 'rounds' : 'rows';
  const plural = word === 'Rnd.' ? 'Rnds.' : word + 's';
  const alt = strictlyAlternating(p);
  const bodies = [], keys = [];
  for (let r = 0; r < p.h; r++) {
    const b = rowBody(p, r);
    bodies.push(b);
    keys.push(p.rowYarn[r] + '|' + b);
  }
  const busy = r => (p.notes[r] && p.notes[r].trim()) || p.overrides[r];
  const firstSeen = new Map();
  const out = [];
  let r = 0;
  while (r < p.h) {
    // A long stretch that repeats an earlier pair of rows?
    if (r + 3 < p.h && !busy(r) && !busy(r + 1)) {
      let a = -1;
      for (let q = 0; q + 1 < r; q++) if (keys[q] === keys[r] && keys[q + 1] === keys[r + 1]) { a = q; break; }
      if (a >= 0) {
        let j = r + 1;
        while (j + 1 < p.h && keys[j + 1] === keys[j - 1] && !busy(j + 1)) j++;
        let len = j - r + 1;
        if (len % 2) len--;
        if (len >= 4) {
          const end = r + len - 1;
          const text = `${plural} ${r + 1}–${end + 1}. Repeat ${words} ${a + 1}–${a + 2} (${len / 2} times).`;
          out.push({ r, r2: end, label: `${plural} ${r + 1}–${end + 1}`, text, generated: text, group: true });
          r = end + 1;
          continue;
        }
      }
    }
    const n = r + 1;
    let gen;
    if (firstSeen.has(keys[r]) && !busy(r)) {
      gen = `${word} ${n}. Repeat ${round ? 'round' : 'row'} ${firstSeen.get(keys[r]) + 1}.`;
    } else {
      let col = '';
      const L = letter(p, r);
      if (W.colorEveryRow || !alt) col = `Color ${L}`;
      if (alt && r < 2) col = `Color ${L}, here and in all ${r === 0 ? 'odd' : 'even'} number ${words}`;
      const lead = col ? `${col}: ` : '';
      const stitches = poly ? roundCount(p, r) - (r > 0 ? p.poly.n : 0) - (droppedSlot(p, r) >= 0 ? 1 : 0) : p.w + (p.border && !round ? 2 : 0);
      const count = W.stitchCount ? ` (${stitches} ST)` : '';
      let body = bodies[r];
      const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
      if (poly) {
        const nextL = r + 1 < p.h ? letter(p, r + 1) : L;
        let end = r === p.h - 1 ? '. Join with a SS in the first stitch of the round. Fasten off and weave in the ends.'
          : r === 0 ? `. Skip the chains and join with a SS using color {next} in the back loop of the first ${p.poly.first} of the round. Pull the magic loop tight.`
          : joinKind(p, r) === 'ch' ? (W.roundEndCh || POLY_END_CH) : W.roundEnd;
        end = end.replace(/\{next\}/g, nextL).replace(/\{first\}/g, firstKind(p, r));
        if (r === 0) gen = `${word} ${n}. ${lead}${lead ? body : cap(body)}${end}${count}`;
        else {
          const start = lead ? W.roundStart : cap(W.roundStart);
          gen = `${word} ${n}. ${lead}${start}, ${body}${end}${count}`;
        }
      } else if (round) {
        const start = lead ? W.roundStart : W.roundStart.charAt(0).toUpperCase() + W.roundStart.slice(1);
        gen = `${word} ${n}. ${lead}${start}, ${body}${W.roundEnd}${count}`;
      } else if (p.border) {
        const begin = lead ? W.begin : W.begin.charAt(0).toUpperCase() + W.begin.slice(1);
        gen = `${word} ${n}. ${lead}${begin}, ${body}${W.end}${count}`;
      } else {
        if (!lead) body = body.charAt(0).toUpperCase() + body.slice(1);
        gen = `${word} ${n}. ${lead}${body}.${count}`;
      }
      if (!firstSeen.has(keys[r])) firstSeen.set(keys[r], r);
    }
    const ov = p.overrides[r];
    out.push({
      r, r2: r, label: `${word} ${n}`,
      generated: gen,
      text: ov ? ov.text : gen,
      overridden: !!ov,
      stale: !!ov && ov.sig !== gen,
      note: (p.notes[r] || '').trim(),
    });
    r++;
  }
  return out;
}

const SHAPES = { 3: 'a triangle', 4: 'a square', 5: 'a pentagon', 6: 'a hexagon (star)', 8: 'an octagon' };
export function summary(p) {
  if (isPoly(p)) {
    const { n, s1, chains, first } = p.poly;
    const last = roundCount(p, p.h - 1) - n;
    return [
      `Worked in the round from the centre: ${SHAPES[n] || `a ${n}-sided shape`}. Round 1 is ${n * (s1 + 1)} ${first} into a magic loop; after that every side grows by 2 stitches each round, with ${chains} CH in each corner.`,
      `The chart shows ${p.h} rounds; the last one has ${last} stitches and ${n} corner spaces.`,
    ];
  }
  const round = p.mode === 'round';
  const { pre, size, count } = p.repeat;
  const extra = p.w - size * count + (p.border && !round ? 2 : 0);
  const lines = [];
  if (round) lines.push(`Worked in the round over a multiple of ${size} stitches${extra ? ` + ${extra}` : ''}.`);
  else {
    const bits = [];
    if (p.w - size * count) bits.push(`${p.w - size * count} extra stitch${p.w - size * count > 1 ? 'es' : ''}`);
    if (p.border) bits.push('2 border stitches');
    lines.push(`Worked over a multiple of ${size} stitches${extra ? ` + ${extra}` : ''}${bits.length ? ` (${bits.join(' + ')})` : ''}.`);
  }
  lines.push(`The chart shows ${count} repeat${count > 1 ? 's' : ''}: ${p.w + (p.border && !round ? 2 : 0)} stitches and ${p.h} ${round ? 'rounds' : 'rows'}.`);
  const sz = fmtSizes(p.sizes);
  if (sz) lines.push(`Repeats per size: ${sz}.`);
  lines.push(...lengthPlan(p));
  return lines;
}

export function toPlainText(p) {
  const rows = writtenRows(p);
  const lines = [p.name, '', ...summary(p), ''];
  for (const w of rows) {
    lines.push(w.text);
    if (w.note) lines.push(w.note);
  }
  return lines.join('\n');
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function rowHTML(text) {
  // bold the "Row 5." label, like her patterns
  const m = text.match(/^((?:Rows?|Rounds?|Rnds?\.) [\d–]+\.)(.*)$/s);
  return m ? `<b>${esc(m[1])}</b>${esc(m[2])}` : esc(text);
}

export function toHTML(p) {
  const rows = writtenRows(p);
  let h = '';
  for (const w of rows) {
    h += `<p>${rowHTML(w.text)}</p>`;
    if (w.note) h += `<p><i>${esc(w.note)}</i></p>`;
  }
  return h;
}

// ---------------- proofreading her own rows ----------------
// Count the stitches a written row asks for. Brackets "[…] x 3" are
// multiplied out; notes in round brackets are skipped. Tolerant on purpose:
// her text and the chart's text go through the same counter and are compared.
export function tally(text) {
  let t = ' ' + String(text).replace(/×/g, 'x') + ' ';
  t = t.replace(/\b(\d+)\s*(st|stitches|sts)\)/gi, ')');               // "(88 st)" counts
  for (let g = 0; g < 6; g++) t = t.replace(/[\[(]([^\[\]()]*)[\])]\s*x\s*(\d+)(\s*times)?/gi, (m, a, n) => Array(+n).fill(a).join(', '));
  for (let g = 0; g < 3; g++) t = t.replace(/\([^()]*\)/g, '');           // notes
  const c = { SC: 0, DC: 0, FPDC: 0, CH: 0 };
  t.replace(/\b(\d+)\s*(FPDC|DC|SC|CH)\b/gi, (m, n, k) => { c[k.toUpperCase()] += +n; return m; });
  t.replace(/\b(FPDC|DC)\s*[23]\s*tog\b/gi, (m, k) => { c[k.toUpperCase()] += 1; return m; });
  return c;
}
const NAMES = { SC: 'SC', DC: 'DC', FPDC: 'FPDC', CH: 'CH' };
// Her edited rows, checked against the chart.
export function proofread(p) {
  const out = [];
  if (!p.overrides || !Object.keys(p.overrides).length) return out;
  for (const w of writtenRows(p)) {
    if (!w.overridden) continue;
    const a = tally(w.text), b = tally(w.generated);
    const diff = Object.keys(NAMES).filter(k => a[k] !== b[k]);
    const words = !Object.keys(NAMES).some(k => a[k]); // her own words, no stitch counts to compare
    if (words) {
      if (w.stale) out.push({ r: w.r, x: -1, level: 'note', kind: 'textstale', msg: `You wrote ${w.label} in your own words, and the chart has changed since. Read it once more against the chart.` });
    } else if (diff.length) out.push({
      r: w.r, x: -1, level: 'note', kind: 'text',
      msg: `${w.label} as you wrote it has ${diff.map(k => `${a[k]} ${NAMES[k]}`).join(', ')} where the chart has ${diff.map(k => `${b[k]} ${NAMES[k]}`).join(', ')}.`,
    });
    else if (w.stale) out.push({
      r: w.r, x: -1, level: 'note', kind: 'textstale',
      msg: `You wrote ${w.label} before the chart changed. The stitch counts still match, so it is probably fine — read it once more.`,
    });
  }
  return out;
}
