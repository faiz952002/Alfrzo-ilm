# Builds the shipped wallpapers from tools/wallpapers/picks.json: downloads each chosen Commons original (free licence,
# checked again here), crops it to 9:16 around the chosen point, saves a 1440x2560 WebP and a 480x854 thumbnail, and
# writes public/data/wallpapers.json with the source page, author, licence and attribution of every photo.
import hashlib, io, json, math, os, re, sys, time, urllib.parse, urllib.request
from PIL import Image, ImageOps
API = 'https://commons.wikimedia.org/w/api.php'
UA = {'User-Agent': 'alfrzo-ilm-wallpapers/1.0 (https://github.com/faiz952002/alfrzo-ilm)'}
picks = json.load(open('tools/wallpapers/picks.json'))
cands = {}
for f in sys.argv[1:]:
    for v in json.load(open(f)).values():
        for m in v: cands[m['name']] = m
def lic_norm(l):
    l = l.strip()
    if re.match(r'(?i)^cc0', l): return 'CC0 1.0'
    if re.match(r'(?i)^(public domain|pd)', l): return 'Public domain'
    m = re.match(r'(?i)^cc by(-sa)? (2\.0|2\.5|3\.0|4\.0)', l)
    if m: return 'CC BY' + (m.group(1) or '').upper() + ' ' + m.group(2)
    return None
def get(params):
    q = urllib.parse.urlencode({**params, 'format': 'json'})
    for i in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(f'{API}?{q}', headers=UA), timeout=90) as r: return json.load(r)
        except Exception as e: print('api err', e); time.sleep(10 * (i + 1))
    raise SystemExit('api failed')
def fetch(url):
    for i in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r: return r.read()
        except Exception as e: print('dl err', e); time.sleep(15 * (i + 1))
    raise SystemExit('download failed ' + url)
cats = picks['categories']; out = []; os.makedirs('public/wallpapers', exist_ok=True)
for cat in cats:
    for p in picks['photos'].get(cat['slug'], []):
        m = cands[p['name']]
        lic = lic_norm(m['licence'])
        if not lic: raise SystemExit('not a free licence: ' + m['title'] + ' ' + m['licence'])
        w, h = m['size']
        want_w = min(w, math.ceil(2600 * w / h))   # tall enough for 2560 after the crop
        d = get({'action': 'query', 'titles': m['title'], 'prop': 'imageinfo', 'iiprop': 'url|extmetadata|size', 'iiurlwidth': want_w})
        ii = list(d['query']['pages'].values())[0]['imageinfo'][0]
        if lic_norm(re.sub('<[^>]+>', '', ii['extmetadata'].get('LicenseShortName', {}).get('value', ''))) != lic: raise SystemExit('licence changed: ' + m['title'])
        url = ii.get('thumburl') if want_w < w else ii['url']
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(fetch(url)))).convert('RGB')
        W, H = im.size; k = 9 / 16
        fx, fy = p.get('x', 0.5), p.get('y', 0.5)
        if W / H > k: cw, ch = round(H * k), H
        else: cw, ch = W, round(W / k)
        x0 = min(max(0, round(fx * W - cw / 2)), W - cw); y0 = min(max(0, round(fy * H - ch / 2)), H - ch)
        crop = im.crop((x0, y0, x0 + cw, y0 + ch))
        if crop.height < 2400: print('WARN small', m['title'], crop.size)
        full = crop.resize((1440, 2560), Image.LANCZOS) if crop.height >= 2560 else crop.resize((round(crop.height * k), crop.height), Image.LANCZOS)
        thumb = crop.resize((480, 854), Image.LANCZOS)
        wid = hashlib.sha1(m['title'].encode()).hexdigest()[:12]
        os.makedirs(f'public/wallpapers/{cat["slug"]}', exist_ok=True)
        full.save(f'public/wallpapers/{cat["slug"]}/{wid}.webp', 'WEBP', quality=82, method=6)
        thumb.save(f'public/wallpapers/{cat["slug"]}/{wid}-t.webp', 'WEBP', quality=74, method=6)
        author = re.sub(r'\s+', ' ', m['author']).strip() or re.sub(r'\s+', ' ', m['credit']).strip() or 'Unknown'
        author = author[:180]
        licurl = m['licence_url'] if m['licence_url'].startswith('https://') else (m['licence_url'].replace('http://', 'https://', 1) if m['licence_url'] else '')
        out.append({'id': '00000000-0000-4000-8000-' + hashlib.sha1(m['title'].encode()).hexdigest()[:12], 'category': cat['slug'], 'title': p['title'],
                    'description': p.get('desc', ''), 'full_url': f'/wallpapers/{cat["slug"]}/{wid}.webp', 'thumb_url': f'/wallpapers/{cat["slug"]}/{wid}-t.webp',
                    'width': full.width, 'height': full.height, 'source_url': m['page'], 'photographer': author, 'license': lic, 'license_url': licurl,
                    'attribution': f'{author} / {m["title"][5:]} / Wikimedia Commons / {lic}' + (' (cropped and resized)'), 'featured': bool(p.get('featured')),
                    'published_at': '2026-12-31T00:00:00Z'})
        print('ok', cat['slug'], full.size, m['title'][:60], flush=True)
        time.sleep(1)
json.dump({'categories': [{k: c[k] for k in ('slug', 'name', 'name_hi', 'name_ur', 'name_ar', 'blurb', 'layout', 'accent', 'sort_order')} for c in cats], 'wallpapers': out},
          open('public/data/wallpapers.json', 'w'), ensure_ascii=False, indent=1)
print('total', len(out))
# rebuild
