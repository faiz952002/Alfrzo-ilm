# Finds photos on Wikimedia Commons for every line of places.psv: only the list with sizes, authors and licences, no pictures.
# One request at a time, with a pause; waits as long as the server asks and stops after three refusals in a row.
# Kept: JPEG photos under CC0, public domain, CC BY or CC BY-SA, large enough for a 1080 x 1920 cut without enlarging.
import gzip, json, re, sys, time, urllib.error, urllib.parse, urllib.request
API = 'https://commons.wikimedia.org/w/api.php?'
UA = {'User-Agent': 'photo-licence-list/1.0 (generic client; one request at a time) python-urllib', 'Accept-Encoding': 'gzip'}
FREE = re.compile(r'^(cc0( 1\.0)?|public domain|cc by(-sa)? [1234]\.\d( [a-z]{2,3})?)$', re.I)
BAD = re.compile(r'ai[- ]generated|stable diffusion|midjourney|dall-?e|generative|render|3d model|illustration|drawing|engraving|lithograph|painting|postcard|cartoon|clipart|logo|vector|map of|diagram|ahmadi|qadian|screenshot|montage|collage|black and white|monochrome', re.I)
tag = lambda s: re.sub(r'\s+', ' ', re.sub('<[^>]+>', ' ', s or '')).strip()
refused = 0
def call(p):
    global refused
    u = API + urllib.parse.urlencode({'action': 'query', 'format': 'json', 'formatversion': 2, 'maxlag': 5, **p})
    for _ in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90) as r:
                b = r.read(); d = json.loads(gzip.decompress(b) if r.headers.get('Content-Encoding') == 'gzip' else b)
            if d.get('error', {}).get('code') == 'maxlag': time.sleep(8); continue
            refused = 0; return d
        except urllib.error.HTTPError as e:
            if e.code != 429: print('http', e.code); time.sleep(5); continue
            refused += 1; w = int(e.headers.get('Retry-After') or 60); print('429, waiting', w, flush=True)
            if refused >= 3: return None
            time.sleep(w + 1)
        except Exception as e: print('err', e); time.sleep(5)
    return {}
found, n = {}, 0
lines = [l.rstrip('\n').split('|') for l in open('tools/wallpapers/places.psv', encoding='utf-8') if l.strip() and l[0] != '#']
stop = False
for i, (cat, q, *_rest) in enumerate(lines):
    for quality in (True, False):
        d = call({'generator': 'search', 'gsrnamespace': 6, 'gsrlimit': 50, 'gsrsearch': f'{q} filemime:image/jpeg filew:>1079 fileh:>1919' + (' incategory:"Quality images"' if quality else ''),
                  'prop': 'imageinfo', 'iiprop': 'url|extmetadata|size|mime', 'iiextmetadatafilter': 'LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|Restrictions|Categories|Assessments|DateTimeOriginal'})
        if d is None: stop = True; break
        n += 1
        for p in d.get('query', {}).get('pages', []):
            ii = (p.get('imageinfo') or [{}])[0]; m = {k: tag(v.get('value') if isinstance(v.get('value'), str) else '') for k, v in ii.get('extmetadata', {}).items()}
            w, h, lic = ii.get('width', 0), ii.get('height', 0), m.get('LicenseShortName', '')
            if ii.get('mime') != 'image/jpeg' or not FREE.match(lic) or min(h, w * 16 / 9) < 1920: continue
            if BAD.search(p['title'] + ' ' + m.get('Categories', '') + ' ' + m.get('ImageDescription', '')[:300]) or 'personality' in m.get('Restrictions', ''): continue
            e = found.setdefault(p['title'], {'url': ii['url'], 'w': w, 'h': h, 'lic': lic, 'licurl': m.get('LicenseUrl', ''), 'by': m.get('Artist', '')[:180], 'credit': m.get('Credit', '')[:120],
                                             'desc': m.get('ImageDescription', '')[:200], 'cats': m.get('Categories', '')[:400], 'as': m.get('Assessments', ''), 'date': m.get('DateTimeOriginal', '')[:10], 'at': []})
            e['at'].append([i, p.get('index', 99), int(quality)])
        time.sleep(1)
    if i % 20 == 0: print(i, cat, q, len(found), flush=True)
    if stop: print('stopped: the server refused three times in a row'); break
json.dump(found, open(sys.argv[1], 'w'), ensure_ascii=False); print('requests', n, 'photos', len(found))
