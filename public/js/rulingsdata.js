// /rulings: everyday acts with their ruling in Hanafi fiqh, each with its picture (public/img/rulings/<id>.webp, see
// docs/RULING_IMAGES.md). The acts are in data/rulings/<kind>.json (one per line); the site loads the packed copy
// public/data/rulings/<kind>.json.gz: after a change run "node data/rulings/pack.mjs".
//   id, g = group, ro = name in Roman letters, name / text / sub = [hi, ur, en], ref (and 'also', a second one) =
//   ['q', surah, verse] or [collection, book, hadith number], ph = [photographer, page of the photo] (CC BY 2.0)
// Every act names one verse or hadith, checked against the Arabic text kept in public/data (tests/rulings.test.mjs).
// NOT YET REVIEWED BY A SCHOLAR: the page says so; set REVIEWED once one has.
// Hadith numbers are this site's numbers. Sahih Muslim is numbered differently in the dataset, so it is not used here.
export const REVIEWED = false;

// [hi, ur, en]; ro = the name in Roman letters; ayah = a verse for the page's banner; 'do' = an act to do, false = one to avoid
export const KINDS = [
  { k: 'farz', do: true, tag: ['अनिवार्य', 'لازم', 'Obligatory'], ayah: ['q', 2, 43], name: ['फ़र्ज़', 'فرض', 'Farz'], mean: ['अल्लाह का पक्का हुक्म। करना ज़रूरी है, छोड़ना बड़ा गुनाह है।', 'اللہ کا قطعی حکم۔ کرنا لازم ہے، چھوڑنا بڑا گناہ ہے۔', 'A definite command of Allah. It must be done; leaving it is a major sin.'] },
  { k: 'wajib', do: true, tag: ['ज़रूरी', 'ضروری', 'Necessary'], ayah: ['q', 108, 2], name: ['वाजिब', 'واجب', 'Wajib'], mean: ['करना ज़रूरी है, दर्जा फ़र्ज़ के बाद है। बिना उज़्र छोड़ना गुनाह है।', 'کرنا ضروری ہے، درجہ فرض کے بعد ہے۔ بلا عذر چھوڑنا گناہ ہے۔', 'Necessary, one step below farz. Leaving it without an excuse is a sin.'] },
  { k: 'sunnat', do: true, tag: ['नबी ﷺ का तरीक़ा', 'نبی ﷺ کا طریقہ', 'The way of the Prophet ﷺ'], ayah: ['q', 33, 21], name: ['सुन्नत', 'سنت', 'Sunnat'], mean: ['नबी ﷺ का तरीक़ा। करने पर सवाब है। मुअक्कदा सुन्नत छोड़ने की आदत बनाना बुरा है।', 'نبی ﷺ کا طریقہ۔ کرنے پر ثواب ہے۔ سنتِ مؤکدہ چھوڑنے کی عادت بنانا بُرا ہے۔', 'The way of the Prophet ﷺ. Doing it is rewarded. Making a habit of leaving an emphasised sunnat is blameworthy.'] },
  { k: 'mustahab', do: true, tag: ['पसंदीदा', 'پسندیدہ', 'Recommended'], ayah: ['q', 17, 79], name: ['मुस्तहब / नफ़्ल', 'مستحب / نفل', 'Mustahab / Nafl'], mean: ['पसंदीदा काम। करने पर सवाब है, न करने पर गुनाह नहीं।', 'پسندیدہ عمل۔ کرنے پر ثواب ہے، نہ کرنے پر گناہ نہیں۔', 'Liked and rewarded. There is no sin in leaving it.'] },
  { k: 'halal', do: true, tag: ['जायज़', 'جائز', 'Permitted'], ayah: ['q', 2, 168], name: ['हलाल / जायज़', 'حلال / جائز', 'Halal'], mean: ['शरीअत ने इसकी इजाज़त दी है। करना जायज़ है, इसमें गुनाह नहीं।', 'شریعت نے اس کی اجازت دی ہے۔ کرنا جائز ہے، اس میں گناہ نہیں۔', 'Allowed by the Shariah. It may be done and there is no sin in it.'] },
  { k: 'makruh', do: false, tag: ['नापसंदीदा', 'ناپسندیدہ', 'Disliked'], ayah: ['q', 7, 31], name: ['मकरूह', 'مکروہ', 'Makruh'], mean: ['नापसंदीदा काम, इससे बचें। इसके दो दर्जे हैं: तहरीमी (सख़्त) और तंज़ीही (हल्का)।', 'ناپسندیدہ عمل، اس سے بچیں۔ اس کے دو درجے ہیں: تحریمی (سخت) اور تنزیہی (ہلکا)۔', 'Disliked, to be avoided. It has two levels: tahrimi (serious) and tanzihi (lighter).'] },
  { k: 'haram', do: false, tag: ['मना किया हुआ', 'ممنوع', 'Forbidden'], ayah: ['q', 5, 90], name: ['हराम', 'حرام', 'Haram'], mean: ['अल्लाह ने मना किया है। करना बड़ा गुनाह है, छोड़ना ज़रूरी है।', 'اللہ نے منع کیا ہے۔ کرنا بڑا گناہ ہے، چھوڑنا لازم ہے۔', 'Forbidden by Allah. Doing it is a major sin; it must be left.'] },
];

export const SOURCES = { q: ['क़ुरआन', 'قرآن', 'Quran'], bukhari: ['सहीह बुख़ारी', 'صحیح بخاری', 'Sahih al-Bukhari'], abudawud: ['सुनन अबू दाऊद', 'سنن ابو داؤد', 'Sunan Abu Dawud'],
  tirmidhi: ['जामे तिर्मिज़ी', 'جامع ترمذی', 'Jami at-Tirmidhi'], nasai: ['सुनन नसाई', 'سنن نسائی', 'Sunan an-Nasai'], ibnmajah: ['सुनन इब्न माजा', 'سنن ابن ماجہ', 'Sunan Ibn Majah'] };
// the parts of a ruling with many acts
export const GROUPS = {
  namaz: ['नमाज़', 'نماز', 'Prayer'],
  wuzu: ['वुज़ू और सफ़ाई', 'وضو اور صفائی', 'Wudu and cleanliness'],
  ghusl: ['ग़ुस्ल और तयम्मुम', 'غسل اور تیمم', 'Ghusl and tayammum'],
  juma: ['जुमा और ईद', 'جمعہ اور عید', 'Jumuah and Eid'],
  roza: ['रोज़ा', 'روزہ', 'Fasting'],
  zakat: ['ज़कात', 'زکوٰۃ', 'Zakat'],
  hajj: ['हज और उमरा', 'حج اور عمرہ', 'Hajj and Umrah'],
  qurbani: ['क़ुर्बानी', 'قربانی', 'Sacrifice'],
  kaffara: ['मन्नत और कफ़्फ़ारा', 'منت اور کفارہ', 'Vows and expiation'],
  quran: ['क़ुरआन', 'قرآن', 'Quran'],
  imaan: ['ईमान', 'ایمان', 'Faith'],
  ibadat: ['इबादत', 'عبادت', 'Worship'],
  ilm: ['इल्म', 'علم', 'Knowledge'],
  khana: ['खाना-पीना', 'کھانا پینا', 'Food and drink'],
  gosht: ['गोश्त', 'گوشت', 'Meat'],
  libas: ['लिबास', 'لباس', 'Clothing'],
  neend: ['सोना-जागना', 'سونا جاگنا', 'Sleep'],
  safar: ['सफ़र', 'سفر', 'Travel'],
  ghar: ['घर-परिवार', 'گھر خاندان', 'Home and family'],
  rishte: ['रिश्ते', 'رشتے', 'Family ties'],
  adab: ['आदाब', 'آداب', 'Manners'],
  samaj: ['समाज', 'معاشرہ', 'Society'],
  kamai: ['कमाई', 'کمائی', 'Earning'],
  maal: ['माल', 'مال', 'Money'],
  zubaan: ['ज़बान', 'زبان', 'Speech'],
  dil: ['दिल', 'دل', 'The heart'],
  haya: ['हया', 'حیا', 'Modesty'],
  jaan: ['जान की हिफ़ाज़त', 'جان کی حفاظت', 'Protecting life'],
  janaza: ['जनाज़ा', 'جنازہ', 'Funeral'],
  khel: ['खेल और शौक़', 'کھیل اور شوق', 'Sport and pastimes'],
  sehat: ['सेहत', 'صحت', 'Health'],
  aasani: ['आसानियाँ', 'آسانیاں', 'Concessions'],
};
// the acts of one ruling, loaded once
const memo = new Map();
export const loadActs = k => {
  if (!memo.has(k)) memo.set(k, fetch(`/data/rulings/${k}.json.gz`).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(l => l.map(a => ({ ...a, k }))).catch(e => { memo.delete(k); throw e; }));
  return memo.get(k);
};
export const loadAllActs = () => Promise.all(KINDS.map(x => loadActs(x.k))).then(l => l.flat());
export const isKind = k => KINDS.some(x => x.k === k);
export const refHref = ([a, b, n]) => a === 'q' ? `/quran/${b}#v-${n}` : `/hadith/${a}/${b}#h-${n}`;
