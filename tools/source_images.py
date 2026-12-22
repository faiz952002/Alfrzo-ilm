"""Topic photos for docs/IMAGE_MANIFEST.json. A developer tool: the website never runs it and never needs the keys.

  python3 tools/source_images.py search --source pexels --out DIR [--from 1 --to 120]
      Writes DIR/candidates.json (nothing is downloaded, the manifest is not touched). Look at the photos, then:
  python3 tools/source_images.py pick --no 12 --out DIR --id 12345 --alt "what the photo shows"
      Downloads that Pexels candidate, saves it as 1200x800 WebP and marks the topic verified.
  python3 tools/source_images.py add --no 12 --file photo.jpg --source "Wikimedia Commons" --page-url URL \
          --licence "CC BY-SA 4.0" --author "Name" --alt "what the photo shows"
      The same for a photo a person downloaded by hand (Commons, Unsplash, Pexels, Pixabay).
  python3 tools/source_images.py check
      Checks every verified entry: file, size, licence, source, alt text, no duplicates.

Keys are read from the environment only (PEXELS_API_KEY, UNSPLASH_ACCESS_KEY). Never write one into a file.
Unsplash's API terms ask for hotlinked images, so an API result from there is only a suggestion: download it by hand
from its page and use `add`. A 429 answer stops the run; it is not retried.
"""
import argparse, hashlib, io, json, os, re, sys, urllib.error, urllib.parse, urllib.request
from datetime import date
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = Path(os.environ.get('IMAGE_MANIFEST') or ROOT / 'docs' / 'IMAGE_MANIFEST.json')
FILES = Path(os.environ.get('IMAGE_ROOT') or ROOT)          # planned_filename is relative to this
SIZE, MAX_BYTES = (1200, 800), 40_000_000
PAGES = {'Pexels': 'www.pexels.com', 'Unsplash': 'unsplash.com', 'Pixabay': 'pixabay.com',
         'Wikimedia Commons': 'commons.wikimedia.org'}
OWN_LICENCE = {'Pexels': 'Pexels License', 'Unsplash': 'Unsplash License', 'Pixabay': 'Pixabay Content License'}
FREE = re.compile(r'^(CC0( 1\.0)?|Public domain|CC BY(-SA)? [1-4]\.\d( [a-z]{2,3})?)$', re.I)   # no NC, no ND


def die(msg):
    sys.exit('STOP: ' + msg)


def load():
    return json.loads(MANIFEST.read_text(encoding='utf-8'))


def save(m):
    ok = sum(t['status'] == 'verified' for t in m['topics'])
    m['status_summary'] = {'total': len(m['topics']), 'verified': ok, 'pending': len(m['topics']) - ok}
    MANIFEST.write_text(json.dumps(m, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def topic(m, no):
    return next((t for t in m['topics'] if t['no'] == no), None) or die(f'no topic {no}')


def fetch(url, headers=None):
    req = urllib.request.Request(url, headers={'User-Agent': 'topic-image-tool/1.0', **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as e:
        die({429: 'the site says too many requests (429). Try again later.', 401: 'the API key was refused (401).'}
            .get(e.code, f'HTTP {e.code}'))
    return data if len(data) <= MAX_BYTES else die('file is too large')


def licence_ok(source, licence):
    return licence == OWN_LICENCE[source] if source in OWN_LICENCE else bool(FREE.match(licence or ''))


def page_ok(source, url):
    u = urllib.parse.urlparse(url or '')
    return u.scheme == 'https' and u.hostname == PAGES.get(source)


def search_pexels(q):
    base = os.environ.get('PEXELS_API_BASE') or 'https://api.pexels.com'
    url = f'{base}/v1/search?' + urllib.parse.urlencode({'query': q, 'orientation': 'landscape', 'per_page': 15})
    d = json.loads(fetch(url, {'Authorization': os.environ.get('PEXELS_API_KEY') or die('PEXELS_API_KEY is not set')}))
    return [{'id': str(p['id']), 'source': 'Pexels', 'page_url': p['url'], 'author': p['photographer'],
             'site_alt': p.get('alt', ''), 'width': p['width'], 'height': p['height'],
             'preview': p['src']['medium'], 'download': p['src']['original']} for p in d['photos']]


def search_unsplash(q):
    base = os.environ.get('UNSPLASH_API_BASE') or 'https://api.unsplash.com'
    url = f'{base}/search/photos?' + urllib.parse.urlencode(
        {'query': q, 'orientation': 'landscape', 'content_filter': 'high', 'per_page': 15})
    key = os.environ.get('UNSPLASH_ACCESS_KEY') or die('UNSPLASH_ACCESS_KEY is not set')
    d = json.loads(fetch(url, {'Authorization': 'Client-ID ' + key, 'Accept-Version': 'v1'}))
    return [{'id': p['id'], 'source': 'Unsplash', 'page_url': p['links']['html'], 'author': p['user']['name'],
             'site_alt': p.get('alt_description') or '', 'width': p['width'], 'height': p['height'],
             'preview': p['urls']['small'], 'download': None} for p in d['results']]


def cmd_search(a):
    find = {'pexels': search_pexels, 'unsplash': search_unsplash}[a.source]
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    path = out / 'candidates.json'
    found = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    for t in load()['topics']:
        if not a.first <= t['no'] <= a.last or t['status'] == 'verified':
            continue
        have = {(c['source'], c['id']) for c in found.get(str(t['no']), [])}
        new = [c for c in find(t['search_terms']) if c['width'] >= SIZE[0] and c['height'] >= SIZE[1]]
        found.setdefault(str(t['no']), []).extend(c for c in new if (c['source'], c['id']) not in have)
        path.write_text(json.dumps(found, indent=1, ensure_ascii=False), encoding='utf-8')   # kept if a later one stops
        print(t['no'], t['topic_title_en'], '->', len(new))


def store(no, data, source, page_url, licence, author, alt):
    m = load(); t = topic(m, no)
    if t['status'] == 'verified':
        die(f'topic {no} already has a verified image')
    if not page_ok(source, page_url):
        die(f'the page must be an https link on {PAGES.get(source, "a known site")}')
    if not licence_ok(source, licence):
        die(f'licence "{licence}" is not on the allowed list')
    if not author.strip() or len(alt.strip()) < 10:
        die('author and a real alt text (10+ characters) are needed')
    sha = hashlib.sha256(data).hexdigest()
    for o in m['topics']:
        if o.get('source_sha256') == sha or (o['source_url'] and o['source_url'] == page_url):
            die(f'topic {o["no"]} already uses this photo')
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
    except Exception:
        die('this is not a readable image')
    if im.width < SIZE[0] or im.height < SIZE[1]:
        die(f'{im.width}x{im.height} is smaller than {SIZE[0]}x{SIZE[1]}')
    dest = FILES / t['planned_filename']
    if dest.exists():
        die(f'{dest} already exists; it is not overwritten')
    dest.parent.mkdir(parents=True, exist_ok=True)
    ImageOps.fit(im, SIZE, Image.LANCZOS).save(dest, 'WEBP', quality=80, method=6)
    t.update(status='verified', source_url=page_url, source_site=source, licence=licence,
             attribution=f'Photo by {author.strip()} / {source} ({licence}), cropped and resized',
             alt_en=alt.strip(), source_sha256=sha, verified_on=date.today().isoformat())
    save(m)
    print('saved', dest, dest.stat().st_size, 'bytes')


def cmd_pick(a):
    found = json.loads((Path(a.out) / 'candidates.json').read_text(encoding='utf-8')).get(str(a.no), [])
    c = next((c for c in found if c['id'] == a.id), None) or die('no such candidate for this topic')
    if c['source'] != 'Pexels':
        die('download this one by hand from ' + c['page_url'] + ' and use `add`')
    host = os.environ.get('PEXELS_IMAGE_BASE') or 'https://images.pexels.com/'
    if not c['download'].startswith(host):
        die('unexpected download address')
    store(a.no, fetch(c['download']), 'Pexels', c['page_url'], 'Pexels License', c['author'], a.alt)


def cmd_add(a):
    store(a.no, Path(a.file).read_bytes(), a.source, a.page_url, a.licence, a.author, a.alt)


def problems(m):
    out, seen = [], {}
    for t in m['topics']:
        f = FILES / t['planned_filename']
        if t['status'] != 'verified':
            if f.exists(): out.append(f'{t["no"]}: a file exists but the topic is not verified')
            continue
        if not f.exists():
            out.append(f'{t["no"]}: file is missing'); continue
        with Image.open(f) as im:
            if im.format != 'WEBP' or im.size != SIZE: out.append(f'{t["no"]}: not a {SIZE[0]}x{SIZE[1]} WebP')
        if not page_ok(t['source_site'], t['source_url']): out.append(f'{t["no"]}: bad source link')
        if not licence_ok(t['source_site'], t['licence']): out.append(f'{t["no"]}: licence not allowed')
        if not t.get('attribution') or not t.get('alt_en'): out.append(f'{t["no"]}: attribution or alt text missing')
        for k in (hashlib.sha256(f.read_bytes()).hexdigest(), t['source_url']):
            if k in seen: out.append(f'{t["no"]}: same photo as topic {seen[k]}')
            seen[k] = t['no']
    return out


def cmd_check(_):
    m = load(); bad = problems(m)
    print('\n'.join(bad) if bad else 'no problems', '|', m['status_summary'])
    sys.exit(1 if bad else 0)


def main():
    p = argparse.ArgumentParser(description='Topic photos for the image manifest'); s = p.add_subparsers(required=True)
    q = s.add_parser('search'); q.set_defaults(f=cmd_search); q.add_argument('--source', choices=['pexels', 'unsplash'], required=True)
    q.add_argument('--out', required=True); q.add_argument('--from', dest='first', type=int, default=1); q.add_argument('--to', dest='last', type=int, default=120)
    q = s.add_parser('pick'); q.set_defaults(f=cmd_pick); q.add_argument('--no', type=int, required=True)
    for k in ('--out', '--id', '--alt'): q.add_argument(k, required=True)
    q = s.add_parser('add'); q.set_defaults(f=cmd_add); q.add_argument('--no', type=int, required=True); q.add_argument('--source', choices=list(PAGES), required=True)
    for k in ('--file', '--page-url', '--licence', '--author', '--alt'): q.add_argument(k, required=True)
    s.add_parser('check').set_defaults(f=cmd_check)
    a = p.parse_args(); a.f(a)


if __name__ == '__main__':
    main()
