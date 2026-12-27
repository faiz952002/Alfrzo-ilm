// /rulings: everyday acts with their ruling in Hanafi fiqh, each with its picture (public/img/rulings/<id>.webp, see
// docs/RULING_IMAGES.md). The acts are in data/rulings/<kind>.json (one per line); the site loads the packed copy
// public/data/rulings/<kind>.json.gz: after a change run "node data/rulings/pack.mjs".
//   id, g = group, ro = name in Roman letters, name / text / sub = [hi, ur, en], ref (and 'also', a second one) =
//   ['q', surah, verse] or [collection, book, hadith number], ph = [photographer, page of the photo] (CC BY 2.0)
// Every act names one verse or hadith, checked against the Arabic text kept in public/data (tests/rulings.test.mjs).
// NOT YET REVIEWED BY A SCHOLAR: the page says so; set REVIEWED once one has.
// Hadith numbers are this site's numbers. Sahih Muslim is numbered differently in the dataset, so it is not used here.
export const REVIEWED = false;

// [hi, ur, en, ar] (the acts themselves have no Arabic yet: Arabic pages show their English); ro = the name in Roman letters; ayah = a verse for the page's banner; 'do' = an act to do, false = one to avoid
export const KINDS = [
  { k: 'farz', do: true, tag: ['अनिवार्य', 'لازم', 'Obligatory', 'إلزامي'], ayah: ['q', 2, 43], name: ['फ़र्ज़', 'فرض', 'Farz', 'فرض'], mean: ['अल्लाह का पक्का हुक्म। करना ज़रूरी है, छोड़ना बड़ा गुनाह है।', 'اللہ کا قطعی حکم۔ کرنا لازم ہے، چھوڑنا بڑا گناہ ہے۔', 'A definite command of Allah. It must be done; leaving it is a major sin.', 'أمر قطعي من الله. يجب فعله، وتركه من كبائر الذنوب.'] },
  { k: 'wajib', do: true, tag: ['ज़रूरी', 'ضروری', 'Necessary', 'لازم'], ayah: ['q', 108, 2], name: ['वाजिब', 'واجب', 'Wajib', 'واجب'], mean: ['करना ज़रूरी है, दर्जा फ़र्ज़ के बाद है। बिना उज़्र छोड़ना गुनाह है।', 'کرنا ضروری ہے، درجہ فرض کے بعد ہے۔ بلا عذر چھوڑنا گناہ ہے۔', 'Necessary, one step below farz. Leaving it without an excuse is a sin.', 'لازم، ومنزلته بعد الفرض. تركه بلا عذر إثم.'] },
  { k: 'sunnat', do: true, tag: ['नबी ﷺ का तरीक़ा', 'نبی ﷺ کا طریقہ', 'The way of the Prophet ﷺ', 'هدي النبي ﷺ'], ayah: ['q', 33, 21], name: ['सुन्नत', 'سنت', 'Sunnat', 'سنة'], mean: ['नबी ﷺ का तरीक़ा। करने पर सवाब है। मुअक्कदा सुन्नत छोड़ने की आदत बनाना बुरा है।', 'نبی ﷺ کا طریقہ۔ کرنے پر ثواب ہے۔ سنتِ مؤکدہ چھوڑنے کی عادت بنانا بُرا ہے۔', 'The way of the Prophet ﷺ. Doing it is rewarded. Making a habit of leaving an emphasised sunnat is blameworthy.', 'هدي النبي ﷺ. يُثاب فاعله. واعتياد ترك السنة المؤكدة مذموم.'] },
  { k: 'mustahab', do: true, tag: ['पसंदीदा', 'پسندیدہ', 'Recommended', 'مستحسن'], ayah: ['q', 17, 79], name: ['मुस्तहब / नफ़्ल', 'مستحب / نفل', 'Mustahab / Nafl', 'مستحب / نفل'], mean: ['पसंदीदा काम। करने पर सवाब है, न करने पर गुनाह नहीं।', 'پسندیدہ عمل۔ کرنے پر ثواب ہے، نہ کرنے پر گناہ نہیں۔', 'Liked and rewarded. There is no sin in leaving it.', 'عمل محبوب يُثاب فاعله، ولا إثم في تركه.'] },
  { k: 'halal', do: true, tag: ['जायज़', 'جائز', 'Permitted', 'مباح'], ayah: ['q', 2, 168], name: ['हलाल / जायज़', 'حلال / جائز', 'Halal', 'حلال / جائز'], mean: ['शरीअत ने इसकी इजाज़त दी है। करना जायज़ है, इसमें गुनाह नहीं।', 'شریعت نے اس کی اجازت دی ہے۔ کرنا جائز ہے، اس میں گناہ نہیں۔', 'Allowed by the Shariah. It may be done and there is no sin in it.', 'أباحته الشريعة. يجوز فعله ولا إثم فيه.'] },
  { k: 'makruh', do: false, tag: ['नापसंदीदा', 'ناپسندیدہ', 'Disliked', 'غير مستحسن'], ayah: ['q', 7, 31], name: ['मकरूह', 'مکروہ', 'Makruh', 'مكروه'], mean: ['नापसंदीदा काम, इससे बचें। इसके दो दर्जे हैं: तहरीमी (सख़्त) और तंज़ीही (हल्का)।', 'ناپسندیدہ عمل، اس سے بچیں۔ اس کے دو درجے ہیں: تحریمی (سخت) اور تنزیہی (ہلکا)۔', 'Disliked, to be avoided. It has two levels: tahrimi (serious) and tanzihi (lighter).', 'عمل غير مستحسن ينبغي اجتنابه. وهو درجتان: تحريمي (شديد) وتنزيهي (أخف).'] },
  { k: 'haram', do: false, tag: ['मना किया हुआ', 'ممنوع', 'Forbidden', 'ممنوع'], ayah: ['q', 5, 90], name: ['हराम', 'حرام', 'Haram', 'حرام'], mean: ['अल्लाह ने मना किया है। करना बड़ा गुनाह है, छोड़ना ज़रूरी है।', 'اللہ نے منع کیا ہے۔ کرنا بڑا گناہ ہے، چھوڑنا لازم ہے۔', 'Forbidden by Allah. Doing it is a major sin; it must be left.', 'نهى الله عنه. فعله من كبائر الذنوب، ويجب تركه.'] },
];

export const SOURCES = { q: ['क़ुरआन', 'قرآن', 'Quran', 'القرآن'], bukhari: ['सहीह बुख़ारी', 'صحیح بخاری', 'Sahih al-Bukhari', 'صحيح البخاري'], abudawud: ['सुनन अबू दाऊद', 'سنن ابو داؤد', 'Sunan Abu Dawud', 'سنن أبي داود'],
  tirmidhi: ['जामे तिर्मिज़ी', 'جامع ترمذی', 'Jami at-Tirmidhi', 'جامع الترمذي'], nasai: ['सुनन नसाई', 'سنن نسائی', 'Sunan an-Nasai', 'سنن النسائي'], ibnmajah: ['सुनन इब्न माजा', 'سنن ابن ماجہ', 'Sunan Ibn Majah', 'سنن ابن ماجه'] };
// the parts of a ruling with many acts
export const GROUPS = {
  namaz: ['नमाज़', 'نماز', 'Prayer', 'الصلاة'],
  wuzu: ['वुज़ू और सफ़ाई', 'وضو اور صفائی', 'Wudu and cleanliness', 'الوضوء والطهارة'],
  ghusl: ['ग़ुस्ल और तयम्मुम', 'غسل اور تیمم', 'Ghusl and tayammum', 'الغسل والتيمم'],
  juma: ['जुमा और ईद', 'جمعہ اور عید', 'Jumuah and Eid', 'الجمعة والعيد'],
  roza: ['रोज़ा', 'روزہ', 'Fasting', 'الصيام'],
  zakat: ['ज़कात', 'زکوٰۃ', 'Zakat', 'الزكاة'],
  hajj: ['हज और उमरा', 'حج اور عمرہ', 'Hajj and Umrah', 'الحج والعمرة'],
  qurbani: ['क़ुर्बानी', 'قربانی', 'Sacrifice', 'الأضحية'],
  kaffara: ['मन्नत और कफ़्फ़ारा', 'منت اور کفارہ', 'Vows and expiation', 'النذور والكفارات'],
  quran: ['क़ुरआन', 'قرآن', 'Quran', 'القرآن'],
  imaan: ['ईमान', 'ایمان', 'Faith', 'الإيمان'],
  ibadat: ['इबादत', 'عبادت', 'Worship', 'العبادة'],
  ilm: ['इल्म', 'علم', 'Knowledge', 'العلم'],
  khana: ['खाना-पीना', 'کھانا پینا', 'Food and drink', 'الطعام والشراب'],
  gosht: ['गोश्त', 'گوشت', 'Meat', 'اللحوم'],
  libas: ['लिबास', 'لباس', 'Clothing', 'اللباس'],
  neend: ['सोना-जागना', 'سونا جاگنا', 'Sleep', 'النوم'],
  safar: ['सफ़र', 'سفر', 'Travel', 'السفر'],
  ghar: ['घर-परिवार', 'گھر خاندان', 'Home and family', 'البيت والأسرة'],
  rishte: ['रिश्ते', 'رشتے', 'Family ties', 'صلة الأقارب'],
  adab: ['आदाब', 'آداب', 'Manners', 'الآداب'],
  samaj: ['समाज', 'معاشرہ', 'Society', 'المجتمع'],
  kamai: ['कमाई', 'کمائی', 'Earning', 'الكسب'],
  maal: ['माल', 'مال', 'Money', 'المال'],
  zubaan: ['ज़बान', 'زبان', 'Speech', 'اللسان'],
  dil: ['दिल', 'دل', 'The heart', 'القلب'],
  haya: ['हया', 'حیا', 'Modesty', 'الحياء'],
  jaan: ['जान की हिफ़ाज़त', 'جان کی حفاظت', 'Protecting life', 'حفظ النفس'],
  janaza: ['जनाज़ा', 'جنازہ', 'Funeral', 'الجنازة'],
  khel: ['खेल और शौक़', 'کھیل اور شوق', 'Sport and pastimes', 'اللعب والهوايات'],
  sehat: ['सेहत', 'صحت', 'Health', 'الصحة'],
  aasani: ['आसानियाँ', 'آسانیاں', 'Concessions', 'الرخص'],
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
