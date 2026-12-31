// Which files belong to the parts of the Quran download (js/quranoffline.js). Also read by tools/quran-pack.mjs, which puts
// the many small ones together for the way.
export const range = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));
export const ALL = '/data/quran/all.json.gz';                               // every surah in one file (the search): the 114 files are made from it
export const SURAHS = range(114, n => `/data/quran/${n}.json.gz`);
export const ARABIC = ['/data/quran/index.json', ALL, '/data/quran/LICENSE.txt', '/data/quran/tr/index.json', '/data/quran/tafsir/index.json', ...SURAHS,
  '/fonts/UthmanicHafs-v3.ttf', '/data/quran/mushaf/index.json', '/data/quran/mushaf/LICENSE.txt', ...range(31, n => `/data/quran/mushaf/${n}.json.gz`),
  ...['hero', 'hero-s', 'lantern', 'niche', 'foot-l', 'foot-r', 'mq-lantern', 'mq-plant'].map(x => `/img/quran/${x}.webp`)];
export const trFiles = id => [`/data/quran/tr/${id}/INFO.txt`, `/data/quran/tr/${id}/text.json.gz`, ...range(114, n => `/data/quran/tr/${id}/${n}.json.gz`)];
export const tfFiles = id => [`/data/quran/tafsir/${id}/INFO.txt`, ...range(114, n => `/data/quran/tafsir/${id}/${n}.json.gz`)];

// how the wanted files are fetched: [{ u: address, size: [bytes that travel, bytes unpacked], gives: [files], pack }].
// index: public/data/quran/pack/index.json
export function jobsFor(files, index) {
  const want = new Set(files), jobs = [];
  for (const [key, l] of Object.entries(index.packs)) for (const p of l) {
    const gives = range(p.to - p.from + 1, i => `/data/quran/${key}/${p.from + i - 1}.json.gz`);
    if (want.has(gives[0])) { jobs.push({ u: p.u, size: p.size, gives, pack: true }); gives.forEach(f => want.delete(f)); }
  }
  if (want.has(ALL)) SURAHS.forEach(f => want.delete(f));
  for (const f of want) jobs.push({ u: f, size: index.files[f], gives: f === ALL ? [ALL, ...SURAHS] : [f], pack: false });
  return jobs;
}
