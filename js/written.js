// Lykkja — written instructions, in Tinna's own pattern wording.
import { SC, X, L1, L2, R1, R2, T2, T3, get, legInfo, isPoly, sideLen, polyIndex, count as roundCount } from './model.js';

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
  let run = null, n = 0;
  const flush = () => { if (run) out.push(`${n} ${run}`); run = null; n = 0; };
  for (const tk of tokens) {
    if (tk.k) {
      if (tk.k === run) n++;
      else { flush(); run = tk.k; n = 1; }
    } else { flush(); out.push(tk.t); }
  }
  flush();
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
  const a = Math.max(r === 1 ? 1 : 0, Math.min(p.poly.startBefore, s));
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
  const side = k => Array.from({ length: s }, (_, j) => token(p, r, polyIndex(p, r, k, j)));
  const s0 = side(0);
  const firstPart = s0.slice(s - a), lastPart = s0.slice(0, s - a);
  const groups = [];
  for (let k = 1; k < n; k++) {
    const t = side(k), kk = merge(t).join(', ');
    const g = groups[groups.length - 1];
    if (g && g.key === kk) g.n++; else groups.push({ key: kk, n: 1 });
  }
  const parts = [...merge(firstPart), CH];
  for (const g of groups) {
    if (g.n > 1) parts.push(`[${g.key ? g.key + ', ' : ''}${CH}] x ${g.n}`);
    else { if (g.key) parts.push(g.key); parts.push(CH); }
  }
  parts.push(...merge(lastPart));
  return parts.join(', ');
}

function firstKind(p, r) {
  if (!isPoly(p)) return 'stitch';
  if (r === 0) return p.poly.first;
  if (r === 1) return 'SC';
  const s = sideLen(p, r), a = Math.min(p.poly.startBefore, s);
  if (a === 0) return 'chain';
  const t = token(p, r, polyIndex(p, r, 0, s - a));
  return t.k || (t.t.includes('FPDC') ? 'FPDC' : 'DC');
}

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
      const stitches = poly ? roundCount(p, r) - (r > 0 ? p.poly.n : 0) : p.w + (p.border && !round ? 2 : 0);
      const count = W.stitchCount ? ` (${stitches} ST)` : '';
      let body = bodies[r];
      const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
      if (poly) {
        const nextL = r + 1 < p.h ? letter(p, r + 1) : L;
        let end = r === p.h - 1 ? '. Join with a SS in the first stitch of the round. Fasten off and weave in the ends.'
          : r === 0 ? `. Skip the chains and join with a SS using color {next} in the back loop of the first ${p.poly.first} of the round. Pull the magic loop tight.`
          : W.roundEnd;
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
