# Finds candidate wallpaper photos on Wikimedia Commons for the 20 gallery categories. Free licences only
# (CC0, public domain, CC BY, CC BY-SA); tall enough for a 1440x2560 portrait crop; no AI-generated files.
# Saves a 400 px preview + metadata per candidate. Runs in CI; nothing goes into the site until picked by hand.
import json, os, re, sys, time, urllib.parse, urllib.request
API = 'https://commons.wikimedia.org/w/api.php'
UA = {'User-Agent': 'alfrzo-ilm-wallpapers/1.0 (https://github.com/faiz952002/alfrzo-ilm)'}
FREE = re.compile(r'^(cc0|public domain|pd|cc by(-sa)? ?[0-9.]*( [a-z]+)?)$', re.I)
BAD = re.compile(r'ai[- ]generated|stable diffusion|midjourney|dall-?e|generative|render|3d model|illustration|drawing|cartoon|clipart|logo|vector|map of|diagram', re.I)
Q = json.load(open(sys.argv[1]))
out = sys.argv[2]; os.makedirs(out, exist_ok=True)
seen = set(); index = {}
PER_Q = int(os.environ.get('PER_Q', '99'))
for prev in sys.argv[3:]:
    for v in json.load(open(prev)).values(): seen.update(m['title'] for m in v)
def get(params):
    q = urllib.parse.urlencode({**params, 'format': 'json'})
    for i in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(f'{API}?{q}', headers=UA), timeout=60) as r: d = json.load(r)
        except Exception as e:
            print('err', e); time.sleep(10); continue
        if 'too-busy' not in str(d.get('error', {}).get('code', '')): return d
        time.sleep(15 * (i + 1))
    return {}
for cat, queries in Q.items():
    k = 0; index[cat] = []
    for q in queries:
        kq = 0
        d = get({'action': 'query', 'generator': 'search', 'gsrnamespace': 6, 'gsrsearch': f'{q} filetype:bitmap', 'gsrlimit': 30,
                 'prop': 'imageinfo|categories', 'cllimit': 50, 'iiprop': 'url|extmetadata|size|mime', 'iiurlwidth': 400})
        pages = sorted(d.get('query', {}).get('pages', {}).values(), key=lambda p: p.get('index', 0))
        for p in pages:
            ii = (p.get('imageinfo') or [{}])[0]; m = ii.get('extmetadata', {})
            lic = re.sub('<[^>]+>', '', m.get('LicenseShortName', {}).get('value', '')).strip()
            cats = ' '.join(c['title'] for c in p.get('categories', []))
            w, h = ii.get('width', 0), ii.get('height', 0)
            if p['title'] in seen or not FREE.match(lic) or 'nc' in lic.lower() or 'nd' in lic.lower().split('-'): continue
            if ii.get('mime') != 'image/jpeg' or h < 2560 or w < 1440: continue
            if BAD.search(p['title'] + ' ' + cats + ' ' + m.get('ImageDescription', {}).get('value', '')[:400]): continue
            if kq >= PER_Q: break
            seen.add(p['title']); k += 1; kq += 1; name = f'{cat}-{k:02d}'
            try:
                with urllib.request.urlopen(urllib.request.Request(ii['thumburl'], headers=UA), timeout=60) as r: open(f'{out}/{name}.jpg', 'wb').write(r.read())
            except Exception as e:
                print('dl err', e); k -= 1; continue
            meta = {'name': name, 'title': p['title'], 'page': ii.get('descriptionurl'), 'url': ii.get('url'), 'licence': lic,
                    'licence_url': m.get('LicenseUrl', {}).get('value', ''), 'author': re.sub('<[^>]+>', '', m.get('Artist', {}).get('value', '')).strip(),
                    'credit': re.sub('<[^>]+>', '', m.get('Credit', {}).get('value', '')).strip()[:200],
                    'attribution_required': m.get('AttributionRequired', {}).get('value', ''),
                    'description': re.sub('<[^>]+>', '', m.get('ImageDescription', {}).get('value', '')).strip()[:300], 'size': [w, h], 'query': q}
            index[cat].append(meta); time.sleep(0.3)
            if k >= 14: break
        if k >= 14: break
    print(cat, k, flush=True)
json.dump(index, open(f'{out}/index.json', 'w'), ensure_ascii=False, indent=1)
