// Photo wallpaper gallery (pages/gallery.js, pages/wpadmin.js)
import { addStrings } from './i18n.js';

const CATS = {
  en: ['Makkah Al Mukarramah', 'Madinah Munawwarah', 'Kaaba', 'Masjid Nabawi', 'Beautiful Mosques', 'Quran & Islamic Books', 'Islamic Calligraphy', 'Allah Names (Asma ul Husna)', 'Arabic Islamic Quotes', 'Islamic Nature', 'Mountains & Waterfalls', 'Gardens & Flowers', 'Ramadan', 'Eid Mubarak', 'Islamic Architecture', 'Minimal Islamic', 'Green & Gold Collection', 'White & Minimal Collection', 'Dark Islamic', 'Daily Islamic Wallpapers'],
  hi: ['मक्का मुकर्रमा', 'मदीना मुनव्वरा', 'काबा', 'मस्जिद-ए-नबवी', 'खूबसूरत मस्जिदें', 'क़ुरआन और इस्लामी किताबें', 'इस्लामी ख़त्ताती', 'अल्लाह के नाम (अस्मा-उल-हुस्ना)', 'अरबी इस्लामी इबारतें', 'इस्लामी क़ुदरत', 'पहाड़ और झरने', 'बाग़ और फूल', 'रमज़ान', 'ईद मुबारक', 'इस्लामी इमारतें', 'सादा इस्लामी', 'हरा और सुनहरा', 'सफ़ेद और सादा', 'गहरे इस्लामी', 'रोज़ के इस्लामी वॉलपेपर'],
  ur: ['مکہ مکرمہ', 'مدینہ منورہ', 'کعبہ', 'مسجد نبوی', 'خوبصورت مساجد', 'قرآن اور اسلامی کتابیں', 'اسلامی خطاطی', 'اللہ کے نام (اسماء الحسنیٰ)', 'عربی اسلامی عبارتیں', 'اسلامی قدرت', 'پہاڑ اور آبشار', 'باغ اور پھول', 'رمضان', 'عید مبارک', 'اسلامی فن تعمیر', 'سادہ اسلامی', 'سبز اور سنہرا', 'سفید اور سادہ', 'گہرے اسلامی', 'روزانہ اسلامی وال پیپر'],
  ar: ['مكة المكرمة', 'المدينة المنورة', 'الكعبة', 'المسجد النبوي', 'مساجد جميلة', 'القرآن والكتب الإسلامية', 'الخط الإسلامي', 'أسماء الله الحسنى', 'عبارات إسلامية عربية', 'طبيعة إسلامية', 'جبال وشلالات', 'حدائق وزهور', 'رمضان', 'عيد مبارك', 'العمارة الإسلامية', 'إسلامي بسيط', 'مجموعة الأخضر والذهبي', 'مجموعة الأبيض والبسيط', 'إسلامي داكن', 'خلفيات إسلامية يومية'],
};
export const WP_SLUGS = ['makkah', 'madinah', 'kaaba', 'nabawi', 'mosques', 'quran', 'calligraphy', 'names', 'quotes', 'nature', 'mountains', 'gardens', 'ramadan', 'eid', 'architecture', 'minimal', 'greengold', 'white', 'dark', 'daily'];
const cats = l => Object.fromEntries(WP_SLUGS.map((s, i) => ['wpg.cat.' + s, CATS[l][i]]));

addStrings({
  ...cats('hi'),
  'wpg.title': 'इस्लामी वॉलपेपर', 'wpg.intro': 'मक्का, मदीना, मस्जिदों, ख़त्ताती और क़ुदरत की असली तस्वीरें। हर तस्वीर का फ़ोटोग्राफ़र और लाइसेंस साथ में।',
  'wpg.search': 'वॉलपेपर खोजें', 'wpg.cats': 'श्रेणियाँ', 'wpg.allCats': 'सभी', 'wpg.favs': 'पसंदीदा', 'wpg.recent': 'हाल में देखे',
  'wpg.results': '“{q}” के {n} नतीजे', 'wpg.noFavs': 'अभी कोई पसंदीदा नहीं। किसी तस्वीर पर ♥ दबाएँ।', 'wpg.noRecent': 'अभी कोई तस्वीर नहीं देखी।', 'wpg.none': 'कुछ नहीं मिला। कोई और शब्द आज़माएँ।',
  'wpg.daily': 'आज का वॉलपेपर', 'wpg.featured': 'खास', 'wpg.latest': 'नए', 'wpg.popular': 'सबसे ज़्यादा देखे', 'wpg.downloaded': 'सबसे ज़्यादा डाउनलोड',
  'wpg.make': 'अपना वॉलपेपर बनाएँ', 'wpg.makeHint': 'डिज़ाइन, रंग और ज़िक्र चुनें', 'wpg.licNote': 'सभी तस्वीरें Wikimedia Commons से हैं, खुले लाइसेंस (CC0, पब्लिक डोमेन, CC BY, CC BY-SA) के साथ। हर तस्वीर पर फ़ोटोग्राफ़र और लाइसेंस लिखा है।',
  'wpg.noCat': 'ये श्रेणी नहीं मिली।', 'wpg.back': 'वॉलपेपर पर वापस', 'wpg.count': '{n} तस्वीरें', 'wpg.soon': 'इस श्रेणी की तस्वीरें जल्द आएँगी।', 'wpg.gone': 'ये तस्वीर अब उपलब्ध नहीं है।',
  'wpg.download': 'डाउनलोड करें', 'wpg.share': 'शेयर करें', 'wpg.fav': 'पसंदीदा में जोड़ें', 'wpg.faved': 'पसंदीदा में है', 'wpg.unfaved': 'पसंदीदा से हटाया', 'wpg.set': 'वॉलपेपर लगाएँ',
  'wpg.setHow': 'तस्वीर सेव हो गई। गैलरी में खोलें → ⋮ → “वॉलपेपर के रूप में सेट करें”।', 'wpg.saved': 'तस्वीर सेव हो गई', 'wpg.fail': 'नहीं हो पाया। फिर कोशिश करें।', 'wpg.copied': 'लिंक कॉपी हो गया', 'wpg.noShare': 'शेयर नहीं हो पाया',
  'wpg.photoBy': 'फ़ोटो:', 'wpg.licence': 'लाइसेंस:', 'wpg.source': 'स्रोत:', 'wpg.unknown': 'अज्ञात', 'wpg.cropNote': 'फ़ोन के लिए 9:16 में काटा और छोटा किया गया।',
  'wpg.related': 'मिलते-जुलते वॉलपेपर', 'wpg.all': 'सब देखें', 'wpg.more': 'और दिखाएँ',
}, {
  ...cats('en'),
  'wpg.title': 'Islamic wallpapers', 'wpg.intro': 'Real photographs of Makkah, Madinah, mosques, calligraphy and nature. Every photo comes with its photographer and licence.',
  'wpg.search': 'Search wallpapers', 'wpg.cats': 'Categories', 'wpg.allCats': 'All', 'wpg.favs': 'Favourites', 'wpg.recent': 'Recently viewed',
  'wpg.results': '{n} results for “{q}”', 'wpg.noFavs': 'No favourites yet. Tap ♥ on a photo.', 'wpg.noRecent': 'You have not opened a photo yet.', 'wpg.none': 'Nothing found. Try another word.',
  'wpg.daily': 'Today\'s wallpaper', 'wpg.featured': 'Featured', 'wpg.latest': 'Latest', 'wpg.popular': 'Most popular', 'wpg.downloaded': 'Most downloaded',
  'wpg.make': 'Make your own wallpaper', 'wpg.makeHint': 'Choose a design, colours and words of remembrance', 'wpg.licNote': 'All photos are from Wikimedia Commons with an open licence (CC0, public domain, CC BY, CC BY-SA). Each one shows its photographer and licence.',
  'wpg.noCat': 'This category was not found.', 'wpg.back': 'Back to wallpapers', 'wpg.count': '{n} photos', 'wpg.soon': 'Photos for this category are coming soon.', 'wpg.gone': 'This photo is no longer available.',
  'wpg.download': 'Download wallpaper', 'wpg.share': 'Share', 'wpg.fav': 'Add to favourites', 'wpg.faved': 'In favourites', 'wpg.unfaved': 'Removed from favourites', 'wpg.set': 'Set as wallpaper',
  'wpg.setHow': 'Photo saved. Open it in your gallery → ⋮ → “Set as wallpaper”.', 'wpg.saved': 'Photo saved', 'wpg.fail': 'That did not work. Please try again.', 'wpg.copied': 'Link copied', 'wpg.noShare': 'Could not share',
  'wpg.photoBy': 'Photo:', 'wpg.licence': 'Licence:', 'wpg.source': 'Source:', 'wpg.unknown': 'Unknown', 'wpg.cropNote': 'Cropped to 9:16 and resized for phones.',
  'wpg.related': 'Related wallpapers', 'wpg.all': 'See all', 'wpg.more': 'Show more',
}, {
  ...cats('ur'),
  'wpg.title': 'اسلامی وال پیپر', 'wpg.intro': 'مکہ، مدینہ، مساجد، خطاطی اور قدرت کی اصل تصویریں۔ ہر تصویر کے ساتھ فوٹوگرافر اور لائسنس۔',
  'wpg.search': 'وال پیپر تلاش کریں', 'wpg.cats': 'زمرے', 'wpg.allCats': 'سب', 'wpg.favs': 'پسندیدہ', 'wpg.recent': 'حال میں دیکھے',
  'wpg.results': '“{q}” کے {n} نتائج', 'wpg.noFavs': 'ابھی کوئی پسندیدہ نہیں۔ کسی تصویر پر ♥ دبائیں۔', 'wpg.noRecent': 'ابھی کوئی تصویر نہیں دیکھی۔', 'wpg.none': 'کچھ نہیں ملا۔ کوئی اور لفظ آزمائیں۔',
  'wpg.daily': 'آج کا وال پیپر', 'wpg.featured': 'خاص', 'wpg.latest': 'نئے', 'wpg.popular': 'سب سے زیادہ دیکھے', 'wpg.downloaded': 'سب سے زیادہ ڈاؤن لوڈ',
  'wpg.make': 'اپنا وال پیپر بنائیں', 'wpg.makeHint': 'ڈیزائن، رنگ اور ذکر چنیں', 'wpg.licNote': 'تمام تصویریں Wikimedia Commons سے کھلے لائسنس (CC0، پبلک ڈومین، CC BY، CC BY-SA) کے ساتھ ہیں۔ ہر تصویر پر فوٹوگرافر اور لائسنس لکھا ہے۔',
  'wpg.noCat': 'یہ زمرہ نہیں ملا۔', 'wpg.back': 'وال پیپر پر واپس', 'wpg.count': '{n} تصویریں', 'wpg.soon': 'اس زمرے کی تصویریں جلد آئیں گی۔', 'wpg.gone': 'یہ تصویر اب دستیاب نہیں۔',
  'wpg.download': 'ڈاؤن لوڈ کریں', 'wpg.share': 'شیئر کریں', 'wpg.fav': 'پسندیدہ میں شامل کریں', 'wpg.faved': 'پسندیدہ میں ہے', 'wpg.unfaved': 'پسندیدہ سے ہٹایا', 'wpg.set': 'وال پیپر لگائیں',
  'wpg.setHow': 'تصویر محفوظ ہو گئی۔ گیلری میں کھولیں ← ⋮ ← “وال پیپر کے طور پر سیٹ کریں”۔', 'wpg.saved': 'تصویر محفوظ ہو گئی', 'wpg.fail': 'نہیں ہو سکا۔ دوبارہ کوشش کریں۔', 'wpg.copied': 'لنک کاپی ہو گیا', 'wpg.noShare': 'شیئر نہیں ہو سکا',
  'wpg.photoBy': 'تصویر:', 'wpg.licence': 'لائسنس:', 'wpg.source': 'ماخذ:', 'wpg.unknown': 'نامعلوم', 'wpg.cropNote': 'فون کے لیے 9:16 میں کاٹا اور چھوٹا کیا گیا۔',
  'wpg.related': 'ملتے جلتے وال پیپر', 'wpg.all': 'سب دیکھیں', 'wpg.more': 'مزید دکھائیں',
}, {
  ...cats('ar'),
  'wpg.title': 'خلفيات إسلامية', 'wpg.intro': 'صور حقيقية لمكة والمدينة والمساجد والخط والطبيعة. مع كل صورة اسم المصوّر والترخيص.',
  'wpg.search': 'ابحث في الخلفيات', 'wpg.cats': 'الأقسام', 'wpg.allCats': 'الكل', 'wpg.favs': 'المفضلة', 'wpg.recent': 'شوهدت مؤخرًا',
  'wpg.results': '{n} نتيجة لـ «{q}»', 'wpg.noFavs': 'لا مفضلة بعد. اضغط ♥ على صورة.', 'wpg.noRecent': 'لم تفتح أي صورة بعد.', 'wpg.none': 'لم يُعثر على شيء. جرّب كلمة أخرى.',
  'wpg.daily': 'خلفية اليوم', 'wpg.featured': 'مختارات', 'wpg.latest': 'الأحدث', 'wpg.popular': 'الأكثر مشاهدة', 'wpg.downloaded': 'الأكثر تنزيلًا',
  'wpg.make': 'اصنع خلفيتك', 'wpg.makeHint': 'اختر التصميم والألوان والذكر', 'wpg.licNote': 'جميع الصور من ويكيميديا كومنز بترخيص مفتوح (CC0، ملكية عامة، CC BY، CC BY-SA). على كل صورة اسم المصوّر والترخيص.',
  'wpg.noCat': 'لم يُعثر على هذا القسم.', 'wpg.back': 'العودة إلى الخلفيات', 'wpg.count': '{n} صورة', 'wpg.soon': 'صور هذا القسم قريبًا.', 'wpg.gone': 'هذه الصورة لم تعد متاحة.',
  'wpg.download': 'تنزيل الخلفية', 'wpg.share': 'مشاركة', 'wpg.fav': 'أضف إلى المفضلة', 'wpg.faved': 'في المفضلة', 'wpg.unfaved': 'أُزيلت من المفضلة', 'wpg.set': 'تعيين كخلفية',
  'wpg.setHow': 'حُفظت الصورة. افتحها في المعرض ← ⋮ ← «تعيين كخلفية».', 'wpg.saved': 'حُفظت الصورة', 'wpg.fail': 'لم ينجح ذلك. حاول مرة أخرى.', 'wpg.copied': 'نُسخ الرابط', 'wpg.noShare': 'تعذّرت المشاركة',
  'wpg.photoBy': 'الصورة:', 'wpg.licence': 'الترخيص:', 'wpg.source': 'المصدر:', 'wpg.unknown': 'غير معروف', 'wpg.cropNote': 'قُصّت إلى 9:16 وصُغّرت للهواتف.',
  'wpg.related': 'خلفيات مشابهة', 'wpg.all': 'عرض الكل', 'wpg.more': 'عرض المزيد',
});
