// Tinna's front page: her patterns (from Ravelry), her videos (from YouTube),
// mosaic-stitch bands, and a hidden door: hold HOME to open the studio.
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const RAV = 'https://www.ravelry.com/patterns/library/';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('#year').textContent = new Date().getFullYear();

  // ---------------- patterns & videos ----------------
  let patterns = [], sort = 'fav';
  const fresh = u => fetch(`${u}?t=${Date.now() / 6e4 | 0}`).then(r => r.json());
  Promise.all([fresh('data/portfolio.json'), fresh('data/site.json').catch(() => ({}))]).then(([d, t]) => {
    // her own words (edited in the website editor)
    document.querySelectorAll('[data-t]').forEach(el => { if (t[el.dataset.t]) el.textContent = t[el.dataset.t]; });
    if (t.about) $('#aboutText').innerHTML = t.about.split(/\n\s*\n/).map(p => `<p>${esc(p.trim())}</p>`).join('');
    const hidden = new Set(t.hidden || []);
    patterns = d.patterns.filter(p => !hidden.has(p.slug));
    const total = patterns.reduce((s, p) => s + p.fav, 0);
    const cals = patterns.filter(p => /\bCAL\b/.test(p.title)).length;
    $('#figures').innerHTML = [
      [patterns.length, 'patterns on Ravelry'],
      [`${Math.floor(total / 1000)}k`, 'favourites from makers'],
      [cals, 'crochet-alongs'],
    ].map(([n, l]) => `<div><dt>${n}</dt><dd>${l}</dd></div>`).join('');
    const pick = (t.heroPicks || ['havana-afghan-cal', 'queen-cal', 'fiesta-cal']).map(s => patterns.find(p => p.slug === s)).filter(Boolean).slice(0, 3);
    for (const p of patterns) { if (pick.length >= 3) break; if (!pick.includes(p)) pick.push(p); }
    $('#heroPhotos').innerHTML = pick.map((p, i) => `<a class="ph${i}" href="${RAV}${esc(p.slug)}" target="_blank" rel="noopener">
      <img src="${esc(p.img)}" alt="${esc(p.title)}"${i ? '' : ' fetchpriority="high"'}><span class="cap">${esc(p.title)}</span></a>`).join('');
    renderGrid();
    $('#vids').innerHTML = d.videos.map(v => `<a class="vid" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">
      <div class="th"><img src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg" alt="" loading="lazy"><span class="play"></span></div>
      <p class="vt">${esc(v.title)}</p><p class="vd">${new Date(v.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p></a>`).join('');
  });
  function renderGrid() {
    const q = $('#q').value.trim().toLowerCase();
    let list = patterns.filter(p => !q || p.title.toLowerCase().includes(q));
    if (sort === 'az') list = [...list].sort((a, b) => a.title.localeCompare(b.title, 'is'));
    $('#grid').innerHTML = list.map(p => `<a class="card" href="${RAV}${esc(p.slug)}" target="_blank" rel="noopener">
      <div class="ph"><img src="${esc(p.img)}" alt="${esc(p.title)}" loading="lazy" decoding="async"></div>
      <div class="meta"><span class="t">${esc(p.title)}</span><span class="f">${p.fav.toLocaleString('en')}</span></div></a>`).join('');
    $('#none').hidden = list.length > 0;
  }
  $('#q').addEventListener('input', renderGrid);
  document.querySelectorAll('#sort button').forEach(b => b.onclick = () => {
    sort = b.dataset.v;
    document.querySelectorAll('#sort button').forEach(x => x.classList.toggle('on', x === b));
    renderGrid();
  });

  // ---------------- mosaic bands ----------------
  // An overlay-mosaic look: every second row is cream, the rows between cycle
  // through her colours, and a diamond motif "drops" each colour into its neighbour.
  const COLOURS = ['#178c8c', '#c43a68', '#eeac2e', '#e2603e', '#6b3fa0', '#1f5e4a'];
  const CREAM = '#e4d9c6';
  // diamonds as tall as the band (rows), each with a window in the middle
  const motif = (x, r, rows = 12) => {
    const c = (rows - 1) / 2, P = rows + 4;
    const v = Math.abs((x % P) - P / 2) + Math.abs((r % rows) - c);
    return v <= c && !(v <= c - 3 && v > c - 5);
  };
  function drawBand(cv, upto = Infinity) {
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = 7, rows = Math.ceil(H / s), cols = Math.ceil(W / s);
    const rowColour = r => r % 2 ? COLOURS[((r - 1) / 2) % COLOURS.length] : CREAM;
    g.clearRect(0, 0, W, H);
    for (let r = 0; r < Math.min(rows, upto); r++) for (let x = 0; x < cols; x++) {
      g.fillStyle = motif(x, r, rows) ? rowColour(r + 1) : rowColour(r);
      g.fillRect(x * s, H - (r + 1) * s, s - 1, s - 1);
    }
  }
  const bands = [$('#band'), $('#band2')];
  function bandsIn() {
    if (reduced) { bands.forEach(b => drawBand(b)); return; }
    const t0 = performance.now(), rows = Math.ceil($('#band').clientHeight / 7);
    const step = t => { const k = Math.min(1, (t - t0) / 900); bands.forEach(b => drawBand(b, Math.ceil(k * rows))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  bandsIn();
  let rz = 0; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => bands.forEach(b => drawBand(b))); });

  // ---------------- the hidden door ----------------
  // A tap on HOME goes to the top. Holding it fills a ring; when the ring
  // closes, mosaic rows sweep up the screen and the studio opens.
  const home = $('#home'), HOLD = 1500, DELAY = 220;
  let t0 = 0, tShow = 0, tOpen = 0, opened = false, prefetched = false;
  home.style.setProperty('--hold', `${HOLD - DELAY}ms`);
  const cancel = () => { clearTimeout(tShow); clearTimeout(tOpen); home.classList.remove('holding'); };
  home.addEventListener('pointerdown', e => {
    if (e.button !== 0 || opened) return;
    t0 = performance.now();
    if (!prefetched) { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = 'studio/'; document.head.appendChild(l); prefetched = true; }
    tShow = setTimeout(() => home.classList.add('holding'), DELAY);
    tOpen = setTimeout(openDoor, HOLD);
    try { home.setPointerCapture(e.pointerId); } catch { /* fine */ }
  });
  home.addEventListener('pointerup', () => {
    if (opened) return;
    const quick = performance.now() - t0 < 450;
    cancel();
    if (quick) scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  });
  home.addEventListener('pointercancel', cancel);
  home.addEventListener('contextmenu', e => e.preventDefault());
  home.addEventListener('click', e => { if (e.detail === 0) scrollTo({ top: 0 }); }); // keyboard
  function openDoor() {
    opened = true;
    home.classList.remove('holding');
    const door = $('#door'), cv = $('#doorCv');
    door.hidden = false;
    const go = () => { location.href = 'studio/'; };
    if (reduced) { go(); return; }
    const dpr = devicePixelRatio || 1, W = innerWidth, H = innerHeight, s = 14;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rows = Math.ceil(H / s), cols = Math.ceil(W / s), start = performance.now(), dur = 650;
    let done = 0;
    const step = t => {
      const k = Math.min(1, (t - start) / dur), upto = Math.ceil(k * rows);
      for (let r = done; r < upto; r++) for (let x = 0; x < cols; x++) {
        g.fillStyle = motif(x, r) ? '#37c6c0' : '#1d1b22';
        g.fillRect(x * s, H - (r + 1) * s, s, s);
      }
      done = upto;
      if (k < 1) requestAnimationFrame(step); else setTimeout(go, 120);
    };
    requestAnimationFrame(step);
  }
  // coming back with the Back button: close the door again
  addEventListener('pageshow', () => { opened = false; $('#door').hidden = true; cancel(); });
})();
