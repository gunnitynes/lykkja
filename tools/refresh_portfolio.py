#!/usr/bin/env python3
"""Refresh the front page's data from her public Ravelry store and YouTube channel.
Writes data/portfolio.json. tools/previews.py then makes light versions of new photos."""
import datetime, html, json, os, re, time, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'}
STORE = 'https://www.ravelry.com/patterns/sources/tinna-thorudottir-thorvaldsdottirs-ravelry-store/patterns?sort=favorites_&page={}'
CHANNEL = 'UCCLETbuS9Y_v1o2BpSjj-oA'
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20).read().decode('utf-8', 'replace')

patterns, seen = [], set()
for page in range(1, 6):
    h = get(STORE.format(page))
    cards = h.split('class="photo_border')[1:]
    if not cards: break
    for card in cards:
        m = re.search(r'href="https://www.ravelry.com/patterns/library/([^"]+)" title="([^"]*)"', card)
        im = re.search(r'<img[^>]+src="(https://images4[^"]+)"', card)
        fv = re.search(r'title="(\d+) people call this a favorite"', card)
        if not m or not im or m.group(1) in seen: continue
        seen.add(m.group(1))
        patterns.append({
            'slug': m.group(1), 'title': html.unescape(m.group(2)), 'fav': int(fv.group(1)) if fv else 0,
            'img': re.sub(r'_(small2?|medium)(\.\w+)$', r'_medium2\2', im.group(1)),
        })
    if 'Next' not in h or page > 1 and len(cards) < 48: break

x = get(f'https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL}')
videos = []
for e in re.findall(r'<entry>(.*?)</entry>', x, re.S):
    t = html.unescape(re.search(r'<title>(.*?)</title>', e).group(1))
    if '#' in t: continue  # skip the short clips
    videos.append({'id': re.search(r'<yt:videoId>(.*?)<', e).group(1), 'title': t.strip(),
                   'date': re.search(r'<published>(.*?)T', e).group(1)})
old = json.load(open(os.path.join(ROOT, 'data', 'portfolio.json')))

# Category, date and the full-size photo come from each pattern's own page.
# They hardly ever change, so a page is read only when the pattern is new or its photo changed.
def details(slug):
    h = get(f'https://www.ravelry.com/patterns/library/{slug}')
    out = {}
    c = re.search(r'<div class="category"><a[^>]*>(.*?)</a>', h, re.S)
    if c: out['cat'] = [html.unescape(x).strip() for x in re.findall(r'<span>(.*?)</span>', c.group(1), re.S)]
    d = re.search(r'Page created:\s*(\w+\s+\d+, \d{4})', h)
    if d: out['created'] = datetime.datetime.strptime(" ".join(d.group(1).split()), '%B %d, %Y').strftime('%Y-%m-%d')
    f = re.search(r'First published:\s*(?:\w+ )?(\d{4})', h)
    if f: out['year'] = int(f.group(1))
    i = re.search(r'content="(https://images4[^"]+)" property="og:image"', h)
    w = re.search(r'content="(\d+)" property="og:image:width"', h)
    t = re.search(r'content="(\d+)" property="og:image:height"', h)
    if i and w and t: out['big'] = [i.group(1), int(w.group(1)), int(t.group(1))]
    return out
KEEP = ('cat', 'created', 'year', 'big', 'web')
# the same photo can be served from images4-a, -g or -h: compare the path only
path = lambda u: u.split('/uploads/')[-1]
before = {p['slug']: p for p in old['patterns']}
for p in patterns:
    o = before.get(p['slug'], {})
    if 'big' in o and path(o['img']) == path(p['img']):
        p.update({k: o[k] for k in KEEP if k in o})
        continue
    try:
        p.update(details(p['slug']))
    except Exception as err:
        print('no details for', p['slug'], err)
        p.update({k: o[k] for k in KEEP if k in o})
    time.sleep(.4)

if len(patterns) < max(10, len(old['patterns']) // 2) or not videos:
    raise SystemExit(f'refusing to write: only {len(patterns)} patterns / {len(videos)} videos came back (blocked?)')
json.dump({'patterns': patterns, 'videos': videos[:6]}, open(os.path.join(ROOT, 'data', 'portfolio.json'), 'w'), ensure_ascii=False, indent=1)
print(len(patterns), 'patterns,', len(videos[:6]), 'videos')
