// Tinna — the Lens and the Sketchbook.
// Point the phone at something and see it live as crocheted fabric, in her two
// yarns. Press the shutter: the moment becomes a seed. Circle the thing with a
// finger to cut it out, try styles and layouts, keep it in the sketchbook, and
// send the sketchbook to the computer as a seed pack.
import * as S from './seed.js?v=5';
import { build } from './photo.js';
import * as M from './model.js';
import { loadImage } from './image.js';
import { initLink } from './link.js?v=3';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
// the fabric fills the stage, so the picture is cut to the stage's shape
let ASP = 4 / 5;
const STILL_W = 480;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------- the sketchbook, kept in this browser ----------------
const DB = 'tinna-seeds', ST = 'seeds';
let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(ST, { keyPath: 'id' });
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(ST, mode), out = fn(t.objectStore(ST));
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = t.onabort = () => rej(t.error || new Error('not saved'));
  });
}
export const seeds = {
  all: async () => ((await tx('readonly', s => s.getAll())) || []).sort((a, b) => b.t - a.t),
  put: rec => tx('readwrite', s => s.put(rec)),
  del: id => tx('readwrite', s => s.delete(id)),
};

// ---------------- drawing fabric ----------------
const sprites = new Map();
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
  return `rgb(${c.map(v => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f))).join(',')})`;
}
function sprite(hex, cw, ch) {
  const k = `${hex}|${cw}|${ch}`;
  if (sprites.has(k)) return sprites.get(k);
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  if (cw < 5) { g.fillStyle = hex; g.fillRect(0, 0, cw, ch); }
  else {
    const gr = g.createLinearGradient(0, 0, 0, ch);
    gr.addColorStop(0, shade(hex, 0.16)); gr.addColorStop(0.45, hex); gr.addColorStop(1, shade(hex, -0.2));
    g.fillStyle = gr;
    const m = Math.max(0.5, cw * 0.06), rr = Math.min(cw, ch) * 0.32;
    g.beginPath(); g.roundRect(m, m, cw - 2 * m, ch - 2 * m, rr); g.fill();
    // the little V of a stitch
    if (cw >= 9) {
      g.strokeStyle = shade(hex, -0.14); g.lineWidth = Math.max(1, cw * 0.07);
      g.beginPath(); g.moveTo(cw * 0.3, ch * 0.32); g.lineTo(cw * 0.5, ch * 0.62); g.lineTo(cw * 0.7, ch * 0.32); g.stroke();
    }
  }
  if (sprites.size > 40) sprites.clear();
  sprites.set(k, c);
  return c;
}
// want: 1 = pattern colour, row 0 = the bottom; fits inside boxW × boxH css px
export function drawFabric(cv, want, w, h, cols, boxW, boxH, gauge) {
  const g = gauge || { st: 20, rows: 20 }, ratio = g.st / g.rows;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.max(1, Math.floor(Math.min(boxW / w, boxH / (h * ratio)) * dpr)), ch = Math.max(1, Math.round(cw * ratio));
  if (cv.width !== w * cw || cv.height !== h * ch) { cv.width = w * cw; cv.height = h * ch; }
  cv.style.width = `${w * cw / dpr}px`; cv.style.height = `${h * ch / dpr}px`;
  const x = cv.getContext('2d');
  x.fillStyle = shade(cols[0], -0.35); x.fillRect(0, 0, cv.width, cv.height);
  const sp = [sprite(cols[0], cw, ch), sprite(cols[1], cw, ch)];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) x.drawImage(sp[want[r * w + c] ? 1 : 0], c * cw, (h - 1 - r) * ch);
}

// ---------------- the Lens ----------------
export function initLens({ getP, toast, make }) {
  const dlg = $('#dlgLens'), stage = $('#lnStage'), fab = $('#lnFabric'), video = $('#lnVideo'), still = $('#lnStill');
  const small = document.createElement('canvas'), sg = small.getContext('2d', { willReadFrequently: true });
  const T = {
    view: 'live', w: 40, styleId: 'natural', layout: 'whole', colours: 'mine', swap: false,
    prevD: null, bg: null, fg: null, res: null,
    seed: null,           // { id, t, name, photo, lasso } while a seed is open
    drawing: null, stream: null, raf: 0, last: 0,
    mode: localStorage.getItem('lykkja.lens.mode') || 'things', seen: [], scanT: 0, torch: false,
  };
  const gauge = () => getP()?.gauge || { st: 20, rows: 20 };
  const mine = () => { const p = getP(); return [p?.yarns?.[0]?.hex || '#f4efe6', p?.yarns?.[1]?.hex || '#1aa6b7']; };

  // chips
  // Bauhaus is left out of the Lens (an idea kept with it still opens as it was)
  $('#lnStyles').innerHTML = S.STYLES.filter(s => s.id !== 'bauhaus').map(s => `<button data-v="${s.id}" title="${s.note}"><canvas class="ln-mini"></canvas><span>${s.name}</span></button>`).join('');
  $('#lnLayouts').innerHTML = S.LAYOUTS.map(s => `<button data-v="${s.id}"><canvas class="ln-mini"></canvas><span>${s.name}</span></button>`).join('');
  // each choice shows this picture made that way, so she can see before she taps
  let miniT = 0;
  function minis(force) {
    if (!T.mask || (!force && performance.now() - miniT < 700)) return;
    miniT = performance.now();
    const { mask, gw, gh } = T.mask, c = cols();
    const one = (cv, d) => {
      cv.width = d.w; cv.height = d.h;
      const g = cv.getContext('2d'), im = g.createImageData(d.w, d.h);
      const rgb = c.map(h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; });
      for (let i = 0; i < d.w * d.h; i++) { const k = rgb[d.want[i] ? 1 : 0]; im.data.set([k[0], k[1], k[2], 255], i * 4); }
      g.putImageData(im, 0, 0);
    };
    $$('#lnStyles button').forEach(b => one(b.querySelector('canvas'), S.design(mask, gw, gh, { styleId: b.dataset.v, layout: T.layout })));
    $$('#lnLayouts button').forEach(b => one(b.querySelector('canvas'), S.design(mask, gw, gh, { styleId: T.styleId, layout: b.dataset.v })));
  }
  function chips() {
    $$('#lnStyles button').forEach(b => b.classList.toggle('on', b.dataset.v === T.styleId));
    $$('#lnLayouts button').forEach(b => b.classList.toggle('on', b.dataset.v === T.layout));
    $$('#lnCol button').forEach(b => b.classList.toggle('on', b.dataset.v === T.colours));
    $('#lnWv').textContent = T.w;
  }
  $('#lnStyles').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { T.styleId = b.dataset.v; chips(); redraw(); } });
  $('#lnLayouts').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { T.layout = b.dataset.v; chips(); redraw(); } });
  $$('#lnCol button').forEach(b => b.onclick = () => { T.colours = b.dataset.v; chips(); redraw(); });
  $('#lnSwap').onclick = () => { T.swap = !T.swap; redraw(); };

  // a word the first time she sees each part of the Lens
  const COACH = {
    live: 'Point at one thing on a plain background: a leaf, a key, a cup. The picture shows it as crochet. Press the round button to keep it.',
    crochet: 'For a piece you have made: lay it flat on a plain table with the rows level, and press the round button. Then check the stitches it found and read the pattern.',
    charts: 'Lay the chart flat in good light and fit all of it inside the frame. When the squares are found, the Lens takes the picture by itself.',
    book: `${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} an idea to change it. The ⋯ button on each one makes the pattern straight away, renames it or deletes it.`,
    seed: 'Try the looks and layouts underneath. Circle it picks out just one thing. Keep saves the idea in your sketchbook; Make the pattern opens it as a chart.',
  };
  function coach(v) {
    const k = `lykkja.lens.${v}`;
    if (!COACH[v] || localStorage.getItem(k)) { $('#lnCoach').hidden = true; return; }
    $('#lnCoachText').textContent = COACH[v]; $('#lnCoach').hidden = false; $('#lnCoach').dataset.k = k;
  }
  $('#lnCoachOk').onclick = () => { localStorage.setItem($('#lnCoach').dataset.k, '1'); $('#lnCoach').hidden = true; };
  const stepW = k => { T.w = Math.max(16, Math.min(100, T.w + k)); T.prevD = null; chips(); redraw(); };
  $('#lnWm').onclick = () => stepW(-4); $('#lnWp').onclick = () => stepW(4);

  // swipe sideways on the fabric to change the layout
  let sw = null;
  fab.addEventListener('pointerdown', e => { sw = { x: e.clientX, y: e.clientY }; });
  fab.addEventListener('pointerup', e => {
    if (!sw) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y; sw = null;
    if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return;
    const ids = S.LAYOUTS.map(l => l.id), i = ids.indexOf(T.layout);
    T.layout = ids[(i + (dx < 0 ? 1 : ids.length - 1)) % ids.length];
    chips(); redraw(); toast(S.LAYOUTS.find(l => l.id === T.layout).name, 900);
  });

  // ----- turning a picture into fabric
  function grab(src, sw0, sh0, rect) {
    const gw = T.w, gh = S.gridHeight(gw, ASP, gauge());
    small.width = gw * 3; small.height = gh * 3;
    let cw = sw0, ch = sh0;
    if (sw0 / sh0 > ASP) cw = sh0 * ASP; else ch = sw0 / ASP;
    const [rx, ry, rw, rh] = rect || [(sw0 - cw) / 2, (sh0 - ch) / 2, cw, ch];
    sg.fillStyle = '#000'; sg.fillRect(0, 0, small.width, small.height);
    sg.drawImage(src, rx, ry, rw, rh, 0, 0, small.width, small.height);
    return { img: sg.getImageData(0, 0, small.width, small.height), gw, gh };
  }
  function compute(src, sw0, sh0, lasso, steady, rect) {
    const { img, gw, gh } = grab(src, sw0, sh0, rect);
    const sub = S.subject(S.cells(img, gw, gh), lasso, steady ? T.prevD : null);
    T.prevD = steady ? sub.d : null;
    // the photo's colours move slowly in the live view, so they don't flicker
    const mix = (a, b) => a && steady ? a.map((v, k) => v * 0.8 + b[k] * 0.2) : b.slice();
    T.bg = mix(T.bg, sub.bg); T.fg = mix(T.fg, sub.fg);
    const d = S.design(sub.mask, gw, gh, { styleId: T.styleId, layout: T.layout });
    const cr = S.crochetable(d.want, d.w, d.h);
    T.res = { d, cr, empty: !sub.mask.some(v => v) };
    T.mask = { mask: sub.mask, gw, gh };
    paint();
    minis(!steady);
  }
  function cols() {
    const c = T.colours === 'photo' && T.bg ? S.pickColours(T.bg, T.fg) : mine();
    return T.swap ? [c[1], c[0]] : c;
  }
  function liveAsp() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (w > 0 && h > 0) ASP = Math.max(0.45, Math.min(1.4, (w - 8) / (h - 8)));
    T.prevD = null;
  }
  // the picture, big (only while she circles the thing): its own shape, as
  // large as the stage allows
  function fitBig() {
    const ins = $('#lnInset');
    if (!stage.classList.contains('photo-big')) { ins.style.width = ins.style.height = ''; return; }
    const w = Math.min(stage.clientWidth, stage.clientHeight * still.width / still.height);
    ins.style.width = `${w}px`; ins.style.height = `${w * still.height / still.width}px`;
  }
  function paint() {
    fitBig();
    if (!T.res) return;
    const big = !stage.classList.contains('photo-big');
    const box = big ? { width: stage.clientWidth, height: stage.clientHeight } : { width: stage.clientWidth * 0.3, height: stage.clientHeight * 0.3 };
    const { d, cr } = T.res;
    drawFabric(fab, cr.want, d.w, cr.h, cols(), box.width - 8, box.height - 8, gauge());
    $('#lnInfo').textContent = T.res.empty ? 'Nothing stands out yet: try one thing on a plain surface'
      : `${d.w} st × ${cr.h} rows${d.rep ? ` · ${d.rep}-st repeat` : ''}`;
  }
  function redraw() {
    if (T.view === 'seed') seedRun();
    else if (T.view === 'live' && video.readyState >= 2) compute(video, video.videoWidth, video.videoHeight, null, false);
  }

  // ----- the camera
  async function camOn() {
    if (T.stream || T.view !== 'live' || !dlg.open) return;
    $('#lnNoCam').hidden = true;
    if (!navigator.mediaDevices?.getUserMedia) { $('#lnNoCam').hidden = false; return; }
    try {
      // sharper frames for reading charts; things are made small anyway
      T.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
      if (T.view !== 'live' || !dlg.open) { camOff(); return; }
      video.srcObject = T.stream; await video.play().catch(() => {});
      T.prevD = null; T.bg = T.fg = null;
      const track = T.stream.getVideoTracks()[0], caps = track.getCapabilities?.() || {};
      if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      $('#lnTorch').hidden = !caps.torch; T.torch = false; $('#lnTorch').classList.remove('on');
      loop();
    } catch { T.stream = null; $('#lnNoCam').hidden = false; }
  }
  function camOff() {
    cancelAnimationFrame(T.raf); T.raf = 0; clearTimeout(T.scanT); T.scanT = 0;
    if (T.stream) T.stream.getTracks().forEach(t => t.stop());
    T.stream = null; video.srcObject = null;
  }
  function loop(now = 0) {
    T.raf = requestAnimationFrame(loop);
    if (now - T.last < 70 || video.readyState < 2 || !video.videoWidth) return;
    T.last = now;
    if (T.mode === 'charts') { if (!T.scanT) T.scanT = setTimeout(scan, 0); return; }
    if (T.mode === 'crochet') { if (!T.scanT) T.scanT = setTimeout(trace, 0); return; }
    compute(video, video.videoWidth, video.videoHeight, null, true);
  }

  // ----- charts: the camera itself, a frame to fill, and the grid it finds
  const guide = $('#lnGuide'), crop = document.createElement('canvas');
  // where the video is on the stage: all of what the camera sees, so a wide
  // chart can be read without going far away
  function videoBox() {
    const sw = stage.clientWidth, sh = stage.clientHeight, vw = video.videoWidth || 3, vh = video.videoHeight || 4;
    const k = Math.min(sw / vw, sh / vh);
    return { k, ox: (sw - vw * k) / 2, oy: (sh - vh * k) / 2, sw, sh, vw: vw * k, vh: vh * k };
  }
  // the frame she fills: the camera's picture, a little in from its edges
  function frameRect() {
    const B = videoBox(), m = Math.round(Math.min(B.vw, B.vh) * 0.04);
    return { x: B.ox + m, y: B.oy + m, w: B.vw - 2 * m, h: B.vh - 2 * m };
  }
  function drawGuide(found) {
    const dpr = devicePixelRatio || 1, sw = stage.clientWidth, sh = stage.clientHeight;
    if (guide.width !== Math.round(sw * dpr)) { guide.width = Math.round(sw * dpr); guide.height = Math.round(sh * dpr); }
    const g = guide.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, sw, sh);
    const R = frameRect(), c = 22;
    // the grid it found, over the chart
    if (found) {
      g.strokeStyle = 'rgba(55,198,192,.9)'; g.lineWidth = 1.5;
      const P = found.pts;
      for (const row of P) { g.beginPath(); row.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      for (let i = 0; i < P[0].length; i++) { g.beginPath(); P.forEach((row, j) => j ? g.lineTo(row[i][0], row[i][1]) : g.moveTo(row[i][0], row[i][1])); g.stroke(); }
    }
    // corner marks
    g.strokeStyle = found ? '#37c6c0' : 'rgba(255,255,255,.9)'; g.lineWidth = 4; g.lineCap = 'round';
    g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 6;
    for (const [x, y, dx, dy] of [[R.x, R.y, 1, 1], [R.x + R.w, R.y, -1, 1], [R.x, R.y + R.h, 1, -1], [R.x + R.w, R.y + R.h, -1, -1]]) {
      g.beginPath(); g.moveTo(x + dx * c, y); g.lineTo(x, y); g.lineTo(x, y + dy * c); g.stroke();
    }
    g.shadowBlur = 0;
  }
  // read what is inside the frame; the same grid three times in a row is a
  // steady picture, and it is taken by itself
  function grabFrame(maxW) {
    const B = videoBox(), R = frameRect();
    const vx = (R.x - B.ox) / B.k, vy = (R.y - B.oy) / B.k, vw = R.w / B.k, vh = R.h / B.k;
    const x0 = Math.max(0, vx), y0 = Math.max(0, vy), x1 = Math.min(video.videoWidth, vx + vw), y1 = Math.min(video.videoHeight, vy + vh);
    const s = Math.min(1, maxW / Math.max(x1 - x0, y1 - y0));
    crop.width = Math.round((x1 - x0) * s); crop.height = Math.round((y1 - y0) * s);
    const g = crop.getContext('2d', { willReadFrequently: true });
    g.drawImage(video, x0, y0, x1 - x0, y1 - y0, 0, 0, crop.width, crop.height);
    return { g, x0, y0, s, B };
  }
  function scan() {
    T.scanT = 0;
    if (T.mode !== 'charts' || T.view !== 'live' || !T.stream || video.readyState < 2) return;
    const t0 = performance.now();
    const fr = grabFrame(1000);
    let ch = null;
    try { ch = S.readAnyChart(fr.g.getImageData(0, 0, crop.width, crop.height)); } catch { ch = null; }
    let found = null, cut = false, far = false;
    if (ch && ch.corners) {
      // does the grid run off the frame? (then it is only part of the chart)
      const { P, f } = ch.corners, all = P.flat(), cw = crop.width * f, chh = crop.height * f;
      const sx = (P[0][P[0].length - 1][0] - P[0][0][0]) / (P[0].length - 1), sy = (P[P.length - 1][0][1] - P[0][0][1]) / (P.length - 1);
      const minX = Math.min(...all.map(q => q[0])), maxX = Math.max(...all.map(q => q[0]));
      const minY = Math.min(...all.map(q => q[1])), maxY = Math.max(...all.map(q => q[1]));
      cut = minX < sx * 0.4 || maxX > cw - sx * 0.4 || minY < sy * 0.4 || maxY > chh - sy * 0.4;
      // small in the frame: read better from closer
      far = (maxX - minX) < cw * 0.5 && (maxY - minY) < chh * 0.5;
    }
    if (ch && ch.corners) {
      // the grid's corners, from the small picture back onto the stage
      const { P, f } = ch.corners, B = fr.B;
      found = { pts: P.map(row => row.map(([x, y]) => [(x / f / fr.s + fr.x0) * B.k + B.ox, (y / f / fr.s + fr.y0) * B.k + B.oy])) };
    }
    drawGuide(found);
    const key = ch && !cut && !far ? `${ch.w}x${ch.h}` : '';
    T.seen.push(key); if (T.seen.length > 3) T.seen.shift();
    const steady = key && T.seen.length === 3 && T.seen.every(k => k === key);
    $('#lnFound').textContent = !ch ? 'Fit the whole chart inside the frame, flat and in good light'
      : cut ? 'Move back a little: the chart goes past the frame'
      : far ? 'Come closer, or press the round button to read it from here'
      : steady ? 'Got it' : `Found ${ch.w} × ${ch.h} squares. Hold still…`;
    $('#lnFound').classList.toggle('ok', !!ch && !cut && !far);
    if (steady) { takeChart(ch); return; }
    // read again soon (more slowly on a slow phone)
    T.scanT = setTimeout(scan, Math.max(120, (performance.now() - t0) * 1.5));
  }
  // ----- crochet: a photo of her own work, read stitch by stitch
  // the live view traces the piece's outline, so she can see it is found
  function trace() {
    T.scanT = 0;
    if (T.mode !== 'crochet' || T.view !== 'live' || !T.stream || video.readyState < 2) return;
    const t0 = performance.now(), fr = grabFrame(360);
    let pc = null; try { pc = S.findPiece(fr.g.getImageData(0, 0, crop.width, crop.height)); } catch { pc = null; }
    drawGuide(null);
    const B = fr.B, g = guide.getContext('2d');
    if (pc && pc.found) {
      const P = pc.quad.map(([x, y]) => [(x / fr.s + fr.x0) * B.k + B.ox, (y / fr.s + fr.y0) * B.k + B.oy]);
      g.strokeStyle = '#37c6c0'; g.lineWidth = 3; g.lineJoin = 'round';
      g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.stroke();
    }
    $('#lnFound').textContent = pc && pc.found ? 'Found it. Press the round button' : 'Lay your piece flat on a plain table, rows level, all of it in the frame';
    $('#lnFound').classList.toggle('ok', !!(pc && pc.found));
    T.scanT = setTimeout(trace, Math.max(250, (performance.now() - t0) * 2));
  }
  const fitCv = $('#lnFitCv');
  // a photo (any canvas or image) to the fitting screen
  function openFit(src, w0, h0) {
    const k = Math.min(1, 1800 / Math.max(w0, h0));
    const cv = document.createElement('canvas'); cv.width = Math.round(w0 * k); cv.height = Math.round(h0 * k);
    cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
    T.fit = { cv, im: null, quad: null, nc: 0, nr: 0, res: null };
    setView('fit');
    requestAnimationFrame(() => { autoFit(); drawFit(); });
  }
  function fitImage() {
    const F = T.fit;
    if (!F.im) F.im = F.cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, F.cv.width, F.cv.height);
    return F.im;
  }
  function autoFit() {
    const F = T.fit, g = gauge();
    let r = null; try { r = S.readFabric(fitImage(), { rowRatio: g.st / g.rows }); } catch { r = null; }
    if (r) { F.quad = r.quad; F.nc = r.nc; F.nr = r.nr; F.res = r; fitTip('Each dot should sit on a stitch. Hold the photo to look closer'); }
    else {
      const W = F.cv.width, H = F.cv.height;
      F.quad = [[W * 0.12, H * 0.12], [W * 0.88, H * 0.12], [W * 0.88, H * 0.88], [W * 0.12, H * 0.88]];
      F.nc = 20; F.nr = 20; refit();
      fitTip('Drag the four rings to the corners of your piece');
    }
    fitInfo();
  }
  function refit() {
    const F = T.fit;
    let r = null; try { r = S.readFabric(fitImage(), { quad: F.quad, nc: F.nc, nr: F.nr }); } catch { r = null; }
    F.res = r; fitInfo();
  }
  function fitInfo() {
    const F = T.fit, r = F.res;
    if (document.activeElement !== $('#lnNc')) $('#lnNc').value = F.nc;
    if (document.activeElement !== $('#lnNr')) $('#lnNr').value = F.nr;
    $('#lnInfo').textContent = !r ? 'Only one colour found here: is it a mosaic piece?'
      : `${r.w} st × ${r.h} rows` + (r.edges[0] + r.edges[1] ? ` · edge stitch${r.edges[0] + r.edges[1] > 1 ? 'es' : ''} left out` : '');
    $('#lnFitUse').disabled = !r;
  }
  const fitTip = (t) => { const el = $('#lnFitTip'); el.textContent = t || ''; };
  // the photo on the stage, cut to fit
  function fitBox() {
    const F = T.fit, sw = stage.clientWidth, sh = stage.clientHeight, k = Math.min(sw / F.cv.width, sh / F.cv.height);
    return { k, ox: (sw - F.cv.width * k) / 2, oy: (sh - F.cv.height * k) / 2, sw, sh };
  }
  // the photo, the grid and the dots; z = how much it is magnified (lines
  // and dots stay their screen size, so the stitches show around them)
  function fitScene(g, Bx, z, dragging) {
    const F = T.fit;
    g.drawImage(F.cv, Bx.ox, Bx.oy, F.cv.width * Bx.k, F.cv.height * Bx.k);
    const to = ([x, y]) => [Bx.ox + x * Bx.k, Bx.oy + y * Bx.k];
    const H = S.homography(F.quad), at = (u, v) => to(H(u, v));
    g.lineWidth = 1 / z; g.strokeStyle = 'rgba(255,255,255,.75)'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 2;
    const line = (f) => { g.beginPath(); for (let t = 0; t <= 1.0001; t += 0.05) { const [x, y] = f(t); t ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); };
    for (let c = 0; c <= F.nc; c++) line(t => at(c / F.nc, t));
    for (let r = 0; r <= F.nr; r++) line(t => at(t, r / F.nr));
    g.shadowBlur = 0;
    // a dot on each stitch, in the colour it was read as (not while dragging)
    const R = F.res;
    if (R && !dragging && R.nc === F.nc && R.nr === F.nr) {
      const [lef] = R.edges, cell = Math.hypot(...[0, 1].map(i => at(1 / F.nc, 0)[i] - at(0, 0)[i]));
      const dot = z > 1 ? Math.max(1.2, Math.min(5, cell * z * 0.13)) / z : Math.max(1.5, Math.min(6, cell * 0.22));
      for (let r = 0; r < F.nr; r++) for (let c = 0; c < R.w; c++) {
        const v = R.want[(F.nr - 1 - r) * R.w + c], [x, y] = at((c + lef + 0.5) / F.nc, (r + 0.5) / F.nr);
        g.fillStyle = R.cols[v]; g.strokeStyle = v ? '#fff' : '#111'; g.lineWidth = 1 / z;
        g.beginPath(); g.arc(x, y, dot, 0, 7); g.fill(); g.stroke();
      }
    }
    // the corners: rings on the photo, fine crosses in the magnifier
    F.quad.forEach((q, i) => {
      const [x, y] = to(q);
      if (z > 1) {
        const L = 9 / z; g.strokeStyle = '#37c6c0'; g.lineWidth = 2 / z;
        g.beginPath(); g.moveTo(x - L, y); g.lineTo(x + L, y); g.moveTo(x, y - L); g.lineTo(x, y + L); g.stroke();
        return;
      }
      const on = fdrag && fdrag.i === i;
      g.fillStyle = on ? 'rgba(55,198,192,.45)' : 'rgba(55,198,192,.25)'; g.strokeStyle = '#37c6c0'; g.lineWidth = 3;
      g.beginPath(); g.arc(x, y, on ? 18 : 14, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#37c6c0'; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill();
    });
  }
  function drawFit(dragging) {
    const F = T.fit; if (!F) return;
    const dpr = devicePixelRatio || 1, Bx = fitBox();
    if (fitCv.width !== Math.round(Bx.sw * dpr) || fitCv.height !== Math.round(Bx.sh * dpr)) { fitCv.width = Math.round(Bx.sw * dpr); fitCv.height = Math.round(Bx.sh * dpr); }
    const g = fitCv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Bx.sw, Bx.sh);
    fitScene(g, Bx, 1, dragging);
    // the magnifier: what is under the finger, three times bigger, a little
    // above it (below it near the top), so the finger never hides it
    if (loupe) {
      const z = 3.2, R = Math.min(78, Bx.sw * 0.21), [px, py] = loupe.at;
      const lx = clamp(loupe.fx, R + 6, Bx.sw - R - 6);
      let ly = loupe.fy - R - 54; if (ly < R + 6) ly = Math.min(Bx.sh - R - 6, loupe.fy + R + 54);
      g.save();
      g.beginPath(); g.arc(lx, ly, R, 0, 7); g.closePath();
      g.fillStyle = '#111'; g.fill(); g.clip();
      g.translate(lx - px * z, ly - py * z); g.scale(z, z);
      g.imageSmoothingQuality = 'high';
      fitScene(g, Bx, z, dragging);
      g.restore();
      g.lineWidth = 3; g.strokeStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 8;
      g.beginPath(); g.arc(lx, ly, R, 0, 7); g.stroke(); g.shadowBlur = 0;
    }
  }
  // a finger on the photo: on a corner it moves the corner (from a little
  // away, so it shows); anywhere else it looks closer
  let fdrag = null, loupe = null;
  const fitPt = e => { const r = fitCv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  fitCv.addEventListener('pointerdown', e => {
    const F = T.fit; if (!F) return;
    const Bx = fitBox(), [px, py] = fitPt(e);
    let best = -1, bd = e.pointerType === 'mouse' ? 26 : 46;
    F.quad.forEach(([x, y], i) => { const d = Math.hypot(Bx.ox + x * Bx.k - px, Bx.oy + y * Bx.k - py); if (d < bd) { bd = d; best = i; } });
    e.preventDefault(); try { fitCv.setPointerCapture(e.pointerId); } catch {}
    fitTip('');
    if (best >= 0) {
      const [qx, qy] = F.quad[best];
      fdrag = { i: best, dx: Bx.ox + qx * Bx.k - px, dy: Bx.oy + qy * Bx.k - py };
      loupe = { at: [Bx.ox + qx * Bx.k, Bx.oy + qy * Bx.k], fx: px, fy: py };
    } else loupe = { at: [px, py], fx: px, fy: py, look: true };
    drawFit(!!fdrag);
  });
  fitCv.addEventListener('pointermove', e => {
    const F = T.fit; if (!F) return;
    const Bx = fitBox(), [px, py] = fitPt(e);
    if (fdrag) {
      const x = (px + fdrag.dx - Bx.ox) / Bx.k, y = (py + fdrag.dy - Bx.oy) / Bx.k;
      F.quad[fdrag.i] = [clamp(x, 0, F.cv.width), clamp(y, 0, F.cv.height)];
      const [qx, qy] = F.quad[fdrag.i];
      loupe = { at: [Bx.ox + qx * Bx.k, Bx.oy + qy * Bx.k], fx: px, fy: py };
      drawFit(true);
    } else if (loupe) { loupe = { at: [px, py], fx: px, fy: py, look: true }; drawFit(); }
    else if (e.pointerType === 'mouse') {
      let near = false;
      F.quad.forEach(([x, y]) => { if (Math.hypot(Bx.ox + x * Bx.k - px, Bx.oy + y * Bx.k - py) < 26) near = true; });
      fitCv.style.cursor = near ? 'grab' : 'zoom-in';
    }
  });
  const fdone = () => {
    const moved = !!fdrag;
    fdrag = null; loupe = null;
    if (moved) refit();
    drawFit();
  };
  fitCv.addEventListener('pointerup', fdone); fitCv.addEventListener('pointercancel', fdone);
  // the counts: tap − / +, hold to run (the photo is read again on letting
  // go), or type the number
  const setCount = (k, v, read = true) => {
    const F = T.fit; if (!F) return;
    F[k] = clamp(Math.round(v) || F[k], 4, 200);
    fitTip('');
    if (read) { refit(); drawFit(); }
    else { $(k === 'nc' ? '#lnNc' : '#lnNr').value = F[k]; drawFit(true); }
  };
  for (const [id, k, d] of [['#lnNcM', 'nc', -1], ['#lnNcP', 'nc', 1], ['#lnNrM', 'nr', -1], ['#lnNrP', 'nr', 1]]) {
    const b = $(id); let tm = null, ran = false;
    const stop = () => { if (tm == null) return; clearTimeout(tm); tm = null; if (ran) setCount(k, T.fit[k]); };
    b.onpointerdown = e => {
      if (e.button) return;
      e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} ran = false;
      setCount(k, T.fit[k] + d, false);
      let n = 0;
      const go = () => { ran = true; n++; setCount(k, T.fit[k] + d, false); tm = setTimeout(go, n > 8 ? 45 : 110); };
      tm = setTimeout(go, 420);
    };
    b.onpointerup = () => { if (tm != null && !ran) { clearTimeout(tm); tm = null; setCount(k, T.fit[k]); } else stop(); };
    b.onpointercancel = stop; b.onlostpointercapture = stop;
    b.onclick = e => { if (e.detail === 0) setCount(k, T.fit[k] + d); };   // the keyboard
  }
  for (const [id, k] of [['#lnNc', 'nc'], ['#lnNr', 'nr']]) {
    const inp = $(id);
    inp.onfocus = () => inp.select();
    inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 3); };
    inp.onchange = () => { const v = parseInt(inp.value, 10); if (v >= 4) setCount(k, v); else inp.value = T.fit[k]; };
    inp.onkeydown = e => { if (e.key === 'Enter') inp.blur(); else if (e.key === 'Escape') { inp.value = T.fit[k]; inp.blur(); } };
  }
  $('#lnRefit').onclick = () => {
    const F = T.fit; if (!F) return;
    F.quad = null; autoFit(); drawFit();
    toast(F.res ? 'Found again from the photo' : 'Nothing found: drag the corners to your piece', 2000);
  };
  $('#lnTurn').onclick = () => {
    const F = T.fit, c = document.createElement('canvas'); c.width = F.cv.height; c.height = F.cv.width;
    const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(F.cv, 0, 0);
    T.fit = { cv: c, im: null, quad: null, nc: 0, nr: 0, res: null };
    autoFit(); drawFit();
  };
  $('#lnFitBack').onclick = () => setView('live');
  $('#lnFitUse').onclick = () => {
    const F = T.fit, r = F.res; if (!r) return;
    const chart = { ...chartSeed(r, F.cv), fabric: true };
    T.colours = 'photo';
    openSeed({ id: null, t: Date.now(), name: '', lasso: null, saved: false, chart });
  };
  addEventListener('resize', () => { if (dlg.open && T.view === 'fit') drawFit(); });

  function chartSeed(ch, cv) {
    const k2 = Math.min(1, 900 / Math.max(cv.width, cv.height));
    still.width = Math.round(cv.width * k2); still.height = Math.round(cv.height * k2);
    still.getContext('2d').drawImage(cv, 0, 0, still.width, still.height);
    return { w: ch.w, h: ch.h, bits: S.toBits(ch.want), cols: ch.cols, sections: ch.sections, repeat: S.findRepeat(ch.want, ch.w, ch.h, ch.cuts) };
  }
  // the picture itself: the sharpest frame there is, read once more at full size
  function takeChart(last) {
    clearTimeout(T.scanT); T.scanT = 0; T.seen = [];
    // the whole frame at full detail, searched close up (a small chart far off)
    const fr = grabFrame(2400);
    let ch = null;
    try { ch = S.readChartSmall(fr.g.getImageData(0, 0, crop.width, crop.height)); } catch { ch = null; }
    if (!ch && last) { ch = last; }
    if (!ch) {
      toast('No chart found yet. Come a little closer, and hold the phone flat over it', 2600);
      T.scanT = setTimeout(scan, 600); return;
    }
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(25);
    stage.classList.add('flash'); setTimeout(() => stage.classList.remove('flash'), 220);
    const chart = chartSeed(ch, crop);
    T.colours = 'photo';
    openSeed({ id: null, t: Date.now(), name: '', lasso: null, saved: false, chart });
  }
  function setMode(m) {
    T.mode = m; dlg.dataset.mode = m; localStorage.setItem('lykkja.lens.mode', m);
    $$('#lnMode button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    T.seen = []; clearTimeout(T.scanT); T.scanT = 0;
    $('#lnFound').textContent = ''; drawGuide(null);
    if (m === 'things') { T.prevD = null; liveAsp(); }
    if (T.view === 'live') coach(m === 'things' ? 'live' : m);
  }
  $$('#lnMode button').forEach(b => b.onclick = () => setMode(b.dataset.m));
  $('#lnTorch').onclick = () => {
    const track = T.stream?.getVideoTracks()[0]; if (!track) return;
    T.torch = !T.torch;
    track.applyConstraints({ advanced: [{ torch: T.torch }] }).catch(() => {});
    $('#lnTorch').classList.toggle('on', T.torch);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) camOff(); else if (dlg.open && T.view === 'live') camOn(); });

  // ----- views
  function setView(v) {
    T.view = v; dlg.dataset.view = v;
    stage.classList.remove('photo-big', 'drawing');
    if (v !== 'seed') dlg.classList.remove('chart');
    if (v !== 'live') $('#lnNoCam').hidden = true;
    const dc0 = $('#lnDraw'); dc0.getContext('2d').clearRect(0, 0, dc0.width, dc0.height);
    if (v === 'live') { T.seed = null; T.res = null; fab.width = 0; liveAsp(); camOn(); }
    else camOff();
    if (v === 'book') { renderBook(); link.look(); }
    chips(); countBook(); coach(v === 'live' && T.mode !== 'things' ? T.mode : v);
    if (v === 'live') { dlg.dataset.mode = T.mode; $$('#lnMode button').forEach(b => b.classList.toggle('on', b.dataset.m === T.mode)); T.seen = []; drawGuide(null); $('#lnFound').textContent = ''; }
  }
  $('#lnClose').onclick = () => dlg.close();
  dlg.addEventListener('close', () => { camOff(); });
  $('#lnToBook').onclick = () => setView('book');
  $('#lnToLens').onclick = () => setView('live');

  // the small picture in the corner: in the live view it swaps with the
  // fabric (to aim); in a seed it is where she circles the thing


  // ----- seeds
  function stillFrom(src, w0, h0) {
    still.width = STILL_W; still.height = Math.round(STILL_W / ASP);
    let cw = w0, ch = h0;
    if (w0 / h0 > ASP) cw = h0 * ASP; else ch = w0 / ASP;
    still.getContext('2d').drawImage(src, (w0 - cw) / 2, (h0 - ch) / 2, cw, ch, 0, 0, still.width, still.height);
  }
  // Is the picture a chart? Read it whole (not cut to the stage), at most
  // 1400 px. If it is, the photo kept is the whole picture.
  // a photo she picks: in Charts it is searched close up for a chart that is
  // small in the picture; in Things only a chart that fills it counts
  function tryChart(src, w0, h0) {
    const close = T.mode === 'charts';
    const k = Math.min(1, (close ? 2400 : 1400) / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(src, 0, 0, w, h);
    let ch = null;
    try { const im = g.getImageData(0, 0, w, h); ch = close ? S.readChartSmall(im) : S.readAnyChart(im); } catch { ch = null; }
    if (!ch) return null;
    const k2 = Math.min(1, 900 / Math.max(w, h));
    still.width = Math.round(w * k2); still.height = Math.round(h * k2);
    still.getContext('2d').drawImage(c, 0, 0, still.width, still.height);
    return { w: ch.w, h: ch.h, bits: S.toBits(ch.want), cols: ch.cols, sections: ch.sections, repeat: S.findRepeat(ch.want, ch.w, ch.h, ch.cuts) };
  }
  const hexRGB = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  function chartRun() {
    const c = T.seed.chart, want = S.fromBits(c.bits);
    const cr = S.crochetable(want, c.w, c.h);
    T.bg = hexRGB(c.cols[0]); T.fg = hexRGB(c.cols[1]);
    T.res = { d: { want, w: c.w, h: c.h, rep: c.repeat.count > 1 ? c.repeat.size : 0 }, cr, empty: false, chart: true };
    paint();
    const r = c.repeat;
    $('#lnInfo').textContent = `${c.fabric ? 'Read from your crochet' : 'Read as a chart'} · ${c.w} st × ${cr.h} rows` + (r.count > 1 ? ` · ${r.size}-st repeat ×${r.count}` : '');
  }
  function openSeed(seed) {
    T.seed = seed;
    $('#lnName').value = seed.name || '';
    $('#lnDel').hidden = !seed.saved;
    if (seed.chart && !seed.saved) T.colours = 'photo';
    setView('seed'); circleBtn();
    seedRun();
  }
  function seedRun() {
    if (!T.seed) return;
    dlg.classList.toggle('chart', !!(T.seed.chart && !T.seed.asPicture));
    $('#lnRetake').textContent = T.seed.saved ? 'Back' : 'Retake';
    $('#lnKeep').textContent = T.seed.saved ? 'Save changes' : 'Keep';
    if (T.seed.chart && !T.seed.asPicture) { chartRun(); return; }
    const L = T.seed.lasso, STILL_W = still.width, STILL_H = still.height;
    ASP = still.width / still.height;
    if (!L) compute(still, STILL_W, STILL_H, null, false);
    else {
      // zoom in to the circle: the thing she circled fills the fabric
      let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
      for (const [x, y] of L) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      let cw = (x1 - x0) * 1.16 * STILL_W, ch = (y1 - y0) * 1.16 * STILL_H;
      if (cw / ch > ASP) ch = cw / ASP; else cw = ch * ASP;
      cw = Math.min(cw, STILL_W); ch = Math.min(ch, STILL_H);
      const cx = Math.max(0, Math.min(STILL_W - cw, (x0 + x1) / 2 * STILL_W - cw / 2));
      const cy = Math.max(0, Math.min(STILL_H - ch, (y0 + y1) / 2 * STILL_H - ch / 2));
      const local = L.map(([x, y]) => [(x * STILL_W - cx) / cw, (y * STILL_H - cy) / ch]);
      compute(still, STILL_W, STILL_H, local, false, [cx, cy, cw, ch]);
    }
    drawInset();
  }
  function drawInset() {
    const c = $('#lnDraw'), big = stage.classList.contains('photo-big');
    const r = $('#lnInset').getBoundingClientRect();
    c.width = Math.round(r.width); c.height = Math.round(r.height);
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const pts = T.drawing || T.seed?.lasso;
    if (!pts || pts.length < 2) return;
    g.lineWidth = big ? 4 : 2; g.strokeStyle = '#fff'; g.setLineDash(big ? [] : [4, 3]);
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 4;
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x * c.width, y * c.height) : g.moveTo(x * c.width, y * c.height));
    if (!T.drawing) g.closePath();
    g.stroke();
  }
  $('#lnShutter').onclick = () => {
    if (!T.stream || video.readyState < 2) { $('#lnFile').click(); return; }
    if (T.mode === 'charts') { takeChart(null); return; }
    if (T.mode === 'crochet') {
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(20);
      stage.classList.add('flash'); setTimeout(() => stage.classList.remove('flash'), 220);
      openFit(video, video.videoWidth, video.videoHeight); return;
    }
    const chart = tryChart(video, video.videoWidth, video.videoHeight);
    if (!chart) stillFrom(video, video.videoWidth, video.videoHeight);
    stage.classList.add('flash'); setTimeout(() => stage.classList.remove('flash'), 220);
    openSeed({ id: null, t: Date.now(), name: '', lasso: null, saved: false, chart });
  };
  $('#lnPick').onclick = () => $('#lnFile').click();
  $('#lnPickCam').onclick = () => $('#lnFile').click();
  $('#lnFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    let img; try { img = await loadImage(f); } catch { toast('That photo could not be opened'); return; }
    if (T.mode === 'crochet' && T.view !== 'seed') { openFit(img, img.width, img.height); return; }
    const chart = tryChart(img, img.width, img.height);
    if (chart) T.colours = 'photo';
    else if (T.mode === 'charts') toast('No chart found in that photo, so it is shown as a picture', 2600);
    if (!chart) stillFrom(img, img.width, img.height);
    openSeed({ id: null, t: Date.now(), name: '', lasso: null, saved: false, chart });
  });
  $('#lnRetake').onclick = () => setView(T.seed?.saved ? 'book' : 'live');

  // circling the thing with a finger
  function startCircle() {
    stage.classList.add('photo-big', 'drawing'); T.drawing = null;
    $('#lnInfo').textContent = 'With your finger, draw a loop round the thing you want';
    paint(); drawInset();
  }
  $('#lnCircle').onclick = () => {
    if (T.seed?.chart) {
      // a chart can be read as a picture instead (and back)
      T.seed.asPicture = !T.seed.asPicture;
      seedRun(); circleBtn(); return;
    }
    if (T.seed?.lasso) { T.seed.lasso = null; seedRun(); circleBtn(); } else startCircle();
  };
  function circleBtn() {
    $('#lnCircle').textContent = T.seed?.chart ? (T.seed.asPicture ? 'Read as a chart' : 'Read as a picture')
      : T.seed?.lasso ? 'Clear circle' : 'Circle it';
  }
  const dc = $('#lnDraw');
  const pt = e => { const r = dc.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
  dc.addEventListener('pointerdown', e => {
    if (!stage.classList.contains('drawing')) return;
    e.preventDefault(); dc.setPointerCapture(e.pointerId); T.drawing = [pt(e)]; drawInset();
  });
  dc.addEventListener('pointermove', e => {
    if (!T.drawing) return;
    const p = pt(e), q = T.drawing[T.drawing.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.008) { T.drawing.push(p); drawInset(); }
  });
  dc.addEventListener('pointerup', () => {
    if (!T.drawing) return;
    const pts = T.drawing; T.drawing = null;
    stage.classList.remove('photo-big', 'drawing');
    if (pts.length > 8) T.seed.lasso = pts.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    else toast('Draw a loop all the way round it', 1600);
    circleBtn(); seedRun();
  });

  function record() {
    const s = T.seed, { d, cr } = T.res;
    return {
      id: s.id || `seed-${s.t.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      t: s.t, rev: Date.now(), name: $('#lnName').value.trim(), photo: s.photo || still.toDataURL('image/jpeg', 0.82),
      lasso: s.lasso, styleId: T.styleId, layout: T.layout, w: T.w, colours: T.colours, swap: T.swap, mine: mine(),
      thumb: { w: d.w, h: cr.h, bits: S.toBits(cr.want), cols: cols(), rep: d.rep },
      chart: s.chart || null, asPicture: !!s.asPicture,
    };
  }
  $('#lnKeep').onclick = async () => {
    if (!T.res) return;
    const rec = record();
    try { await seeds.put(rec); } catch { toast('This device is full, so the idea was not kept. Delete something and try again', 5000); return; }
    toast(T.seed.saved ? 'Saved' : 'Kept in your sketchbook', 1400);
    quietSend();
    if (T.seed.saved) setView('book'); else setView('live');
  };
  $('#lnMake').onclick = async () => {
    if (!T.res) return;
    const { d, cr } = T.res, name = $('#lnName').value.trim();
    if (T.seed && !T.seed.saved) { try { await seeds.put(record()); quietSend(); } catch { /* the pattern matters more */ } }   // keep the idea too
    let p;
    if (T.res.chart) {
      const c = T.seed.chart, r = c.repeat;
      // a background row added under the chart moves its rows up by one
      let low = 0; for (let x = 0; x < c.w; x++) if (d.want[x]) low = 1;
      p = M.newProject({ name: name || 'Chart', pre: r.pre, size: r.size, count: r.count, post: r.post, rows: cr.h, plain: true });
      const cl = cols(); p.yarns[0].hex = cl[0]; p.yarns[1].hex = cl[1];
      p.gauge = { ...gauge() }; p.link = r.count > 1;
      p.simplified = M.solveLook(p, cr.want);
      for (const n of c.sections) if (n + low <= cr.h) p.lines[n + low] = 1;
    } else p = build(cr.want, d.w, cr.h, { rep: d.rep, colours: cols(), gauge: gauge(), name: name || 'Idea' });
    dlg.close();
    make(p, false, { title: name || (T.res.chart ? 'Chart from a photo' : `${S.STYLES.find(s => s.id === T.styleId).name} idea`) });
  };
  $('#lnDel').onclick = async () => {
    if (!T.seed?.id) return;
    const rec = (await seeds.all()).find(x => x.id === T.seed.id); if (!rec) return;
    delIdea(rec, () => setView('book'));
  };

  // ----- the sketchbook
  const touch = matchMedia('(pointer: coarse)').matches;
  async function countBook() { const n = (await seeds.all()).length; $('#lnCount').textContent = n ? n : ''; }
  const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
  function dayLabel(t) {
    const now = new Date(), d = new Date(t), y = new Date(now); y.setDate(now.getDate() - 1);
    if (dayKey(t) === dayKey(now)) return 'Today';
    if (dayKey(t) === dayKey(y)) return 'Yesterday';
    if (now - d < 6 * 864e5) return d.toLocaleDateString(undefined, { weekday: 'long' });
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }
  const ideaTitle = s => s.name || (s.chart && !s.asPicture ? 'Chart' : `${S.STYLES.find(x => x.id === s.styleId)?.name || 'New'} idea`);
  const ideaSub = s => s.chart && !s.asPicture ? `${s.thumb.w} × ${s.thumb.h}`
    : `${s.thumb.w} st`;
  let bookList = [];
  async function renderBook() {
    const list = bookList = await seeds.all();
    const empty = !list.length;
    $('#lnBookEmpty').hidden = !empty;
    $('#lnSend').hidden = empty || !touch;
    $('#lnRecv').hidden = touch;
    $('#lnOpenPack').hidden = touch;
    $('#lnBookHint').textContent = touch
      ? (empty ? '' : link.ready() ? 'Ideas you keep go to your computer by themselves. Send to computer sends any that are still waiting.' : 'Your ideas stay on this phone until you send them to your computer.')
      : link.ready() ? 'Ideas you keep on the phone arrive here by themselves while the studio is open.'
      : 'Kept ideas on the phone? Press Get from the phone.';
    closeMenu();
    const grid = $('#lnGrid');
    // days as headings once there are many; with a few, the day sits on the card
    const heads = list.length > 6;
    let html = '', last = '';
    list.forEach((s, i) => {
      const k = dayKey(s.t);
      if (heads && k !== last) { html += `<h4 class="ln-day">${esc(dayLabel(s.t))}</h4>`; last = k; }
      html += `<div class="ln-card" data-i="${i}"><button class="ln-open" data-i="${i}" aria-label="Open ${esc(ideaTitle(s))}"><span class="ln-th"><canvas></canvas>${s.photo ? `<img class="ln-ph" alt="" src="${s.photo}">` : ''}</span><b>${esc(ideaTitle(s))}</b><small>${esc(heads ? ideaSub(s) : `${dayLabel(s.t)} · ${ideaSub(s)}`)}</small></button><button class="ln-more" data-i="${i}" aria-label="More for ${esc(ideaTitle(s))}" title="Make the pattern, rename, delete">⋯</button></div>`;
    });
    grid.innerHTML = html;
    grid.querySelectorAll('.ln-card').forEach(b => {
      const th = list[+b.dataset.i].thumb, cv = b.querySelector('canvas');
      drawFabric(cv, S.fromBits(th.bits), th.w, th.h, th.cols, 150, 150, gauge());
    });
  }
  async function openCard(s) {
    const img = new Image(); img.src = s.photo; await img.decode().catch(() => {});
    still.width = img.naturalWidth || STILL_W; still.height = img.naturalHeight || Math.round(STILL_W * 1.25);
    still.getContext('2d').drawImage(img, 0, 0, still.width, still.height);
    Object.assign(T, { styleId: s.styleId, layout: s.layout, w: s.w, colours: s.colours, swap: !!s.swap });
    openSeed({ ...s, saved: true });
    circleBtn();
  }
  // delete at once, with a way back
  async function delIdea(s, then) {
    await seeds.del(s.id); countBook();
    toast(`“${ideaTitle(s)}” deleted`, 5000, { label: 'Undo', run: async () => { await seeds.put(s); countBook(); if (T.view === 'book') renderBook(); } });
    then?.();
  }
  function rename(card, s) {
    const b = card.querySelector('b'), inp = document.createElement('input');
    inp.className = 'ln-rename'; inp.value = s.name || ''; inp.placeholder = ideaTitle(s); inp.spellcheck = false;
    b.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const save = async ok => {
      if (done) return; done = true;
      if (ok && inp.value.trim() !== (s.name || '')) { await seeds.put({ ...s, name: inp.value.trim(), rev: Date.now() }); toast('Renamed', 1000); quietSend(); }
      renderBook();
    };
    inp.onkeydown = e => { if (e.key === 'Enter') save(true); if (e.key === 'Escape') { e.preventDefault(); save(false); } e.stopPropagation(); };
    inp.onblur = () => save(true);
    inp.onclick = e => e.stopPropagation();
  }
  // the ⋯ menu on each idea
  const menu = $('#lnMenu');
  function closeMenu() { menu.hidden = true; menu.dataset.i = ''; }
  function openMenu(btn, i) {
    if (menu.dataset.i === String(i) && !menu.hidden) { closeMenu(); return; }
    menu.dataset.i = i; menu.hidden = false;
    const r = btn.getBoundingClientRect(), d = dlg.getBoundingClientRect();
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(d.width - mw - 8, r.right - d.left - mw)) + 'px';
    const below = r.bottom - d.top + 4;
    menu.style.top = (below + mh > d.height - 8 ? r.top - d.top - mh - 4 : below) + 'px';
  }
  $('#lnGrid').addEventListener('click', async e => {
    const more = e.target.closest('.ln-more');
    if (more) { openMenu(more, +more.dataset.i); return; }
    const b = e.target.closest('.ln-open'); if (!b || b.querySelector('.ln-rename')) return;
    closeMenu(); openCard(bookList[+b.dataset.i]);
  });
  menu.addEventListener('click', async e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    const i = +menu.dataset.i, s = bookList[i]; closeMenu();
    if (!s) return;
    if (a === 'open') openCard(s);
    if (a === 'make') { await openCard(s); if (T.res) $('#lnMake').click(); }
    if (a === 'rename') rename($(`#lnGrid .ln-card[data-i="${i}"]`), s);
    if (a === 'del') delIdea(s, renderBook);
  });
  dlg.addEventListener('pointerdown', e => { if (!menu.hidden && !e.target.closest('#lnMenu, .ln-more')) closeMenu(); });
  $('#lnEmptyLens').onclick = () => setView('live');

  // seed packs: the whole sketchbook in one file, to AirDrop to the computer
  $('#lnSend').onclick = () => { if (link.ready()) sendNow(); else askPw(); };
  async function sendFile() {
    const list = await seeds.all();
    if (!list.length) { toast('The sketchbook is empty'); return; }
    const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const file = new File([JSON.stringify({ kind: 'tinna-seeds', v: 1, seeds: list })], `Tinna ideas ${day}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Tinna ideas' }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $('#lnOpenPack').onclick = () => $('#lnPack').click();
  $('#lnPack').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.kind !== 'tinna-seeds' || !Array.isArray(j.seeds)) throw 0;
      const have = new Set((await seeds.all()).map(s => s.id));
      let n = 0;
      for (const s of j.seeds) if (s && s.id && s.thumb && s.photo && !have.has(s.id)) { await seeds.put(s); n++; }
      toast(n ? `${n} new idea${n > 1 ? 's' : ''} added` : 'You have all of these already', 2600);
      renderBook(); countBook();
    } catch { toast('That file is not a Tinna ideas file', 2600); }
  });

  // ----- the phone and the computer: the ideas box (see link.js)
  const link = initLink({
    seeds,
    onIdeas: n => {
      countBook(); if (dlg.open && T.view === 'book') renderBook();
      toast(`${n} new idea${n > 1 ? 's' : ''} from your phone`, 6000, dlg.open && T.view === 'book' ? null : { label: 'Open the Sketchbook', run: () => open('book') });
    },
  });
  const linkBox = $('#lnLink'), linkForm = $('#lnLinkForm'), pwIn = $('#lnLinkPw');
  const linkWhy = {
    offline: 'No internet just now. They wait on the phone: try again in a moment.',
    busy: 'GitHub is busy just now. Try again in a minute.',
    key: 'The saving key no longer works, so Gunnar needs to make a new one. Send them as a file meanwhile.',
  };
  async function sendNow({ quiet = false } = {}) {
    if (!quiet) toast('Sending to your computer…', 20000);
    try {
      const n = await link.send();
      if (n) toast(quiet ? 'Sent to your computer too' : (n > 1 ? `${n} ideas sent. They will be in the Sketchbook on your computer` : 'Sent. It will be in the Sketchbook on your computer'), 3200);
      else if (!quiet) toast('Your computer has all of them already', 2600);
      return true;
    } catch (e) {
      if (!quiet) toast(linkWhy[e.message] || linkWhy.offline, 5200);
      return false;
    }
  }
  // after Keep: across by itself, without a word if it cannot go yet
  // (it is tried again when the studio is opened and when the internet is back)
  let quietT = 0;
  function quietSend(wait = 300) {
    clearTimeout(quietT);
    quietT = setTimeout(() => { if (touch && link.ready() && navigator.onLine !== false) sendNow({ quiet: true }); }, wait);
  }
  if (touch) {
    quietSend(3000);
    addEventListener('online', () => quietSend(1500));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) quietSend(1500); });
  }
  async function getNow() {
    toast('Looking for ideas from the phone…', 20000);
    try {
      const n = await link.take();
      toast(n ? `${n} new idea${n > 1 ? 's' : ''} from your phone` : 'Nothing new from the phone yet', 2600);
      countBook(); renderBook();
    } catch (e) { toast(linkWhy[e.message] || linkWhy.offline, 5200); }
  }
  function askPw() {
    $('#lnLinkH').textContent = touch ? 'Send ideas to your computer' : 'Ideas from your phone';
    $('#lnLinkP').textContent = touch
      ? 'Type your studio password once on this phone. After that, every idea you keep goes to your computer by itself, and is waiting in the Sketchbook there the next time you open the studio.'
      : 'Type your studio password once on this computer. After that, ideas you keep on the phone (once it is opened the same way) arrive here by themselves whenever the studio is open.';
    $('#lnLinkFile').textContent = touch ? 'Send as a file' : 'Add from a file';
    pwIn.value = ''; linkBox.hidden = false;
    setTimeout(() => pwIn.focus(), 60);
  }
  linkForm.addEventListener('submit', async e => {
    e.preventDefault();
    linkForm.classList.add('busy');
    try { await link.unlock(pwIn.value); }
    catch (err) {
      linkForm.classList.remove('busy');
      if (err.message === 'pw') { toast('That’s not the studio password', 2200); linkForm.classList.remove('shake'); void linkForm.offsetWidth; linkForm.classList.add('shake'); pwIn.select(); }
      else toast(linkWhy.offline, 4000);
      return;
    }
    linkForm.classList.remove('busy'); linkBox.hidden = true; pwIn.value = '';
    renderBook();
    if (touch) sendNow(); else getNow();
  });
  $('#lnLinkFile').onclick = () => { linkBox.hidden = true; if (touch) sendFile(); else $('#lnPack').click(); };
  $('#lnLinkX').onclick = () => { linkBox.hidden = true; };
  linkBox.addEventListener('click', e => { if (e.target === linkBox) linkBox.hidden = true; });
  $('#lnRecv').onclick = () => { if (link.ready()) getNow(); else askPw(); };

  addEventListener('resize', () => { if (dlg.open) { if (T.view === 'live') liveAsp(); paint(); if (T.view === 'seed') drawInset(); } });

  function open(view = 'live') {
    T.w = window.innerWidth < 760 ? 40 : 48;
    if (!dlg.open) dlg.showModal();
    setView(view);
  }
  return { open };
}
