# Prints small previews (recompressed) of the photos named in a list (width TAB title), packed into the log: one request at a
# time, waits as long as the server asks, stops after three refusals in a row. Nothing is saved in the repository.
import base64, gzip, hashlib, io, json, sys, time, urllib.error, urllib.parse, urllib.request
from PIL import Image
UA = {'User-Agent': 'photo-licence-list/1.0 (generic client; one request at a time) python-urllib'}
want = gzip.open(sys.argv[1], 'rt', encoding='utf-8').read().split('\n'); ref = ok = 0; t0 = time.time()
part, parts = int(sys.argv[2]), int(sys.argv[3])
for line in list(filter(None, want))[part::parts]:
    px, title = line.split('\t'); n = title[5:].replace(' ', '_'); m = hashlib.md5(n.encode()).hexdigest(); q = urllib.parse.quote(n)
    u = f'https://upload.wikimedia.org/wikipedia/commons/thumb/{m[0]}/{m[:2]}/{q}/{px}px-{q}'
    for _ in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60) as r: b = r.read()
            o = io.BytesIO(); Image.open(io.BytesIO(b)).convert('RGB').save(o, 'JPEG', quality=66, optimize=True)
            print('@@' + hashlib.sha1(title.encode()).hexdigest()[:12] + ' ' + base64.b64encode(o.getvalue()).decode()); ok += 1; ref = 0; break
        except urllib.error.HTTPError as e:
            if e.code != 429: print('http', e.code, title); break
            ref += 1; w = int(e.headers.get('Retry-After') or 60); print('429, waiting', w, 'after', ok, flush=True)
            if ref >= 3: print('stopped: refused three times in a row, got', ok); sys.exit(0)
            time.sleep(w + 1)
        except Exception as e: print('err', e, title); time.sleep(3)
    time.sleep(.25)
print('previews', ok, 'in', round(time.time() - t0), 's')
