// Tinna's front page: her patterns (from Ravelry), her videos (from YouTube),
// and a hidden door: hold HOME to open the studio.
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const RAV = 'https://www.ravelry.com/patterns/library/';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('#year').textContent = new Date().getFullYear();

  // ---------------- patterns & videos ----------------
  const STEP = 12;
  let patterns = [], her = new Map(), kind = 'all', open = false;
  const CAL = p => /\bCAL\b/.test(p.title);
  // Ravelry's categories, gathered into the few a visitor looks for
  const GROUP = {
    Blanket: 'blanket', 'Afghan block': 'blanket',
    Sweater: 'wear', 'Neck / Torso': 'wear', Hands: 'wear', Hat: 'wear', 'Feet / Legs': 'wear', Bag: 'wear',
    Pillow: 'home', Containers: 'home', Decorative: 'home', Chart: 'chart', Edging: 'chart',
  };
  const KINDS = [['all', 'All'], ['cal', 'Crochet-alongs'], ['blanket', 'Blankets and squares'], ['wear', 'Clothing and bags'], ['home', 'For the home'], ['chart', 'Charts and borders']];
  const isKind = (p, k) => k === 'all' || (k === 'cal' ? CAL(p) : GROUP[(p.cat || [])[0]] === k);
  const LABEL = { 'Afghan block': 'Square', 'Purse / Handbag': 'Bag', 'Shawl / Wrap': 'Shawl', 'Beanie, Toque': 'Hat', Earflap: 'Hat', 'Hanging Ornament': 'Decoration', Pillow: 'Cushion', Containers: 'Baskets', Edging: 'Borders', Throw: 'Blanket', Bedspread: 'Blanket' };
  const label = p => { const c = (p.cat || []).slice(-1)[0]; return c ? LABEL[c] || c : ''; };
  const year = p => p.year || +(p.created || '').slice(0, 4) || 0;
  const note = p => [label(p), year(p) || ''].filter(Boolean).join(', ');

  // a photo's own shape, width / height (kept within reason)
  const ratio = p => p.big ? +Math.max(.62, Math.min(1.9, p.big[1] / p.big[2])).toFixed(3) : .8;
  // light versions of the photos (tools/previews.py) in up to three widths: the browser takes the one that fits.
  // A pattern that has none yet shows its photo from Ravelry.
  const webp = (p, i) => `site/photos/${p.web[0]}-${p.web[1][i]}.webp`;
  const source = (p, sizes) => p.web
    ? `src="${esc(webp(p, 0))}" srcset="${esc(p.web[1].map((w, i) => `${webp(p, i)} ${w}w`).join(', '))}" sizes="${sizes}"`
    : `src="${esc(p.big ? p.big[0] : p.img)}"`;
  const tone = p => p.web ? ` style="background:${esc(p.web[2])}"` : ''; // the photo's own colour until it arrives
  const cap = p => `<span class="cap"><span class="t">${esc(p.title)}</span><span>${esc(note(p))}</span></span>`;

  const fresh = u => fetch(`${u}?t=${Date.now() / 6e4 | 0}`).then(r => r.json());
  // photos fade in when they have arrived
  const loaded = box => box.querySelectorAll('img').forEach(i => {
    const on = () => i.classList.add('in');
    if (i.complete && i.naturalWidth) on(); else { i.addEventListener('load', on, { once: true }); }
  });

  Promise.all([fresh('data/portfolio.json'), fresh('data/site.json').catch(() => ({}))]).then(([d, t]) => {
    // her own words (edited in the website editor)
    document.querySelectorAll('[data-t]').forEach(el => { if (t[el.dataset.t]) el.textContent = t[el.dataset.t]; });
    if (t.about) $('#aboutText').innerHTML = t.about.split(/\n\s*\n/).map(p => `<p>${esc(p.trim())}</p>`).join('');
    const hidden = new Set(t.hidden || []);
    patterns = d.patterns.filter(p => !hidden.has(p.slug));
    // her own order (dragged in the website editor) is what visitors see first
    if ((t.order || []).length) {
      her = new Map(t.order.map((s, i) => [s, i]));
      $('#sort').insertAdjacentHTML('afterbegin', '<option value="her">Featured</option>');
      $('#sort').value = 'her';
    }
    $('#nPatterns').textContent = `${patterns.length} patterns`;

    // the opening photo: the light one first, the full-size one over it when it arrives
    const hero = patterns.find(p => p.slug === (t.heroPicks || [])[0]) || patterns[0];
    if (hero && $('#heroPhoto a').dataset.photo !== (hero.web || [])[0]) {
      $('#heroPhoto').innerHTML = `<a href="${RAV}${esc(hero.slug)}" target="_blank" rel="noopener">
      <span class="ph"><img class="low" src="${esc(hero.web ? webp(hero, 0) : hero.img)}" alt="${esc(hero.title)}"><img ${source(hero, '(max-aspect-ratio: 1/1) 75vh, 100vw')} alt=""></span>${cap(hero)}</a>`;
    }
    loaded($('#heroPhoto'));

    $('#kinds').innerHTML = KINDS.filter(([k]) => patterns.some(p => isKind(p, k)))
      .map(([k, l]) => `<button data-k="${k}" aria-pressed="${k === kind}">${l}</button>`).join('');
    $('#kinds').querySelectorAll('button').forEach(b => b.onclick = () => {
      kind = b.dataset.k; open = false;
      $('#kinds').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
      renderGrid();
    });
    renderGrid();
    for (const m of [small, middle]) m.addEventListener('change', renderGrid);

    // the wide photo above the videos, and the one beside About (chosen in the website editor)
    const single = (box, slug, fits, sizes) => {
      const p = patterns.find(p => p.slug === slug && p.big) || patterns.find(p => p.big && fits(ratio(p)));
      if (!p) return;
      box.href = RAV + p.slug; box.style.setProperty('--r', ratio(p));
      box.innerHTML = `<span class="ph"${tone(p)}><img ${source(p, sizes)} alt="${esc(p.title)}" loading="lazy" decoding="async"></span>${cap(p)}`;
      box.hidden = false; loaded(box);
    };
    single($('#widePic'), t.widePick || 'terrazzo-afghan', r => r > 1.5, '(max-width: 640px) 178vw, 100vw');
    single($('#aboutPic'), t.aboutPick || 'islands-cal', r => r < .85, '(max-width: 860px) 100vw, 42vw');

    // the newest crochet-along or pattern video large, the others beside it
    const when = v => new Date(v.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const main = d.videos.find(v => /\bCAL\b|\bpart \d|pattern/i.test(v.title)) || d.videos[0];
    const vid = (v, cls) => `<a class="vid ${cls}" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">
      <div class="th"><img src="https://i.ytimg.com/vi/${esc(v.id)}/${cls ? 'maxresdefault' : 'mqdefault'}.jpg" alt="" loading="lazy"></div>
      <div><span class="t">${esc(v.title)}</span><span class="d">${when(v)}</span></div></a>`;
    $('#vids').innerHTML = vid(main, 'main') + `<div class="more-vids">${d.videos.filter(v => v !== main).slice(0, 4).map(v => vid(v, '')).join('')}</div>`;
    const big = $('.vid.main img');
    const plainer = () => { big.src = big.src.replace('maxresdefault', 'hqdefault'); };
    big.addEventListener('error', plainer, { once: true });
  });

  // ----- the catalogue: rows of photos in their own shapes, like a photo book.
  // Each number is how wide a row is for its height, so a small one is a row of
  // few, large photos. The same list always gives the same rows, and every row
  // fills the width. On a phone only a wide photo gets a row of its own.
  const BOOK = { tablet: [2.2, 3, 1.6, 2.6], desk: [2.9, 3.9, 2.3, 3.4] }, WIDE = 1.2;
  const small = matchMedia('(max-width: 640px)'), middle = matchMedia('(max-width: 1000px)');
  const total = row => row.reduce((n, p) => n + ratio(p), 0);
  function rowsOf(list) {
    const rows = [];
    if (small.matches) {
      let wait = null; // a tall photo waits for the next tall one; wide ones go ahead of it
      for (const p of list) {
        if (ratio(p) >= WIDE) rows.push([p]);
        else if (wait) { rows.push([wait, p]); wait = null; }
        else wait = p;
      }
      if (wait) { // one left over: it joins the last pair
        const pair = rows.findLast(r => r.length > 1) || rows[rows.length - 1];
        if (pair) pair.push(wait); else rows.push([wait]);
      }
    } else {
      const plan = middle.matches ? BOOK.tablet : BOOK.desk;
      let row = [];
      for (const p of list) {
        const sum = total(row), want = plan[rows.length % plan.length];
        if (sum >= WIDE && Math.abs(sum - want) <= Math.abs(sum + ratio(p) - want)) { rows.push(row); row = []; }
        row.push(p);
      }
      if (row.length) rows.push(row);
      // too few left for the last row: share them out with the row above
      const most = middle.matches ? 3.2 : 4.2, last = rows.length - 1;
      if (last > 0 && total(rows[last]) < plan[last % plan.length] - .3) {
        const both = [...rows[last - 1], ...rows[last]], half = total(both) / 2;
        let cut = 1;
        for (let i = 2; i < both.length; i++) if (Math.abs(total(both.slice(0, i)) - half) < Math.abs(total(both.slice(0, cut)) - half)) cut = i;
        rows.splice(last - 1, 2, ...(half * 2 <= most ? [both] : [both.slice(0, cut), both.slice(cut)]));
      }
    }
    // a search with one or two results keeps them at a normal size
    return rows.map(row => {
      const sum = total(row);
      return { row, sum, rest: !small.matches && rows.length === 1 && sum < 2 ? 2.6 - sum : 0 };
    });
  }
  // 84, not 100: the page has margins, and a dense screen does not need every last pixel
  const card = (p, sum) => `<a class="card" style="--r:${ratio(p)}" href="${RAV}${esc(p.slug)}" target="_blank" rel="noopener">
      <span class="ph"${tone(p)}><img ${source(p, `${Math.ceil(ratio(p) / sum * 84)}vw`)} alt="${esc(p.title)}" loading="lazy" decoding="async"></span>
      <span class="t">${esc(p.title)}</span><span class="k">${esc(note(p))}</span></a>`;
  let shown = 0;
  function renderGrid() {
    const q = $('#q').value.trim().toLowerCase(), sort = $('#sort').value;
    let list = patterns.filter(p => isKind(p, kind) && (!q || p.title.toLowerCase().includes(q)));
    if (sort === 'az') list.sort((a, b) => a.title.localeCompare(b.title, 'is'));
    const newest = (a, b) => year(b) - year(a) || (b.created || '').localeCompare(a.created || '');
    if (sort === 'new') list.sort(newest);
    // new patterns she has not placed yet come first
    if (sort === 'her') list.sort((a, b) => (her.get(a.slug) ?? -1) - (her.get(b.slug) ?? -1) || newest(a, b));
    let rows = rowsOf(list);
    const short = !open && !q && list.length > STEP + 4;
    if (short) { // whole rows only, until there are at least STEP
      let n = 0; rows = rows.filter(({ row }) => { const on = n < STEP; n += row.length; return on; });
      shown = rows.reduce((k, { row }) => k + row.length, 0);
    }
    $('#grid').innerHTML = rows.map(({ row, sum, rest }) => `<div class="row">${row.map(p => card(p, sum + (rest || 0))).join('')}${rest ? `<i style="--r:${rest.toFixed(3)}"></i>` : ''}</div>`).join('');
    loaded($('#grid'));
    $('#none').hidden = list.length > 0;
    $('#all').hidden = !short;
    $('#all').textContent = `Show all ${list.length}`;
  }
  $('#q').addEventListener('input', renderGrid);
  $('#sort').addEventListener('change', renderGrid);
  $('#all').onclick = () => {
    open = true; renderGrid();
    document.querySelectorAll('#grid .card')[shown]?.focus({ preventScroll: true });
  };

  // her name moves into the bar once the large one has scrolled away
  new IntersectionObserver(([e]) => $('#bar').classList.toggle('past', !e.isIntersecting), { rootMargin: '-76px 0px 0px' }).observe($('#name'));

  // the diamond motif of the door, as tall as `rows`, with a window in the middle
  const motif = (x, r, rows = 12) => {
    const c = (rows - 1) / 2, P = rows + 4;
    const v = Math.abs((x % P) - P / 2) + Math.abs((r % rows) - c);
    return v <= c && !(v <= c - 3 && v > c - 5);
  };

  // ---------------- the hidden door ----------------
  // A tap on HOME goes to the top. Holding it shows nothing at all (it is
  // a secret, just for her); after a moment mosaic rows sweep up the screen and the studio opens.
  const home = $('#home'), HOLD = 1500;
  let t0 = 0, tOpen = 0, opened = false, prefetched = false;
  const cancel = () => clearTimeout(tOpen);
  home.addEventListener('pointerdown', e => {
    if (e.button !== 0 || opened) return;
    t0 = performance.now();
    if (!prefetched) { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = 'studio/'; document.head.appendChild(l); prefetched = true; }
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
        g.fillStyle = motif(x, r) ? '#ffffff' : '#12312f';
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
