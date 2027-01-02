// Server-side SEO for a single-page app. Every page gets its own head before any JavaScript runs:
//   * title, description, canonical address, Open Graph / Twitter tags and a share picture
//   * private pages (sign-in, settings, dashboards, messages, ...) and unknown addresses: noindex
//   * published questions, articles, scholar profiles and category pages: their real title and text,
//     plus schema.org structured data (QAPage, Article, ProfilePage; WebSite + Organization on the home page)
//   * a sitemap of every public page
// Only public data is read, with the anon key, from the same views the app uses (question_feed, published answers,
// article_feed, scholar_directory, active categories). Never who asked a question.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { KINDS } from '../public/js/rulingsdata.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,60}$/;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const oneLine = s => String(s || '').replace(/\s+/g, ' ').trim();
const clip = (s, n) => { const v = oneLine(s); return v.length > n ? v.slice(0, n - 1).trimEnd() + '…' : v; };
// JSON inside <script>: "<" can never close the tag
const ld = obj => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}</script>`;

const SITE = 'Alfrzo Ilm';
const DEFAULT_TITLE = 'Alfrzo Ilm – सवाल पूछो, इल्म पाओ';
const DEFAULT_DESC = 'Alfrzo Ilm: अपने दीनी सवाल पूछिए और verified आलिम/मुफ़्ती से जवाब पाइए। Ask your Islamic questions and get answers from verified scholars. Private & anonymous.';

// pages only a signed-in member uses, or that only repeat other pages: never in search results
export const PRIVATE_RE = /^\/(login|signup|forgot|reset|ask|search|profile|my-questions|my-articles|saved|following|settings|notifications|dashboard|become-scholar|admin|consult|consultations|messages|calls|call-test|write|hub|inheritance)(\/|$)/;   // inheritance: not before a scholar has checked it

// public pages without database content (Hindi first, like the app; English after)
const STATIC = {
  '/qa': ['दीनी सवाल और जवाब · Islamic Q&A', 'दीनी सवालों के जवाब: नमाज़, रोज़ा, ज़कात, निकाह, हलाल-हराम और बहुत कुछ। सत्यापित आलिमों द्वारा। Answers to Islamic questions by verified scholars.'],
  '/explore': ['खोजें · Explore', 'नए सवाल, जवाब, लेख और आलिम एक जगह। New questions, answers, articles and scholars in one place.'],
  '/scholars': ['सत्यापित आलिम · Verified scholars', 'Alfrzo Ilm के सत्यापित आलिम और मुफ़्ती, उनकी योग्यता और जवाब। Verified scholars and muftis with their qualifications and answers.'],
  '/ulama': ['उलमा से बात करें · Talk to scholars', 'सत्यापित उलमा से मशविरा: कॉल, वीडियो और चैट। भाषा और शहर से खोजें। Consult verified scholars by call, video or chat.'],
  '/categories': ['सभी विषय · All topics', 'नमाज़, रोज़ा, ज़कात, निकाह, परिवार, कारोबार और बहुत से विषयों पर दीनी सवाल-जवाब। Islamic Q&A on every topic.'],
  '/reels': ['रील्स · Reels', 'आलिमों के छोटे दीनी वीडियो। Short Islamic videos from verified scholars.'],
  '/premium': ['Premium', 'Alfrzo Ilm Premium: ज़्यादा सवाल, तेज़ जवाब और आलिमों से मशविरा। More questions, faster answers and consultations.'],
  '/privacy': ['प्राइवेसी नीति · Privacy policy', 'Alfrzo Ilm आपकी जानकारी कैसे रखता और बचाता है। How Alfrzo Ilm keeps and protects your data.'],
  '/terms': ['नियम और शर्तें · Terms & Conditions', 'Alfrzo Ilm इस्तेमाल करने के नियम। The rules for using Alfrzo Ilm: accounts, fair use, Premium and payments.'],
  '/refund': ['रिफ़ंड नीति · Refund & Cancellation Policy', 'Premium और मशविरे का रिफ़ंड और रद्द करने के नियम। Refund and cancellation rules for Premium and consultations.'],
  '/contact': ['संपर्क · Contact us', 'Alfrzo Ilm से संपर्क करें: धनबाद, झारखंड, भारत। Contact Alfrzo Ilm, Dhanbad, Jharkhand, India.'],
  '/delete-account': ['खाता और डेटा हटाना · Delete your account', 'Alfrzo Ilm का खाता और उसका डेटा कैसे हटाएँ, और क्या-क्या हटता है। How to delete your Alfrzo Ilm account, and what is removed with it.'],
  '/daily': ['रोज़ाना: नमाज़, तस्बीह, कैलेंडर · Daily', 'नमाज़ के वक़्त, हिजरी तारीख़ और डिजिटल तस्बीह एक जगह। Prayer times, Hijri date and a digital tasbeeh in one place.'],
  '/prayer': ['नमाज़ के वक़्त · Prayer times', 'अपने शहर के नमाज़ के वक़्त: फ़ज्र, ज़ुहर, अस्र, मग़रिब, इशा। Prayer times for your city, Hanafi and standard Asr.'],
  '/calendar': ['हिजरी कैलेंडर · Hijri calendar', 'आज की हिजरी तारीख़, इस्लामी महीने और आने वाले ख़ास दिन। Today\'s Hijri date, Islamic months and coming special days.'],
  '/tasbeeh': ['डिजिटल तस्बीह · Tasbeeh counter', 'सुब्हानअल्लाह, अल्हम्दुलिल्लाह, अल्लाहु अकबर गिनने के लिए डिजिटल तस्बीह। A digital tasbeeh counter for dhikr.'],
  '/qibla': ['क़िब्ला की दिशा · Qibla direction', 'अपनी जगह से काबा की दिशा, फ़ोन के कम्पास के साथ। The Qibla direction from your location, with your phone compass.'],
  '/zakat': ['ज़कात कैलकुलेटर · Zakat calculator', 'सोना, चाँदी, नक़द और कारोबार पर ज़कात और निसाब का हिसाब। Work out zakat and nisab on gold, silver, cash and business.'],
  '/namaz': ['नमाज़ का हिसाब और क़ज़ा · Prayer record', 'पाँच वक़्त की नमाज़ का रोज़ का हिसाब और क़ज़ा नमाज़ों की गिनती। A daily record of the five prayers and of missed ones to make up (qaza).'],
  '/ramadan': ['रमज़ान: सेहरी और इफ़्तार का वक़्त · Ramadan times', 'अपने शहर के लिए सेहरी और इफ़्तार का वक़्त, पूरे महीने का टाइम टेबल और रोज़ों का हिसाब। Sehri and iftar times for your city, the whole month and a record of your fasts.'],
  '/quiz': ['इस्लामी क्विज़ · Islamic quiz', 'क़ुरआन की सूरतों, आयतों और अल्लाह के 99 नामों पर सवाल, जवाब की जगह के साथ। Questions on the surahs and verses of the Quran and the 99 Names of Allah.'],
  '/hifz': ['हिफ़्ज़: क़ुरआन याद करें · Memorise the Quran', 'आयतें धीरे-धीरे छुपाकर याद करें और अपना हिफ़्ज़ देखें। Learn verses by heart by hiding them step by step, and see what you know.'],
  '/mosques': ['पास की मस्जिद · Mosque near me', 'अपने आसपास की मस्जिदें नक़्शे में देखें, मस्जिद की दुआओं के साथ। Find mosques around you on the map, with the duas for the mosque.'],
  '/wallpapers': ['इस्लामी वॉलपेपर · Islamic wallpapers', 'मक्का, मदीना, काबा, मस्जिदों, ख़त्ताती और क़ुदरत की असली HD तस्वीरें, फ़ोन के लिए 9:16 वॉलपेपर। Real HD photos of Makkah, Madinah, the Kaaba, mosques, calligraphy and nature as 9:16 phone wallpapers, each with its licence.'],
  '/wallpapers/make': ['अपना इस्लामी वॉलपेपर बनाएँ · Make an Islamic wallpaper', 'इस्लामी डिज़ाइन, बिस्मिल्लाह और ज़िक्र वाले वॉलपेपर फ़ोन और कंप्यूटर के लिए। Islamic pattern wallpapers with Bismillah and dhikr for phone and computer.'],
  '/hadith': ['हदीस की किताबें · Hadith collections', 'सहीह बुख़ारी, सहीह मुस्लिम, सुनन अबू दाऊद, तिर्मिज़ी, नसाई, इब्न माजा, अरबईन नववी और हदीस क़ुदसी - अरबी में, नंबर के साथ। The six major hadith books, an-Nawawi\'s Forty and Hadith Qudsi in Arabic.'],
};
// the hadith collections (public/data/hadith): one page each
const HADITH = { bukhari: ['सहीह बुख़ारी', 'Sahih al-Bukhari'], muslim: ['सहीह मुस्लिम', 'Sahih Muslim'], abudawud: ['सुनन अबू दाऊद', 'Sunan Abu Dawud'],
  tirmidhi: ['जामे तिर्मिज़ी', 'Jami at-Tirmidhi'], nasai: ['सुनन नसाई', 'Sunan an-Nasai'], ibnmajah: ['सुनन इब्न माजा', 'Sunan Ibn Majah'],
  nawawi: ['अरबईन नववी', 'Forty Hadith of an-Nawawi'], qudsi: ['हदीस क़ुदसी', 'Forty Hadith Qudsi'],
  hadeethenc: ['हदीस इनसाइक्लोपीडिया', 'Hadith Encyclopedia (HadeethEnc)'] };
for (const [k, [hi, en]] of Object.entries(HADITH)) STATIC['/hadith/' + k] = [`${hi} · ${en}`, `${hi} (${en}) की सभी हदीसें अरबी में, अध्याय और नंबर के साथ। All hadith of ${en} in Arabic, by book and number.`];
STATIC['/hadith/hadeethenc'][1] = 'चुनी हुई सहीह हदीसें अरबी में, हिन्दी और अंग्रेज़ी तर्जुमे और आसान शरह के साथ (HadeethEnc.com)। Selected authentic hadith in Arabic with Hindi and English translation and a simple explanation (HadeethEnc.com).';
// duas and adhkar (public/data/dua): one page per section
const DUA = { 'morning-dhikr': ['सुबह के अज़कार', 'Morning adhkar'], 'evening-dhikr': ['शाम के अज़कार', 'Evening adhkar'],
  'dhikr-after-salah': ['नमाज़ के बाद के अज़कार', 'Adhkar after salah'], 'daily-dua': ['रोज़ की दुआएँ', 'Everyday duas'], 'selected-dua': ['चुनी हुई दुआएँ', 'Selected duas'] };
STATIC['/quran'] = ['क़ुरआन मजीद · The Holy Quran (Arabic)', 'पूरा क़ुरआन अरबी में, हिंदी, उर्दू और अंग्रेज़ी तर्जुमे के साथ - 114 सूरह और 30 पारे, Tanzil का पाठ। The whole Quran in Arabic with Hindi, Urdu and English translations (QuranEnc.com): 114 surahs and 30 juz, the Tanzil text.'];
STATIC['/asma-ul-husna'] = ['अस्मा-उल-हुस्ना · 99 Names of Allah', 'अल्लाह के 99 नाम अरबी, उच्चारण, मतलब और हवालों के साथ। The 99 Names of Allah with Arabic, transliteration, meaning and references.'];
STATIC['/learn'] = ['सीखें · Learn', 'हदीस, दुआएँ, लेख, सवाल-जवाब और रोज़ के काम एक जगह। Hadith, duas, articles, questions and answers and daily tools in one place.'];
STATIC['/dua'] = ['दुआ और अज़कार · Duas and adhkar', 'सुबह-शाम के अज़कार, नमाज़ के बाद के ज़िक्र और रोज़ की दुआएँ - अरबी, उच्चारण, मतलब और हवाले के साथ। Morning and evening adhkar and everyday duas with Arabic, transliteration, meaning and reference.'];
for (const [k, [hi, en]] of Object.entries(DUA)) STATIC['/dua/' + k] = [`${hi} · ${en}`, `${hi} (${en}) - अरबी, रोमन उच्चारण, अंग्रेज़ी मतलब और हवाले के साथ। ${en} in Arabic with transliteration, English meaning and reference.`];
// farz, wajib, sunnat ... shown in pictures (public/js/rulingsdata.js, public/data/rulings): one page per kind of ruling
const ACTS = KINDS.flatMap(({ k }) => JSON.parse(gunzipSync(readFileSync(new URL(`../public/data/rulings/${k}.json.gz`, import.meta.url)))).map(a => ({ ...a, k })));
const RULINGS = { farz: ['फ़र्ज़', 'Farz'], wajib: ['वाजिब', 'Wajib'], sunnat: ['सुन्नत', 'Sunnat'], mustahab: ['मुस्तहब और नफ़्ल', 'Mustahab and nafl'], halal: ['हलाल और जायज़', 'Halal'], makruh: ['मकरूह', 'Makruh'], haram: ['हराम', 'Haram'] };
STATIC['/rulings'] = ['फ़र्ज़, वाजिब, सुन्नत, हलाल, हराम · Farz, Wajib, Sunnat, Halal, Haram', 'कौन सा काम फ़र्ज़, वाजिब, सुन्नत, मुस्तहब, हलाल, मकरूह या हराम है - तस्वीर, हिंदी, उर्दू, अंग्रेज़ी नाम और हवाले के साथ। Which act is farz, wajib, sunnat, halal, makruh or haram, in pictures with references (Hanafi fiqh).'];
for (const [k, [hi, en]] of Object.entries(RULINGS)) STATIC['/rulings/' + k] = [`${hi} काम तस्वीरों में · ${en} acts in pictures`, `${hi} काम तस्वीर, हिंदी, उर्दू, अंग्रेज़ी नाम और हवाले के साथ, फ़िक़्ह हनफ़ी के मुताबिक़। ${en} acts in pictures, named in Hindi, Urdu and English, with references (Hanafi fiqh).`];
// the articles of the library (data/articles, packed into public/data/articles): one page each, Hindi and English
export const LIBRARY = new Map(JSON.parse(gunzipSync(readFileSync(new URL('../public/data/articles/index.json.gz', import.meta.url)))).map(a => [a.s, a]));
const SITEMAP_STATIC = ['/', '/qa', '/explore', '/scholars', '/ulama', '/categories', '/reels', '/premium', '/privacy', '/terms', '/refund', '/contact', '/delete-account', '/daily', '/prayer', '/calendar', '/tasbeeh', '/qibla', '/zakat', '/wallpapers', '/namaz', '/ramadan', '/quiz', '/hifz', '/mosques', '/hadith', ...Object.keys(HADITH).map(k => '/hadith/' + k), '/learn', '/rulings', ...Object.keys(RULINGS).map(k => '/rulings/' + k), ...ACTS.map(a => `/rulings/${a.k}/${a.id}`), '/asma-ul-husna', '/quran', ...Array.from({ length: 114 }, (_, i) => '/quran/' + (i + 1)), '/dua', ...Object.keys(DUA).map(k => '/dua/' + k)];

class TtlCache {
  constructor(max, ttl) { this.max = max; this.ttl = ttl; this.m = new Map(); }
  get(k) { const e = this.m.get(k); if (!e) return undefined; if (e.t < Date.now()) { this.m.delete(k); return undefined; } return e.v; }
  set(k, v) { if (this.m.size >= this.max) this.m.delete(this.m.keys().next().value); this.m.set(k, { v, t: Date.now() + this.ttl }); }
}

export function seo(cfg, sb) {
  // the book numbers of each hadith collection, read once from public/data/hadith/<c>/index.json
  let surahs;
  const surahInfo = n => {
    if (surahs === undefined) { try { surahs = JSON.parse(readFileSync(path.join(cfg.publicDir || new URL('../public', import.meta.url).pathname, 'data', 'quran', 'index.json'), 'utf8')).surahs; } catch { surahs = []; } }
    return surahs[n - 1];
  };
  const hadithBooks = new Map();
  const booksOf = c => {
    if (!hadithBooks.has(c)) {
      let books = new Map();
      try { books = new Map(JSON.parse(readFileSync(path.join(cfg.publicDir || new URL('../public', import.meta.url).pathname, 'data', 'hadith', c, 'index.json'), 'utf8')).books.map(b => [b.n, b.title])); } catch { /* no data */ }
      hadithBooks.set(c, books);
    }
    return hadithBooks.get(c);
  };
  const bookTitle = (c, n) => booksOf(c).get(n);
  // every book page of the collections with more than one book (a one-book collection is its own collection page)
  let bookPages;
  const hadithBookPages = () => bookPages ??= Object.keys(HADITH).flatMap(c => {
    const ns = [...booksOf(c).keys()].filter(n => Number.isInteger(n) && n >= 0 && n <= 999);
    return ns.length > 1 ? ns.map(n => `/hadith/${c}/${n}`) : [];
  });
  const cache = new TtlCache(1000, 5 * 60_000), mapCache = new TtlCache(1, 10 * 60_000);
  const ready = () => cfg.supabaseReady && sb;

  // one public read; null when missing, undefined when the database could not be asked (not cached)
  async function rows(q) {
    try { const r = await sb.selectPublic(q); return r.ok && Array.isArray(r.data) ? r.data : undefined; } catch { return undefined; }
  }
  async function cached(key, load) {
    const hit = cache.get(key); if (hit !== undefined) return hit;
    const v = await load(); if (v !== undefined) cache.set(key, v);
    return v;
  }

  const question = id => cached('q:' + id, async () => {
    const q = await rows(`question_feed?id=eq.${id}&select=title,body,created_at,answers_count,asker_name&limit=1`);
    if (q === undefined) return undefined;
    if (!q[0]) return null;
    const ans = (await rows(`answers?question_id=eq.${id}&status=eq.published&select=id,body,scholar_id,helpful_count,created_at&order=created_at&limit=10`)) || [];
    const ids = [...new Set(ans.map(a => a.scholar_id).filter(x => UUID.test(String(x))))];
    const names = ids.length ? (await rows(`scholar_directory?id=in.(${ids.join(',')})&select=id,display_name`)) || [] : [];
    return { ...q[0], answers: ans, names: new Map(names.map(n => [n.id, n.display_name])) };
  });
  const article = id => cached('a:' + id, async () => {
    const r = await rows(`article_feed?id=eq.${id}&select=title,summary,body,author_name,lang,published_at,updated_at&limit=1`);
    return r === undefined ? undefined : r[0] || null;
  });
  const scholar = id => cached('s:' + id, async () => {
    const r = await rows(`scholar_directory?id=eq.${id}&select=display_name,qualifications,bio,specialties,answers_count&limit=1`);
    return r === undefined ? undefined : r[0] || null;
  });
  const category = slug => cached('c:' + slug, async () => {
    const r = await rows(`categories?slug=eq.${slug}&active=eq.true&select=id,slug,name_hi,name_en,description_hi,description_en,parent_id,is_group&limit=1`);
    return r === undefined ? undefined : r[0] || null;
  });

  // what the page is: { title, desc, type, data: [json-ld], noindex }
  async function describe(p, origin, known) {
    if (!known || PRIVATE_RE.test(p)) return { noindex: true };
    const url = origin + p;
    const org = { '@type': 'Organization', name: SITE, alternateName: ['Alfrzo', 'Alfrzo Ilm App'], url: origin + '/', logo: origin + '/icons/icon-512.png',
      description: 'Ask your Islamic questions and get answers from verified scholars. Private and anonymous.' };
    if (p === '/') {
      return { data: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE, alternateName: 'Alfrzo', url: origin + '/', inLanguage: ['hi', 'en'],
        potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: origin + '/search?q={search_term_string}' }, 'query-input': 'required name=search_term_string' } },
      { '@context': 'https://schema.org', ...org }] };
    }
    if (STATIC[p]) return { title: STATIC[p][0], desc: STATIC[p][1] };

    let m;
    // one act with its ruling (/rulings/sunnat/miswak), named from public/data/rulings
    if ((m = /^\/rulings\/([^/]+)\/([^/]+)$/.exec(p))) {
      const a = ACTS.find(x => x.id === m[2] && x.k === m[1]), k = a && KINDS.find(x => x.k === a.k);
      if (!a) return { noindex: true };
      return { title: `${a.name[0]} - ${k.name[0]} · ${a.name[2]}`, desc: clip(`${a.text[0]} ${a.name[1]} (${k.name[1]})। ${a.ro}: ${a.text[2]}`, 300) };
    }
    if (/^\/(dua|rulings)\/[^/]+\/?$/.test(p)) return { noindex: true };   // not one of the dua or ruling sections (those are in STATIC)
    // hadith: a known collection and a book number; anything else under /hadith is not indexed
    if ((m = /^\/hadith\/([^/]+)(?:\/([^/]+))?\/?$/.exec(p))) {
      const c = HADITH[m[1]];
      if (!c || (m[2] !== undefined && !/^(0|[1-9]\d{0,2})$/.test(m[2]))) return { noindex: true };
      if (m[2] === undefined) return { title: STATIC['/hadith/' + m[1]][0], desc: STATIC['/hadith/' + m[1]][1] };
      const bt = bookTitle(m[1], +m[2]);
      if (bt === undefined) return { noindex: true };
      return { title: `${bt ? bt + ' · ' : ''}${c[1]} ${m[2]}`, desc: `${c[0]} (${c[1]}), अध्याय ${m[2]}: सभी हदीसें अरबी में, नंबर के साथ। Book ${m[2]} of ${c[1]}: every hadith in Arabic with its number.` };
    }
    // the Quran: one page per surah (1-114), named from public/data/quran/index.json
    if ((m = /^\/quran\/([^/]+)\/?$/.exec(p))) {
      const x = /^[1-9]\d{0,2}$/.test(m[1]) ? surahInfo(+m[1]) : undefined;
      if (!x) return { noindex: true };
      return { title: `सूरह ${x.name} (${x.n}) · Surah ${x.name} - ${x.en}`, desc: `सूरह ${x.name} (${x.ar}) अरबी में - ${x.ayas} आयतें, ${x.rev === 'makki' ? 'मक्की' : 'मदनी'}। Surah ${x.name} (${x.en}) in Arabic: ${x.ayas} verses, ${x.rev === 'makki' ? 'Makki' : 'Madani'}.` };
    }
    if ((m = /^\/q\/([^/]+)$/.exec(p))) {
      if (!UUID.test(m[1])) return { noindex: true };   // never a real page
      if (!ready()) return {};
      const q = await question(m[1]);
      // not a published question (unknown, private, under review or deleted): the app still opens it for the person
      // allowed to see it, but search engines must not index the page
      if (!q) return { noindex: q === null };
      const author = n => n ? { '@type': 'Person', name: n } : undefined;
      const answers = q.answers.map(a => ({ '@type': 'Answer', text: clip(a.body, 2000), dateCreated: a.created_at, upvoteCount: a.helpful_count || 0,
        url: `${url}#a-${a.id}`, author: q.names.get(a.scholar_id) ? { '@type': 'Person', name: q.names.get(a.scholar_id), url: `${origin}/scholar/${a.scholar_id}` } : org }));
      return { title: clip(q.title, 70), desc: clip(q.body || q.title, 155), type: 'article',
        data: [{ '@context': 'https://schema.org', '@type': 'QAPage', mainEntity: { '@type': 'Question', name: clip(q.title, 200), text: clip(q.body || q.title, 2000),
          dateCreated: q.created_at, answerCount: answers.length, author: author(q.asker_name), suggestedAnswer: answers.length ? answers : undefined } }] };
    }
    if ((m = /^\/articles\/([^/]+)$/.exec(p))) {
      const l = LIBRARY.get(m[1]);
      if (l) {
        const image = `${origin}/img/articles/${l.s}.webp`;
        return { title: `${l.t.hi} · ${l.t.en}`, desc: clip(`${l.x.hi} ${l.x.en}`, 300), type: 'article', image: [image, 1024, 576],
          data: [{ '@context': 'https://schema.org', '@type': 'Article', headline: clip(l.t.hi, 110), alternativeHeadline: clip(l.t.en, 110), description: clip(l.x.en, 300), inLanguage: ['hi', 'en'],
            datePublished: l.d, dateModified: l.d, keywords: l.g.join(', '), author: { '@type': 'Organization', name: SITE, url: origin + '/' }, publisher: org, mainEntityOfPage: url, image }] };
      }
      if (!UUID.test(m[1])) return { noindex: true };   // never a real page
      if (!ready()) return {};
      const a = await article(m[1]);
      if (!a) return { noindex: a === null };
      return { title: clip(a.title, 70), desc: clip(a.summary || a.body || a.title, 155), type: 'article',
        data: [{ '@context': 'https://schema.org', '@type': 'Article', headline: clip(a.title, 110), description: clip(a.summary || a.body, 300),
          inLanguage: a.lang || undefined, datePublished: a.published_at, dateModified: a.updated_at || a.published_at,
          author: { '@type': 'Person', name: a.author_name || SITE }, publisher: org, mainEntityOfPage: url, image: origin + '/img/og.jpg' }] };
    }
    if ((m = /^\/scholar\/([^/]+)$/.exec(p))) {
      if (!UUID.test(m[1])) return { noindex: true };   // never a real page
      if (!ready()) return {};
      const s = await scholar(m[1]);
      if (!s) return { noindex: s === null };
      return { title: clip(s.display_name, 60), desc: clip(`${s.qualifications || ''} ${s.bio || ''}`, 155) || STATIC['/scholars'][1], type: 'profile',
        data: [{ '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': 'Person', name: s.display_name, url,
          description: clip(s.bio || s.qualifications, 300) || undefined, jobTitle: clip(s.qualifications, 120) || undefined,
          knowsAbout: Array.isArray(s.specialties) && s.specialties.length ? s.specialties.slice(0, 10) : undefined } }] };
    }
    if ((m = /^\/c\/([^/]+)(?:\/([^/]+))?$/.exec(p))) {
      const slug = m[2] || m[1];
      if (!SLUG.test(m[1]) || (m[2] && !SLUG.test(m[2]))) return { noindex: true };
      if (!ready()) return {};
      const c = await category(slug);
      if (!c) return { noindex: c === null };
      return { title: `${c.name_hi} · ${c.name_en}`, desc: clip(`${c.description_hi || ''} ${c.description_en || ''}`, 155) || STATIC['/categories'][1] };
    }
    return {};
  }

  // Replaces the <!--seo:start-->…<!--seo:end--> block of index.html
  async function head(html, pathname, origin, known = true) {
    const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    const d = await describe(p, origin, known);
    const title = d.title ? `${d.title} · ${SITE}` : DEFAULT_TITLE, desc = d.desc || DEFAULT_DESC;
    const url = origin + p, [image, w, ht] = d.image || [origin + '/img/og.jpg', 1200, 630];
    const block = ['<!--seo:start-->', `<title>${esc(title)}</title>`, `<meta name="description" content="${esc(desc)}">`,
      d.noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`,
      `<meta property="og:type" content="${d.type || 'website'}">`, `<meta property="og:site_name" content="${SITE}">`,
      `<meta property="og:title" content="${esc(title)}">`, `<meta property="og:description" content="${esc(clip(desc, 200))}">`,
      `<meta property="og:url" content="${esc(url)}">`, `<meta property="og:image" content="${esc(image)}">`,
      `<meta property="og:image:width" content="${w}"><meta property="og:image:height" content="${ht}">`,
      `<meta property="og:image:alt" content="${SITE}">`, '<meta property="og:locale" content="hi_IN"><meta property="og:locale:alternate" content="en_IN">',
      '<meta name="twitter:card" content="summary_large_image">',
      ...(d.noindex ? [] : (d.data || []).map(ld)), '<!--seo:end-->'].join('\n');
    return html.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/, () => block);
  }

  async function sitemap(origin) {
    let dyn = mapCache.get('dyn');
    if (!dyn) {
      dyn = [];
      if (ready()) {
        const [qs, arts, schs, cats] = await Promise.all([
          rows('question_feed?select=id,created_at&order=created_at.desc&limit=2000'),
          rows('article_feed?select=id,updated_at,published_at&order=published_at.desc&limit=1000'),
          rows('scholar_directory?select=id&limit=1000'),
          rows('categories?select=id,slug,parent_id,is_group&active=eq.true&limit=500'),
        ]);
        for (const q of qs || []) if (UUID.test(String(q.id))) dyn.push(['/q/' + q.id, q.created_at]);
        for (const a of arts || []) if (UUID.test(String(a.id))) dyn.push(['/articles/' + a.id, a.updated_at || a.published_at]);
        for (const s of schs || []) if (UUID.test(String(s.id))) dyn.push(['/scholar/' + s.id]);
        const byId = new Map((cats || []).map(c => [c.id, c]));
        for (const c of cats || []) {
          if (!SLUG.test(String(c.slug))) continue;
          if (c.is_group) dyn.push(['/c/' + c.slug]);
          else if (byId.get(c.parent_id)?.is_group && SLUG.test(String(byId.get(c.parent_id).slug))) dyn.push([`/c/${byId.get(c.parent_id).slug}/${c.slug}`]);
        }
        if (qs === undefined && arts === undefined && schs === undefined && cats === undefined) { /* database unreachable: static pages only, try again next time */ }
        else mapCache.set('dyn', dyn);
      }
    }
    const u = (loc, last) => `<url><loc>${esc(origin + loc)}</loc>${last ? `<lastmod>${esc(String(last).slice(0, 10))}</lastmod>` : ''}</url>`;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...SITEMAP_STATIC, ...hadithBookPages()].map(p => u(p)).join('\n')}\n${[...LIBRARY.values()].map(a => u('/articles/' + a.s, a.d)).join('\n')}\n${dyn.map(([p, l]) => u(p, l)).join('\n')}\n</urlset>\n`;
  }

  return { head, sitemap };
}
