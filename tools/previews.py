#!/usr/bin/env python3
"""Light versions of her pattern photos, so the website loads fast.
For every pattern in data/portfolio.json: site/photos/<name>-<width>.webp in up to three widths,
and "web": [name, [widths], colour] in the data (the colour fills the frame while the photo loads).
Only new or changed photos are fetched; versions no pattern uses any more are removed.
Needs Pillow. A photo that fails is skipped: the website then shows it from Ravelry."""
import concurrent.futures, hashlib, io, json, os, urllib.request
from PIL import Image, ImageCms, ImageOps
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, OUT = os.path.join(ROOT, 'data', 'portfolio.json'), os.path.join(ROOT, 'site', 'photos')
WIDTHS = (480, 800, 1600)
quality = lambda w: 76 if w <= 480 else 74 if w <= 800 else 66  # the large ones are shown on dense screens
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'}

def srgb(im):
    icc = im.info.get('icc_profile')
    im = ImageOps.exif_transpose(im)
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA'); back = Image.new('RGBA', im.size, 'white'); back.alpha_composite(im); return back.convert('RGB')
    if icc and im.mode == 'RGB':
        try: return ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile('sRGB'))
        except Exception: pass
    return im.convert('RGB')

def make(p):
    url = p['big'][0] if p.get('big') else p['img']
    # the same photo can be served from images4-a, -g or -h: name it by the path only
    name = f"{p['slug']}-{hashlib.sha1(url.split('/uploads/')[-1].encode()).hexdigest()[:6]}"
    have = sorted(int(f[len(name) + 1:-5]) for f in os.listdir(OUT) if f.startswith(name + '-') and f.endswith('.webp'))
    old = p.get('web')
    if old and old[0] == name and old[1] == have: return old
    if not have:
        im = srgb(Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read())))
        have = sorted({min(w, im.width) for w in WIDTHS})
        if len(have) > 1 and have[-1] < have[-2] * 1.15: have.pop(-2)
        for w in reversed(have):  # smallest last: it is the sign that all are there
            small = im if w == im.width else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
            small.save(os.path.join(OUT, f'{name}-{w}.webp'), quality=quality(w), method=6)
    with Image.open(os.path.join(OUT, f'{name}-{have[0]}.webp')) as s:
        r, g, b = s.convert('RGB').resize((1, 1), Image.BOX).getpixel((0, 0))
    return [name, have, f'#{r:02x}{g:02x}{b:02x}']

def one(p):
    try: return make(p)
    except Exception as err: print('no preview for', p['slug'], err)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    d = json.load(open(DATA))
    with concurrent.futures.ThreadPoolExecutor(6) as pool: webs = list(pool.map(one, d['patterns']))
    for p, web in zip(d['patterns'], webs):
        if web: p['web'] = web
    used = {f'{p["web"][0]}-{w}.webp' for p in d['patterns'] if p.get('web') for w in p['web'][1]}
    for f in os.listdir(OUT):
        if f.endswith('.webp') and f not in used: os.remove(os.path.join(OUT, f))
    json.dump(d, open(DATA, 'w'), ensure_ascii=False, indent=1)
    print(sum(map(bool, webs)), 'of', len(webs), 'photos,', sum(os.path.getsize(os.path.join(OUT, f)) for f in used) // 1024, 'KB in all')
