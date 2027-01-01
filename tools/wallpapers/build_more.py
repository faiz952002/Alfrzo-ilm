# Builds one part of the second set of wallpapers from tools/wallpapers/more.json (chosen by eye; see docs/WALLPAPERS.md):
# asks Commons once more for the licence of every photo (50 in one request), takes the photo from ./src (kept by the job
# "Wallpaper photos"; else downloads the smallest standard size that is large enough), cuts the chosen 9:16 window and saves public/wallpapers/<category>/<id>.webp (1080 x 1920) and <id>-t.webp
# (480 x 854). One request at a time; waits as long as the server asks and gets slower; stops after five refusals in a row (run it again:
# finished photos are skipped).   usage: build_more.py <part> <parts>
import glob, gzip, hashlib, io, json, math, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS = 400_000_000
UA = {'User-Agent': 'photo-licence-list/1.0 (generic client; one request at a time) python-urllib'}
part, parts = int(sys.argv[1]), int(sys.argv[2]); refused = 0; pause = 9.0; t0 = time.time()
def lic_norm(l):
    l = re.sub('<[^>]+>', '', l).strip()
    if re.match(r'(?i)^cc0', l): return 'CC0 1.0'
    if re.match(r'(?i)^public domain$', l): return 'Public domain'
    m = re.match(r'(?i)^cc by(-sa)? (2\.0|2\.5|3\.0|4\.0)', l)
    return 'CC BY' + (m.group(1) or '').upper() + ' ' + m.group(2) if m else None
def get(url, gz=False):
    global refused, pause
    for i in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, **({'Accept-Encoding': 'gzip'} if gz else {})}), timeout=180) as r:
                b = r.read(); refused = 0; return gzip.decompress(b) if r.headers.get('Content-Encoding') == 'gzip' else b
        except urllib.error.HTTPError as e:
            if e.code != 429: print('http', e.code, url[-70:]); return None
            refused += 1; pause = min(20, pause + 1.5); w = max(int(e.headers.get('Retry-After') or 60), 8 * refused); print('429, waiting', w, 'pause now', round(pause, 1), flush=True)
            if refused >= 5: print('stopped: refused five times in a row'); sys.exit(0)
            time.sleep(w + 1)
        except Exception as e: print('err', e); time.sleep(4)
    return None
todo = json.load(open('tools/wallpapers/more.json', encoding='utf-8'))['photos'][part::parts]
todo = [p for p in todo if not os.path.exists(f'public/wallpapers/{p["cat"]}/{p["id"]}-t.webp')]
now = {}
for i in range(0, len(todo), 50):
    q = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'formatversion': 2, 'titles': '|'.join('File:' + p['file'] for p in todo[i:i + 50]), 'prop': 'imageinfo', 'iiprop': 'extmetadata|size|url', 'iiextmetadatafilter': 'LicenseShortName'})
    for p in json.loads(get('https://commons.wikimedia.org/w/api.php?' + q, True) or '{}').get('query', {}).get('pages', []):
        ii = (p.get('imageinfo') or [None])[0]
        if ii: now[p['title'][5:]] = (lic_norm(ii['extmetadata'].get('LicenseShortName', {}).get('value', '')), ii['width'], ii['height'], ii['url'])
    time.sleep(1)
ok = 0; kept = {os.path.basename(f)[:12]: f for f in glob.glob('src/**/*.jpg', recursive=True)}; print('kept photos', len(kept))
for p in todo:
    n = now.get(p['file'])
    if not n or n[0] != p['lic']: print('LEFT OUT (gone, or another licence now):', p['file'], n and n[0]); continue
    _, w, h, url = n; k = 9 / 16; cw, ch = (h * k, h) if w / h > k else (w, w / k)
    need = math.ceil(w * 1080 / cw); step = next((s for s in (1280, 1920, 3840) if need <= s < w), None); q = urllib.parse.quote(p['file'].replace(' ', '_'))
    m = hashlib.md5(p['file'].replace(' ', '_').encode()).hexdigest()
    b = open(kept[p['id']], 'rb').read() if p['id'] in kept else None
    if not b:
        b = get(f'https://upload.wikimedia.org/wikipedia/commons/thumb/{m[0]}/{m[:2]}/{q}/{step}px-{q}') if step else None
        b = b or get(url.split('?')[0]); time.sleep(pause)
    if not b: print('LEFT OUT (no file):', p['file']); continue
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(b))).convert('RGB'); W, H = im.size
    cw, ch = (H * k, H) if W / H > k else (W, W / k); x, y = (W - cw) * p['x'], (H - ch) * p['y']
    if ch < 1900: print('LEFT OUT (too small):', p['file'], im.size); continue
    d = f'public/wallpapers/{p["cat"]}'; os.makedirs(d, exist_ok=True); box = (x, y, x + cw, y + ch)
    im.resize((1080, 1920), Image.LANCZOS, box=box, reducing_gap=3).save(f'{d}/{p["id"]}.webp', 'WEBP', quality=76, method=6)
    im.resize((480, 854), Image.LANCZOS, box=box, reducing_gap=3).save(f'{d}/{p["id"]}-t.webp', 'WEBP', quality=68, method=6); ok += 1
    if ok % 25 == 0: print(ok, 'of', len(todo), round(time.time() - t0), 's', flush=True)
print('made', ok, 'of', len(todo), 'in', round(time.time() - t0), 's')
