# Fetches every photo named in tools/wallpapers/wanted.txt.gz (width TAB height TAB File:title) once, in the smallest standard
# size that is large enough, and keeps it in ./src/<id>.jpg (reduced to what a 1080 x 1920 cut needs) for the build job; prints a
# small preview of each, packed, in the log. One request at a time; slower after every refusal, a little quicker again after
# good answers; stops after five refusals in a row or after the given minutes.   usage: fetch.py <part> <parts> <minutes>
import base64, gzip, hashlib, io, math, os, sys, time, urllib.error, urllib.parse, urllib.request
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS = 400_000_000
UA = {'User-Agent': 'photo-licence-list/1.0 (generic client; one request at a time) python-urllib'}
part, parts, minutes = map(int, sys.argv[1:4]); pause, ref, no, t0, ok = 9.0, 0, 0, time.time(), 0
def get(url):
    global pause, ref, no
    for _ in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r: b = r.read()
            ref = 0; pause = max(4.0, pause - .1); return b
        except urllib.error.HTTPError as e:
            if e.code != 429: print('http', e.code, url[-70:], flush=True); return None
            ref += 1; no += 1; pause = min(20, pause + 1.5); w = max(int(e.headers.get('Retry-After') or 60), 8 * ref)
            if no % 10 == 1: print('429 number', no, 'after', ok, 'pause now', round(pause, 1), flush=True)
            if ref >= 5: return 'stop'
            time.sleep(w + 1)
        except Exception as e: print('err', str(e)[:80], flush=True); time.sleep(5)
    return None
os.makedirs('src', exist_ok=True); k = 9 / 16
todo = list(filter(None, gzip.open('tools/wallpapers/wanted.txt.gz', 'rt', encoding='utf-8').read().split('\n')))[part::parts]
for line in todo:
    if time.time() - t0 > minutes * 60: print('time is up'); break
    w, h, title = line.split('\t'); w, h = int(w), int(h); n = title[5:].replace(' ', '_'); m = hashlib.md5(n.encode()).hexdigest(); q = urllib.parse.quote(n); i = hashlib.sha1(title.encode()).hexdigest()[:12]
    need = math.ceil(w * 1080 / (h * k if w / h > k else w)); step = next((s for s in (1280, 1920, 3840) if need <= s < w), None); base = 'https://upload.wikimedia.org/wikipedia/commons/'
    b = get(f'{base}thumb/{m[0]}/{m[:2]}/{q}/{step}px-{q}' if step else f'{base}{m[0]}/{m[:2]}/{q}')
    if b == 'stop': print('stopped: refused five times in a row, got', ok); break
    if b:
        try:
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(b))).convert('RGB'); W, H = im.size; f = max(1080 / W, 1920 / H)
            if f < 1: im = im.resize((round(W * f), round(H * f)), Image.LANCZOS, reducing_gap=3)
            im.save(f'src/{i}.jpg', quality=91, optimize=True); im.thumbnail((500, 640) if W / H > .85 else (360, 640)); o = io.BytesIO(); im.save(o, 'JPEG', quality=66, optimize=True)
            print('@@' + i + ' ' + base64.b64encode(o.getvalue()).decode(), flush=True); ok += 1
        except Exception as e: print('err', title, str(e)[:80], flush=True)
    time.sleep(pause)
print('photos', ok, 'of', len(todo), 'refusals', no, 'in', round(time.time() - t0), 's')
