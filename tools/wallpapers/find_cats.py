# Lists photos on Wikimedia Commons through its categories (not through the search, which is often too busy): only names, sizes,
# authors and licences, no pictures. One request at a time with a pause; waits as long as the server asks, slower after a
# refusal. Every answer is printed at once, packed (@@N categories, @@F photos), so that nothing is lost when a run ends early.
#   find_cats.py names <file>   lines = beginnings of category names -> the categories with their number of photos
#   find_cats.py files <file>   lines = categories -> their photos (JPEG, large enough, CC0 / public domain / CC BY / CC BY-SA)
import base64, gzip, json, re, sys, time, urllib.error, urllib.parse, urllib.request
API = 'https://commons.wikimedia.org/w/api.php?'
UA = {'User-Agent': 'photo-licence-list/1.0 (generic client; one request at a time) python-urllib', 'Accept-Encoding': 'gzip'}
FREE = re.compile(r'^(cc0( 1\.0)?|public domain|cc by(-sa)? [1234]\.\d( [a-z]{2,3})?)$', re.I)
tag = lambda s: re.sub(r'\s+', ' ', re.sub('<[^>]+>', ' ', s or '')).strip()
pause, refused, asked, t0 = 4.0, 0, 0, time.time()
def out(kind, o): print('@@' + kind + base64.b64encode(gzip.compress(json.dumps(o, ensure_ascii=False).encode(), 9)).decode(), flush=True)
def call(p):
    global pause, refused, asked
    u = API + urllib.parse.urlencode({'action': 'query', 'format': 'json', 'formatversion': 2, 'maxlag': 10, **p})
    for i in range(10):
        asked += 1
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90) as r:
                wait = int(r.headers.get('Retry-After') or 5); b = r.read(); d = json.loads(gzip.decompress(b) if r.headers.get('Content-Encoding') == 'gzip' else b)
            if 'error' in d: print('busy', d['error'].get('code'), str(d['error'].get('info'))[:80], flush=True); time.sleep(wait + 5 * i); continue
            refused = 0; pause = max(3.0, pause * .97); time.sleep(pause); return d
        except urllib.error.HTTPError as e:
            print('http', e.code, 'pause', round(pause, 1), flush=True)
            if e.code == 429: refused += 1; pause = min(20, pause * 1.5)
            if refused >= 6: print('stopped: refused again and again'); sys.exit(0)
            time.sleep(max(int(e.headers.get('Retry-After') or 30), 8 * refused) + 1)
        except Exception as e: print('err', str(e)[:80], flush=True); time.sleep(8)
    print('GIVEN UP', json.dumps(p)[:120], flush=True); return {}
lines = [l.strip() for l in open(sys.argv[2], encoding='utf-8') if l.strip()]
if sys.argv[1] == 'names':
    for l in lines:
        more, got, n = {}, [], 0
        most = 12 if l.endswith(' of') else 1
        while n < most:
            d = call({'list': 'allcategories', 'acprefix': l, 'aclimit': 500, 'acprop': 'size', 'acmin': 1, **more}); n += 1
            got += [[c['category'], c.get('files', 0), c.get('subcats', 0)] for c in d.get('query', {}).get('allcategories', [])]
            more = d.get('continue')
            if not more: break
        out('N', [l, got]); print(l, len(got), flush=True)
else:
    seen = set()
    for l in lines:
        c, most = (l.split('\t') + ['8'])[:2]; more, n, k = {}, 0, 0
        while n < int(most):
            d = call({'generator': 'categorymembers', 'gcmtitle': 'Category:' + c, 'gcmtype': 'file', 'gcmlimit': 50, 'prop': 'imageinfo', 'iiprop': 'url|extmetadata|size|mime',
                      'iiextmetadatafilter': 'LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|Restrictions|Categories|Assessments|DateTimeOriginal', **more}); n += 1; keep = {}
            for p in d.get('query', {}).get('pages', []):
                ii = (p.get('imageinfo') or [{}])[0]; m = {a: tag(v.get('value') if isinstance(v.get('value'), str) else '') for a, v in (ii.get('extmetadata') or {}).items()}
                w, h, lic = ii.get('width', 0), ii.get('height', 0), m.get('LicenseShortName', '')
                if p['title'] in seen or ii.get('mime') != 'image/jpeg' or not FREE.match(lic) or min(h, w * 16 / 9) < 1920 or 'personality' in m.get('Restrictions', ''): continue
                seen.add(p['title']); keep[p['title']] = {'url': ii['url'], 'w': w, 'h': h, 'lic': lic, 'licurl': m.get('LicenseUrl', ''), 'by': m.get('Artist', '')[:180], 'credit': m.get('Credit', '')[:120],
                    'desc': m.get('ImageDescription', '')[:240], 'cats': m.get('Categories', '')[:500], 'as': m.get('Assessments', ''), 'date': m.get('DateTimeOriginal', '')[:10]}
            out('F', [c, keep]); k += len(keep); more = d.get('continue')
            if not more: break
        print(c, k, len(seen), flush=True)
print('requests', asked, 'in', round(time.time() - t0), 's')
