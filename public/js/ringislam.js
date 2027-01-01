// 100 Islamic-style ringtones, in five groups: daff, humming voices (no instrument), ney, oud, and nature with a light daff.
// Like the first 20 (js/ringtones.js) they are made on the device from waves and noise when they are needed: old rhythms
// (iqa'at) and melodies in the maqam scales, composed for this app. No recording, nothing under anyone's copyright.
// No verse, no adhan, no dua and no name of Allah or of the Prophet ﷺ is used in a sound or a name, out of respect.
// One line each: id|scale|ms of one step|rhythm|deepest note in Hz|melody|English|Hindi|Urdu|Arabic
//   rhythm: D deep beat, T bright beat, k light beat, . silence.   melody: steps of the scale (7 = octave), - one step longer, r silence
const RATE = 22050;   // samples a second, the same as in js/ringtones.js
const SCALE = { bayati: [0, 150, 300, 500, 700, 800, 1000], hijaz: [0, 100, 400, 500, 700, 800, 1000], rast: [0, 200, 350, 500, 700, 900, 1050], nahawand: [0, 200, 300, 500, 700, 800, 1000], kurd: [0, 100, 300, 500, 700, 800, 1000], ajam: [0, 200, 400, 500, 700, 900, 1100], saba: [0, 150, 300, 400, 700, 800, 1000], penta: [0, 200, 400, 700, 900] };
const DATA = {
  daff: `
joy||150|DT.TD.T.DT.TDkT.|190||Daff of joy|ख़ुशी का दफ़|خوشی کا دف|دُفّ الفرح
eid||140|DD.TD.T.DD.TDkTk|200||Daff of Eid|ईद का दफ़|عید کا دف|دُفّ العيد
nikah||160|DT.DD.T.DTkDD.Tk|185||Daff of the nikah|निकाह का दफ़|نکاح کا دف|دُفّ النكاح
caravan||170|D..kD.T.D..kDkT.|170||The caravan|क़ाफ़िला|قافلہ|القافلة
riders||120|D..kD.T.D..kD.TkD.kkD.T.|180||Riders of the desert|रेगिस्तान के सवार|صحرا کے سوار|فرسان الصحراء
hejaz||165|D..T..T.D..T.kT.|190||Daff of the Hejaz|हिजाज़ का दफ़|حجاز کا دف|دُفّ الحجاز
andalus||155|D..T.DDT..D.kT.DDT.k|200||Daff of Andalus|अंदलुस का दफ़|اندلس کا دف|دُفّ الأندلس
nile||150|D.D...T.D...T.kk|175||Daff of the Nile|नील का दफ़|نیل کا دف|دُفّ النيل
maghrib||130|D.TT.TD.TTkT|205||Daff of Morocco|मोरक्को का दफ़|مراکش کا دف|دُفّ المغرب
khaleej||160|D..D..T.D..D.kTk|180||Daff of the Gulf|ख़लीज का दफ़|خلیج کا دف|دُفّ الخليج
sham||145|DkTkD.T.DkTkDDT.|195||Daff of Damascus|दमिश्क़ का दफ़|دمشق کا دف|دُفّ دمشق
iraq||135|D.T.D.T..D.T.DkTk.|185||Daff of Baghdad|बग़दाद का दफ़|بغداد کا دف|دُفّ بغداد
rumi||150|D..T.T.D..TkTk|190||Daff of Istanbul|इस्तांबुल का दफ़|استنبول کا دف|دُفّ إسطنبول
dilli||140|DkkTDkkTDkkTD.Tk|180||Daff of Delhi|दिल्ली का दफ़|دہلی کا دف|دُفّ دلهي
lahore||130|D.kDT.kTD.kDTkkT|170||Daff of Lahore|लाहौर का दफ़|لاہور کا دف|دُفّ لاهور
samarkand||155|D.kT.kD.kTkk|200||Daff of Samarkand|समरक़ंद का दफ़|سمرقند کا دف|دُفّ سمرقند
zanzibar||140|D.TkD.TkDkT.D.T.|210||Daff of Zanzibar|ज़ंज़ीबार का दफ़|زنجبار کا دف|دُفّ زنجبار
java||145|DkTkTkTkDkTkT.T.|220||Daff of Java|जावा का दफ़|جاوا کا دف|دُفّ جاوة
soft||200|D...T.k.D.k.T...|160||Soft daff|नर्म दफ़|نرم دف|دُفّ هادئ
fast||105|DkTkDkTkDDTkDkTkDkTkTTTk|205||Fast daff|तेज़ दफ़|تیز دف|دُفّ سريع`,
  voice: `
fajr|bayati|260||147|0-- 1 2- 3-- 2 1 2 1- 0---|Stillness of Fajr|फ़ज्र का सुकून|فجر کا سکون|سكون الفجر
ishraq|ajam|230||156|0 2 4-- 5 4- 2 3 2-- 1 0---|Sunrise|सूरज निकलते वक़्त|طلوعِ آفتاب|شروق الشمس
subhmakkah|hijaz|240||147|4-- 3 2- 1 2 3-- 2 1- 0---|Morning in Makkah|मक्का की सुबह|مکہ کی صبح|صباح مكة
shammadinah|rast|250||131|4- 5 4 3- 2 3 4-- 3 2 1- 0---|Evening in Madinah|मदीना की शाम|مدینہ کی شام|مساء المدينة
ramadannight|nahawand|240||147|0- 4-- 3 2 3 4- 5 4 3 2- 1 0---|A night of Ramadan|रमज़ान की रात|رمضان کی رات|ليلة من رمضان
chandraat|ajam|200||165|4 5 7-- 6 5 4- 5 4 2- 3 4 2 0---|Chand raat|चाँद रात|چاند رات|ليلة العيد
hilal|bayati|230||156|3-- 4 3 2 3- 1 2 3 1-- 0---|The crescent|हिलाल|ہلال|الهلال
sabr|kurd|270||131|0--- 1- 0 2-- 1 0- 1 0----|Patience|सब्र|صبر|الصبر
shukr|rast|220||147|0 1 2- 4-- 3 2 4- 3 2 1 2- 0---|Gratitude|शुक्र|شکر|الشكر
tawakkul|nahawand|250||139|4-- 2 3- 2 0 1-- 2 1- 0---|Trust|तवक्कुल|توکل|التوكل
hope|ajam|210||165|0 1 2 4-- 2 4 5- 4-- 2 1 0---|Hope|उम्मीद|امید|الأمل
barakah|rast|230||139|4 4 5-- 4 3 2- 3 4 3-- 2 0---|Blessing|बरकत|برکت|البركة
ikhlas|saba|260||139|0- 1 2-- 3 2 1- 2 1 0----|Sincerity|इख़लास|اخلاص|الإخلاص
ihsan|hijaz|230||139|0 1 2-- 3 4- 3 2 1 2-- 1 0---|Kindness|एहसान|احسان|الإحسان
brothers|ajam|190|D...T...|156|0 0 2 4- 4 5 4 2- 2 3 2 1- 0---|Brotherhood|भाईचारा|بھائی چارہ|الأخوّة
journey|bayati|200|D..kD.T.|147|3 3 4 3 2- 1 2 3 2 1 0---|The journey|सफ़र|سفر|السفر
hajj|hijaz|200|D...T.k.|147|0 2 3 4-- 5 4 3 2- 3 2 1 0---|The road to Hajj|हज का सफ़र|حج کا سفر|طريق الحج
umrah|rast|200|D..T..T.|147|4 3 2 3 4- 5 4 3- 2 3 2 1 0---|The road to Umrah|उमरा का सफ़र|عمرہ کا سفر|طريق العمرة
iftar|nahawand|210||156|7-- 6 5 4- 5 4 3 2-- 1 0---|Time of iftar|इफ़्तार का वक़्त|افطار کا وقت|وقت الإفطار
suhoor|bayati|210||147|0 0 3-- 2 3 4- 3 2 1- 0---|Time of suhoor|सहरी का वक़्त|سحری کا وقت|وقت السحور
student|ajam|200||147|0 1 2 3 4-- 3 4 5 4- 3 2 1 0---|The student|तालिब-ए-इल्म|طالبِ علم|طالب العلم
stars|nahawand|260||165|7--- 4-- 5 4 2- 3 2 0----|Stars of the night|रात के तारे|رات کے تارے|نجوم الليل
palms|rast|220||131|2 3 4-- 3 2- 1 2 3 2-- 0---|Shade of the palms|खजूरों का साया|کھجوروں کا سایہ|ظل النخيل
minaret|hijaz|250||156|4--- 5 4 3-- 4 3 2 1-- 0---|Wind at the minaret|मीनार की हवा|مینار کی ہوا|نسيم المئذنة
courtyard|kurd|240||147|4- 3 2-- 3 2 1- 2 1 0---|Quiet courtyard|ख़ामोश सहन|خاموش صحن|الصحن الهادئ
home|ajam|230||147|4 2 0-- 1 2 4- 3 2 1-- 0---|Coming home|घर वापसी|گھر واپسی|العودة إلى البيت
mother|nahawand|250||175|0 2 4-- 3 2- 1 2 0-- 2 1 0---|A mother's prayer mat|माँ का मुसल्ला|ماں کا مصلیٰ|سجادة الأم
children|ajam|170|D.T.D.T.|196|4 4 2 4 5- 4 2 0 1 2 3 2- 0-|Children of the maktab|मकतब के बच्चे|مکتب کے بچے|أطفال الكُتّاب
friday|rast|210|D...T...|147|0- 2 4-- 5 4 3 4- 2 3 1- 0---|Friday|जुमे का दिन|جمعہ کا دن|يوم الجمعة
farewell|saba|250||147|3-- 2 1- 0 1 2-- 1 0- 1 0---|Farewell|अलविदा|الوداع|الوداع`,
  ney: `
bosphorus|nahawand|200||294|0 2 4-- 5 4 3 2- 4 3 1- 0---|Morning on the Bosphorus|बोस्फ़ोरस की सुबह|باسفورس کی صبح|صباح البوسفور
bursa|rast|210||294|4-- 5 4 3 2- 3 4 2 1- 0---|Garden of Bursa|बुर्सा का बाग़|بورصہ کا باغ|حديقة بورصة
konya|bayati|230||262|0- 3-- 2 3 4 3- 2 1 2- 0----|Konya|क़ूनिया|قونیہ|قونية
edirne|hijaz|210||294|0 1 2-- 3 2 1 2- 4 3 2 1- 0---|Edirne|एदिर्ने|ادرنہ|أدرنة
isfahan|nahawand|190||330|4 5 4 3 4-- 7- 6 5 4 3 2- 0---|Isfahan|इस्फ़हान|اصفہان|أصفهان
shiraz|ajam|190||330|2 4 5-- 4 2 4- 2 1 2 0- 0---|Garden of Shiraz|शीराज़ का बाग़|شیراز کا باغ|حديقة شيراز
tabriz|kurd|200||294|0 1 3-- 4 3 1- 3 1 0 1- 0---|Tabriz|तबरेज़|تبریز|تبريز
bukhara|bayati|190|D..kD.T.|294|3 4 5-- 4 3 2 3- 1 2 1 0---|Bukhara|बुख़ारा|بخارا|بخارى
khiva|penta|180|D.T.D.T.|294|0 1 2- 3 2 1 3-- 4 3 2 1- 0---|Khiva|ख़ीवा|خیوہ|خيوة
herat|hijaz|190||294|4 3 4 5-- 4 3 2- 3 2 1 2- 0---|Herat|हेरात|ہرات|هراة
kashmir|penta|200||330|3 4 5-- 4 3 2- 3 2 1 0- 1 0---|Valley of Kashmir|कश्मीर की वादी|وادیٔ کشمیر|وادي كشمير
hunza|ajam|180||349|0 2 4 7-- 5 4 2- 4 2 1 0---|Hunza|हुंज़ा|ہنزہ|هونزا
niledusk|rast|220||262|0-- 1 2 3 4-- 3 2 1- 2 0----|The Nile at dusk|शाम का नील|شام کا نیل|النيل عند الغروب
tigris|saba|220||294|0 1 2 3-- 2 1 2- 1 0- 1 0---|The Tigris|दजला|دجلہ|دجلة
euphrates|kurd|230||262|4-- 3 4 5 4- 3 1 3- 1 0----|The Euphrates|फ़ुरात|فرات|الفرات
desertwind|hijaz|260||247|0--- 1 2-- 1 0- 2 3 1-- 0----|Desert wind|सहरा की हवा|صحرا کی ہوا|ريح الصحراء
echo|penta|210||349|4- 4 r 3 4 r 2- 2 r 1 0---|Mountain echo|पहाड़ की गूँज|پہاڑ کی گونج|صدى الجبل
oldlane|nahawand|180||294|4 3 2 4- 3 2 1 3- 2 1 0 2 1 0---|Lane of the old city|पुराने शहर की गली|پرانے شہر کی گلی|زقاق المدينة القديمة
breeze|rast|200||330|2-- 3 4- 3 2 1 2-- 1 0- 0---|Evening breeze|शाम की हवा|شام کی ہوا|نسيم المساء
shepherd|bayati|180||330|3 2 3 4 3-- 1 2 3 2 1- 2 1 0---|The shepherd|चरवाहा|چرواہا|الراعي`,
  oud: `
cordoba|nahawand|150||147|0 2 4 7 6 5 4- 5 4 3 2- 3 2 1 0- 0-|Córdoba|क़ुर्तुबा|قرطبہ|قرطبة
granada|hijaz|140||147|0 1 2 3 4- 3 2 1 2- 4 3 2 1 0- 0-|Granada|ग़रनाता|غرناطہ|غرناطة
seville|kurd|140||165|7 6 5 4- 5 4 3- 4 3 1 0 1 0- 0-|Seville|इशबीलिया|اشبیلیہ|إشبيلية
fez|rast|150|D..T..T.|147|0 2 4 4 3 2 3- 4 5 4 2 1 0- 0-|Fez|फ़ेस|فاس|فاس
marrakesh|penta|140|D.TT.T|147|0 2 3 2 4 3 2 0 2 3 1 0-|Marrakesh|मराकेश|مراکش|مراكش
tlemcen|bayati|150||165|3 3 4 3 2 1 2- 3 4 5 4 3 2 1 0-|Tlemcen|तिलिमसान|تلمسان|تلمسان
kairouan|saba|160||147|0 1 2 3- 2 1 0 2- 1 0 1 2 1 0- 0-|Kairouan|क़ैरवान|قیروان|القيروان
cairo|bayati|140|DT.TD.T.|147|0 0 2 3- 4 3 2 3 4 5- 4 3 2 1 0-|Nights of Cairo|क़ाहिरा की रातें|قاہرہ کی راتیں|ليالي القاهرة
alexandria|ajam|140||165|4 2 0 2 4- 5 4 3 2- 1 3 2 1 0-|Alexandria|सिकंदरिया|اسکندریہ|الإسكندرية
aleppo|hijaz|150|DkTkD.T.|147|4 5 4 3 2- 3 4 3 2 1- 2 3 1 0-|Aleppo|हलब|حلب|حلب
damascusrose|nahawand|160||165|4- 7 6 5 4- 3 2 4 3 2 1- 0- 0-|Rose of Damascus|दमिश्क़ का गुलाब|دمشق کا گلاب|وردة دمشق
olive|rast|170||147|0 2 1 3 2 4- 3 5 4 2 3 1 0- 0-|Olive trees of Jerusalem|बैतुल मक़दिस के ज़ैतून|بیت المقدس کے زیتون|زيتون القدس
amman|ajam|140|DT.DD.T.|147|0 2 4 2 5 4 2- 4 3 1 2 0- 0- 0-|Amman|अम्मान|عمّان|عمّان
baghdad|saba|150||156|3 2 1 2 3- 4 3 2 1- 2 1 0 1 0- 0-|Baghdad|बग़दाद|بغداد|بغداد
basra|bayati|140|D..D..T.|147|4 3 2 3 4 5 4- 3 2 1 3 2 1 0-|Palms of Basra|बसरा की खजूरें|بصرہ کی کھجوریں|نخيل البصرة
sanaa|rast|140||165|0 1 2 4 2- 3 5 4 2 1 2 3 2 0-|Sanaa|सना|صنعاء|صنعاء
muscat|kurd|150|D..D..T.|147|0 3 1 3 4- 5 4 3 1 3 1 0 1 0- |Muscat|मस्क़त|مسقط|مسقط
hadramaut|bayati|130|D..kD.T.|165|3 4 3 1 2 3- 5 4 3 2 3 1 0- 0-|Hadramaut|हज़रमौत|حضرموت|حضرموت
library|nahawand|170||147|0 4 2 4 3 5 4- 2 3 1 2 0- 0- 0-|The old library|पुराना कुतुबख़ाना|پرانا کتب خانہ|المكتبة القديمة
lantern|hijaz|160||165|7 4 5 4 2- 4 3 2 1 2 1 0- 0- 0-|Lantern|फ़ानूस|فانوس|الفانوس`,
  nature: `
rain|||D...T...|170||Rain|बारिश|بارش|المطر
gardenbirds|||....|170||Birds of the garden|बाग़ की चिड़ियाँ|باغ کی چڑیاں|عصافير الحديقة
fountain|||D...T.k.|180||The fountain|फ़व्वारा|فوارہ|النافورة
oasis|||D..kD.T.|170||Oasis|नख़लिस्तान|نخلستان|الواحة
shore|||....|170||Sea shore|समुद्र का किनारा|سمندر کا کنارہ|شاطئ البحر
stream|||D..T..T.|180||Mountain stream|पहाड़ी चश्मा|پہاڑی چشمہ|جدول الجبل
dew|||....|170||Dew drops|शबनम|شبنم|قطرات الندى
doves|||D...T...|175||Doves at dawn|सुबह के कबूतर|صبح کے کبوتر|حمام الفجر
nightdaff|||D..kD.T.|170||Night in the desert|सहरा की रात|صحرا کی رات|ليلة في الصحراء
spring|||D.T.D.T.|190||Spring|बहार|بہار|الربيع`,
};
export const GROUPS = Object.keys(DATA);
const T = {};
for (const g of GROUPS) for (const l of DATA[g].trim().split('\n')) { const [id, scale, ms, beat, hz, tune, en, hi, ur, ar] = l.split('|').map(x => x.trim()); T['i-' + id] = { g, scale, ms: +ms || 150, beat, hz: +hz, tune, name: { en, hi, ur, ar } }; }
export const ISLAMIC = Object.keys(T);
export const islamicOf = id => T[id];

const TAU = Math.PI * 2, SIZE = 2048;
let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const pitch = (x, n) => { const s = SCALE[x.scale], k = s.length, o = Math.floor(n / k); return x.hz * 2 ** ((s[n - o * k] + 1200 * o) / 1200); };
// one round of a wave made of these parts (loudness of the 1st, 2nd, ... overtone)
function table(parts) { const w = new Float32Array(SIZE + 1); parts.forEach((a, k) => { if (a) for (let i = 0; i <= SIZE; i++) w[i] += a * Math.sin((TAU * (k + 1) * i) / SIZE); }); return w; }
// the throat shapes the overtones: "oo" with a little "ah", as in humming with open lips
const throat = f => table(Array.from({ length: Math.min(24, Math.floor(7000 / f)) }, (_, k) => { const h = f * (k + 1); return (1 / (k + 1)) * (Math.exp(-(((h - 430) / 190) ** 2)) * 1.5 + Math.exp(-(((h - 880) / 210) ** 2)) * 0.9 + Math.exp(-(((h - 2500) / 420) ** 2)) * 0.3 + 0.16); }));

function beats(out, x, until, loud, step) {
  const p = x.beat; if (!/[DTk]/.test(p)) return;
  for (let i = 0, at = 0; at < until - 0.01; i++, at = i * step) {
    const c = p[i % p.length]; if (c === '.') continue;
    const a = loud * (c === 'D' ? 1 : c === 'T' ? 0.8 : 0.36) * (0.94 + rnd() * 0.12), f = c === 'D' ? x.hz : x.hz * 1.9, n = Math.round((c === 'D' ? 0.42 : 0.2) * RATE), i0 = Math.round((at + rnd() * 0.004) * RATE); let ph = 0, lp = 0, hp = 0;
    for (let k = 0; k < n; k++) {   // the skin (bending down), its two overtones, the hand on it, and the rings of the frame
      const t = k / RATE, r = rnd() * 2 - 1; ph += (f * (1 + 0.35 * Math.exp(-t / 0.018))) / RATE; lp += (r - lp) * 0.5; hp += (r - hp) * 0.75;
      const skin = Math.sin(TAU * ph) * Math.exp(-t / (c === 'D' ? 0.13 : 0.045)) + 0.45 * Math.sin(TAU * ph * 1.59) * Math.exp(-t / 0.05) + 0.3 * Math.sin(TAU * ph * 2.3) * Math.exp(-t / 0.03);
      const v = skin * 0.8 + lp * Math.exp(-t / (c === 'D' ? 0.008 : 0.014)) * (c === 'D' ? 0.5 : 1) + (r - hp) * Math.exp(-t / 0.06) * (c === 'D' ? 0.1 : 0.22);
      out[(i0 + k) % out.length] += v * a * Math.min(1, t / 0.0015) * Math.min(1, (n - k) / 200);
    }
  }
}
const notes = tune => tune.split(/\s+/).filter(Boolean).map(s => [s[0] === 'r' ? null : +s.replace(/-/g, ''), 1 + (s.match(/-/g) || []).length]);

function sing(out, x, step, kind) {   // one melody line, sliding from note to note, with a slow swing on the long ones
  const list = notes(x.tune), voices = kind === 'voice' ? [[1, 1, 0], [1.004, 0.7, 0.011], [0.5, 0.55, 0.006]] : [[1, 1, 0]];
  for (const [mul, loud, late] of voices) {
    let at = late, before = null, ph = rnd();
    for (const [n, len] of list) {
      const dur = len * step; if (n === null) { at += dur; before = null; continue; }
      const f = pitch(x, n) * mul, from = before ?? f * (kind === 'ney' ? 0.94 : 0.975), w = kind === 'voice' ? throat(f) : table([1, 0.22, 0.3, 0.06, 0.08]), N = Math.round(dur * RATE), i0 = Math.round(at * RATE), fresh = before === null; let b1 = 0, b2 = 0;
      for (let i = 0; i < N; i++) {
        const t = i / RATE, sway = Math.min(1, Math.max(0, (t - 0.16) / 0.3)), g = f + (from - f) * Math.exp(-t / (kind === 'voice' ? 0.035 : 0.022));
        ph += (g * (1 + (kind === 'voice' ? 0.008 : 0.007) * sway * Math.sin(TAU * 5.3 * t))) / RATE; const z = (ph - Math.floor(ph)) * SIZE, j = z | 0; let v = w[j] + (w[j + 1] - w[j]) * (z - j);
        if (kind === 'ney') { const r = rnd() * 2 - 1; b1 += (r - b1) * 0.45; b2 += (b1 - b2) * 0.18; v = v * (1 + 0.1 * sway * Math.sin(TAU * 5.3 * t)) + (b1 - b2) * (0.16 + 0.5 * Math.exp(-t / 0.05)); }
        const env = Math.min(1, t / (fresh ? 0.07 : 0.03)) * Math.min(1, (dur - t) / (len > 2 ? 0.14 : 0.035)) * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, t / dur)));
        out[(i0 + i) % out.length] += v * env * loud * 0.5;
      }
      at += dur; before = f;
    }
  }
}
function pluck(out, x, step) {   // a struck string (Karplus-Strong), two strings a little apart as on an oud, the long notes struck again softly
  let at = 0;
  for (const [n, len] of notes(x.tune)) {
    if (n !== null) for (const [mul, loud, late] of [[1, 1, 0], [1.003, 0.7, 0.007], [0.5, n % 4 ? 0 : 0.5, 0], ...(len > 1 ? [[1, 0.4, step]] : [])]) {
      if (!loud) continue; const per = RATE / (pitch(x, n) * mul) - 0.5, L = Math.floor(per), fr = per - L, buf = new Float32Array(L + 1), i0 = Math.round((at + late) * RATE), N = Math.round(1.5 * RATE); let lp = 0, p = 0, was = 0;
      for (let i = 0; i <= L; i++) { lp += (rnd() * 2 - 1 - lp) * 0.42; buf[i] = lp; }
      for (let i = 0; i < N; i++) { const a = buf[p], b = buf[(p + 1) % (L + 1)], v = a + (b - a) * (1 - fr), y = 0.5 * (v + was) * 0.9965; was = v; buf[p] = y; p = (p + 1) % (L + 1); out[(i0 + i) % out.length] += v * loud * 1.3 * Math.min(1, (N - i) / 2000); }
    }
    at += len * step;
  }
}
// water, drops, birds, doves, waves, crickets: each nature tone is its own mixture
function nature(out, id, sec) {
  const N = out.length, put = (at, dur, fn) => { const i0 = Math.round(at * RATE), n = Math.round(dur * RATE); for (let i = 0; i < n; i++) out[(i0 + i) % N] += fn(i / RATE, i / n); };
  const hiss = (k1, k2, a, swell = () => 1) => { let u = 0, d = 0; for (let i = -4000; i < N; i++) { u += (rnd() * 2 - 1 - u) * k1; d += (u - d) * k2; if (i >= 0) out[i] += (u - d) * a * swell(i / N); } };
  const drop = (at, f, a) => { let ph = 0; put(at, 0.12, t => { ph += (f * (1 + 7 * t)) / RATE; return a * Math.sin(TAU * ph) * Math.exp(-t / 0.035) * Math.min(1, t / 0.002); }); };
  const bird = (at, f, n, up) => { for (let k = 0; k < n; k++) { let ph = 0; put(at + k * 0.11, 0.085, (t, q) => { ph += (f * (1 + up * q * (k % 2 ? 1 : -0.6)) + 160 * Math.sin(TAU * 34 * t)) / RATE; return 0.5 * Math.sin(TAU * ph) * Math.sin(Math.PI * q); }); } };
  const dove = at => { for (const [o, d, f] of [[0, 0.24, 470], [0.3, 0.5, 520], [0.88, 0.34, 455]]) { let ph = 0; put(at + o, d, (t, q) => { ph += (f + 14 * Math.sin(TAU * 21 * t)) / RATE; return 0.75 * (Math.sin(TAU * ph) + 0.16 * Math.sin(TAU * 2 * ph)) * Math.sin(Math.PI * q) ** 0.6; }); } };
  const many = (n, fn) => { for (let i = 0; i < n; i++) fn((i + rnd() * 0.8) * (sec / n), i); };
  if (id === 'rain') { hiss(0.8, 0.25, 0.5); many(34, at => drop(at, 900 + rnd() * 1300, 0.28 + rnd() * 0.3)); }
  if (id === 'gardenbirds') [[0, 3300, 4, 0.25], [0.7, 4100, 3, 0.3], [1.3, 2800, 5, 0.2], [2.2, 3700, 4, -0.25], [2.9, 4400, 3, 0.2], [3.4, 3100, 5, 0.28]].forEach(b => bird(...b));
  if (id === 'fountain') { hiss(0.6, 0.15, 0.35); many(46, at => drop(at, 620 + rnd() * 900, 0.35 + rnd() * 0.3)); }
  if (id === 'oasis') { hiss(0.12, 0.03, 0.9, q => 0.5 + 0.5 * Math.sin(TAU * q) ** 2); many(8, at => drop(at, 560 + rnd() * 380, 0.6)); bird(1.2, 3000, 3, 0.25); bird(3, 3500, 4, -0.2); }
  if (id === 'shore') hiss(0.35, 0.02, 1.4, q => 0.15 + Math.sin(Math.PI * ((q * 2) % 1)) ** 2);
  if (id === 'stream') { hiss(0.45, 0.1, 0.5, q => 0.8 + 0.2 * Math.sin(TAU * 3 * q)); many(40, at => drop(at, 420 + rnd() * 700, 0.3 + rnd() * 0.25)); }
  if (id === 'dew') many(13, (at, i) => drop(at, [587, 698, 784, 880, 1047, 784, 698][i % 7], 0.8));
  if (id === 'doves') { dove(0.1); dove(2.3); }
  if (id === 'nightdaff') many(7, at => { for (let k = 0; k < 6; k++) put(at + k * 0.042, 0.03, (t, q) => 0.3 * Math.sin(TAU * 4300 * t) * Math.sin(Math.PI * q)); });
  if (id === 'spring') { hiss(0.5, 0.12, 0.25); many(16, at => drop(at, 700 + rnd() * 700, 0.4)); bird(0.4, 3400, 4, 0.25); bird(1.9, 3900, 3, 0.3); bird(3, 2900, 5, 0.22); }
}
/** The samples of one ringtone, a loop without a gap (the last notes sound on into the beginning). */
export function renderIslamic(id) {
  const x = T[id], step = x.ms / 1000, steps = x.tune ? notes(x.tune).reduce((a, n) => a + n[1], 0) : 0, p = x.beat.length || 1; seed = 7;
  let sec; if (x.g === 'daff') sec = step * p * Math.max(1, Math.round(3.6 / (step * p))); else if (x.g === 'nature') sec = 4.8; else sec = step * (x.beat ? Math.ceil((steps + 2) / p) * p : steps + 3);
  const out = new Float32Array(Math.round(sec * RATE));
  if (x.g === 'nature') { nature(out, id.slice(2), sec); beats(out, x, sec, 0.55, sec / (p * 3)); }
  else { if (x.g === 'daff') beats(out, x, sec, 1, step); else { if (x.g === 'oud') pluck(out, x, step); else sing(out, x, step, x.g); beats(out, x, sec, x.g === 'oud' ? 0.5 : 0.42, step); } }
  let top = 0; for (const v of out) top = Math.max(top, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] *= 0.92 / top;
  return out;
}
