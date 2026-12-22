# Tinna — portfolio + mosaic crochet pattern studio

- `index.html` + `site/` — her public front page: patterns from her Ravelry store, videos from YouTube (`data/portfolio.json`; refresh with `python3 tools/refresh_portfolio.py`). `python3 tools/previews.py` then makes light versions of the photos in `site/photos/`; a pattern without one shows its photo from Ravelry.
- **Hold the HOME button** (top left) for 1.5 s to open the studio in `studio/`. Only the studio is installable.

## The studio (`studio/`)

Design overlay-mosaic crochet charts, see the fabric, and get the written rows — in one place, in the browser.

**Open it:** https://tinna.art/studio/

- **Chart** — click to place X (DC), slanted DCs (/ // \ \\), DC 2tog (Ʌ) and 3tog (Ѧ). Repeats are drawn all at once; mirror draws the other half.
- **Squares and stars in the round** — every round a ring, corners as chain spaces, the pink first-stitch box, and the written rounds (“Rnd. 4. CH 1, 1 DC, 3 SC, 2 CH, [3 SC, 1 DC, 1 SC, 1 DC, 3 SC, 2 CH] x 3, …”). Any number of sides.
- **Paint the look** — paint the colours you want to see and the DCs are placed for you, always crochetable.
- **Installable and offline** — install from Edge or Chrome (or the Install Tinna button) and it works without internet. `sw.js` keeps the offline copy: **run `python3 tools/stamp.py` before every push** (it stamps `studio/sw.js`), or installed copies won't update.
- **Check & fix** — one-click fixes for anything that can't be crocheted, notes where a design is almost symmetric or a repeat almost matches, and proofreading of rows she rewrote herself.
- **Picture studio** — start from a picture (or the chart, or a blank page), clean it up, mirror and repeat it, preview it as crocheted and as fabric, then make the chart.
- **Preview** — the fabric front (mosaic) and back (stripes), any number of repeats.
- **Written rows** — every row written out (“Row 5. Color A: work border stitch at the beginning of row, 1 DC, [9 DC, 1 SC, 10 DC] x repeats as needed…”), repeated rows found, FPDCs worked out, sizes as “x 27 (31) 35”. Your own text and notes per row.
- **Export** — chart pages (Chart 1A, 1B…) with symbol key and written rows as PDF, charts as PNG/SVG, rows copied for Word.
- **Size & yarn** — finished size from gauge, stitch counts and yarn per colour.

Patterns are saved in the browser on your computer. Use *Back up everything* in the library now and then, or save `.lykkja` files.

No install, no account. Static files: open `index.html` through any web server.
