// The names of the 114 surahs for lists and headings: Hindi letters (as they are said, no translation) and Arabic letters
// without vowel marks for Urdu and Arabic pages; English pages keep the names of the Quran index; the other languages have
// them in their text file ("sn", data/lang). The full Arabic name
// ("سُوْرَةُ ...") always comes from the index itself.
import { getLang, has, t } from './i18n.js';
import { foldTr } from './quransearch.js';

const HI = ('अल-फ़ातिहा|अल-बक़रह|आल-ए-इमरान|अन-निसा|अल-माइदा|अल-अनआम|अल-आराफ़|अल-अनफ़ाल|अत-तौबा|यूनुस|हूद|यूसुफ़|अर-रअद|इब्राहीम|अल-हिज्र|अन-नहल|अल-इसरा|अल-कहफ़|मरयम|ता-हा|'
  + 'अल-अंबिया|अल-हज|अल-मोमिनून|अन-नूर|अल-फ़ुरक़ान|अश-शुअरा|अन-नम्ल|अल-क़सस|अल-अनकबूत|अर-रूम|लुक़मान|अस-सज्दा|अल-अहज़ाब|सबा|फ़ातिर|या-सीन|अस-साफ़्फ़ात|साद|अज़-ज़ुमर|ग़ाफ़िर|'
  + 'फ़ुस्सिलत|अश-शूरा|अज़-ज़ुख़रुफ़|अद-दुख़ान|अल-जासिया|अल-अहक़ाफ़|मुहम्मद|अल-फ़त्ह|अल-हुजुरात|क़ाफ़|अज़-ज़ारियात|अत-तूर|अन-नज्म|अल-क़मर|अर-रहमान|अल-वाक़िआ|अल-हदीद|अल-मुजादिला|अल-हश्र|अल-मुमतहिना|'
  + 'अस-सफ़्फ़|अल-जुमुआ|अल-मुनाफ़िक़ून|अत-तग़ाबुन|अत-तलाक़|अत-तहरीम|अल-मुल्क|अल-क़लम|अल-हाक़्क़ा|अल-मआरिज|नूह|अल-जिन्न|अल-मुज़्ज़म्मिल|अल-मुद्दस्सिर|अल-क़ियामा|अल-इनसान|अल-मुरसलात|अन-नबा|अन-नाज़िआत|अबसा|'
  + 'अत-तकवीर|अल-इनफ़ितार|अल-मुतफ़्फ़िफ़ीन|अल-इनशिक़ाक़|अल-बुरूज|अत-तारिक़|अल-आला|अल-ग़ाशिया|अल-फ़ज्र|अल-बलद|अश-शम्स|अल-लैल|अज़-ज़ुहा|अश-शरह|अत-तीन|अल-अलक़|अल-क़द्र|अल-बय्यिना|अज़-ज़लज़ला|अल-आदियात|'
  + 'अल-क़ारिआ|अत-तकासुर|अल-अस्र|अल-हुमज़ा|अल-फ़ील|क़ुरैश|अल-माऊन|अल-कौसर|अल-काफ़िरून|अन-नस्र|अल-मसद|अल-इख़लास|अल-फ़लक़|अन-नास').split('|');
const AR = ('الفاتحة|البقرة|آل عمران|النساء|المائدة|الأنعام|الأعراف|الأنفال|التوبة|يونس|هود|يوسف|الرعد|إبراهيم|الحجر|النحل|الإسراء|الكهف|مريم|طه|'
  + 'الأنبياء|الحج|المؤمنون|النور|الفرقان|الشعراء|النمل|القصص|العنكبوت|الروم|لقمان|السجدة|الأحزاب|سبأ|فاطر|يس|الصافات|ص|الزمر|غافر|'
  + 'فصلت|الشورى|الزخرف|الدخان|الجاثية|الأحقاف|محمد|الفتح|الحجرات|ق|الذاريات|الطور|النجم|القمر|الرحمن|الواقعة|الحديد|المجادلة|الحشر|الممتحنة|'
  + 'الصف|الجمعة|المنافقون|التغابن|الطلاق|التحريم|الملك|القلم|الحاقة|المعارج|نوح|الجن|المزمل|المدثر|القيامة|الإنسان|المرسلات|النبأ|النازعات|عبس|'
  + 'التكوير|الانفطار|المطففين|الانشقاق|البروج|الطارق|الأعلى|الغاشية|الفجر|البلد|الشمس|الليل|الضحى|الشرح|التين|العلق|القدر|البينة|الزلزلة|العاديات|'
  + 'القارعة|التكاثر|العصر|الهمزة|الفيل|قريش|الماعون|الكوثر|الكافرون|النصر|المسد|الإخلاص|الفلق|الناس').split('|');

// x: a surah of the index ({ n, name, en, ar, rev, ayas })
const own = {}, ownNames = l => (own[l] ||= has('sn') ? t('sn').split('|') : null);
export function surahName(x) { const l = getLang(); return l === 'hi' ? HI[x.n - 1] : /^(ur|ar)$/.test(l) ? AR[x.n - 1] : ownNames(l)?.[x.n - 1] || x.name; }
// what stands beside the name: the English meaning on English pages only (the index has no other)
export const surahMeaning = x => (getLang() === 'en' ? `${x.en} · ` : '');
// the surahs a reader may mean: number, or the name in English, Hindi, Urdu or Arabic letters, with or without marks
const latin = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, ''), plain = s => foldTr(s).replace(/[\u093c\s-]/g, '');
const short = s => s.replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u');      // Faatiha / Fatiha, Yaseen / Yasin
export function surahMatches(x, q) {
  // the last letter is written in more than one way: baqara / baqarah, बक़रा / बक़रह, بقرہ / بقرة
  const raw = q.trim(), a = latin(raw).replace(/^(.{4,})h$/, '$1'), b = plain(raw).replace(/^(.{3,})[हाہةه]$/, '$1'), names = [latin(x.name), latin(x.en)];
  return !raw || String(x.n) === raw || (!!a && !/[^\u0000-\u024f]/.test(raw) && (names.some(n => n.includes(a)) || (a.length > 3 && short(names[0]).includes(short(a)))))
    || (!!b && /[^\u0000-\u024f]/.test(raw) && (plain(HI[x.n - 1]).includes(b) || plain(surahName(x)).includes(b) || plain(AR[x.n - 1]).includes(b) || x.ar.includes(raw)));
}
