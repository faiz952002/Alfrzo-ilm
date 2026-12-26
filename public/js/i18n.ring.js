// Texts of the ring: Settings -> Ringtone, and the names of the 20 ringtones.
import { addStrings } from './i18n.js';

const names = l => Object.fromEntries(Object.entries(l).map(([k, v]) => ['ring.n.' + k, v]));
addStrings({
  'ring.title': 'आने वाली कॉल', 'ring.sec': 'कॉल की घंटी', 'ring.d': 'वॉइस कॉल, वीडियो कॉल या "अभी कॉल" की गुज़ारिश आने पर यह घंटी बजती है। यह पसंद इसी फ़ोन या कंप्यूटर पर रहती है।',
  'ring.on': 'घंटी बजे', 'ring.on.d': 'बंद करने पर कॉल सिर्फ़ स्क्रीन पर दिखेगी', 'ring.vib': 'वाइब्रेशन', 'ring.vol': 'आवाज़', 'ring.pick': 'रिंगटोन चुनें', 'ring.play': '{n} सुनें', 'ring.stop': 'रोकें',
  'ring.closed': 'ऐप बंद हो तो फ़ोन का अपना अलर्ट आता है (उसकी आवाज़ फ़ोन की सेटिंग से)। इसके लिए ऊपर "फ़ोन पर अलर्ट" चालू रखें।', 'ring.link': 'रिंगटोन बदलें', 'set.ring': 'रिंगटोन',
  ...names({ classic: 'क्लासिक', oldbell: 'पुरानी घंटी', digital: 'डिजिटल', office: 'ऑफ़िस फ़ोन', chime: 'चाइम', crystal: 'क्रिस्टल', drops: 'पानी की बूँदें', birds: 'चिड़ियाँ', wood: 'लकड़ी की थाप', daff: 'दफ़', crickets: 'झींगुर', sonar: 'सोनार', pulse: 'धड़कन', cuckoo: 'कोयल घड़ी', doorbell: 'दरवाज़े की घंटी', bars: 'सुर पट्टी', windchimes: 'हवा की घंटियाँ', signal: 'सिग्नल', rising: 'चढ़ता सुर', loud: 'तेज़ अलार्म' }),
}, {
  'ring.title': 'Incoming call', 'ring.sec': 'Ringtone for calls', 'ring.d': 'This rings when a voice call, a video call or a "Call now" request comes in. The choice stays on this phone or computer.',
  'ring.on': 'Ring', 'ring.on.d': 'When off, a call is only shown on the screen', 'ring.vib': 'Vibrate', 'ring.vol': 'Volume', 'ring.pick': 'Choose a ringtone', 'ring.play': 'Play {n}', 'ring.stop': 'Stop',
  'ring.closed': 'When the app is closed, the phone shows its own alert (with the sound set in the phone). Keep "Phone alerts" above switched on for that.', 'ring.link': 'Change ringtone', 'set.ring': 'Ringtone',
  ...names({ classic: 'Classic', oldbell: 'Old bell', digital: 'Digital', office: 'Office phone', chime: 'Chime', crystal: 'Crystal', drops: 'Water drops', birds: 'Birds', wood: 'Wood knock', daff: 'Daff', crickets: 'Crickets', sonar: 'Sonar', pulse: 'Pulse', cuckoo: 'Cuckoo clock', doorbell: 'Doorbell', bars: 'Tone bars', windchimes: 'Wind chimes', signal: 'Signal', rising: 'Rising', loud: 'Loud alarm' }),
}, {
  'call.incoming': 'آنے والی کال', 'call.incoming.group': 'گروپ سیشن کی کال', 'call.voice': 'وائس کال', 'call.video': 'ویڈیو کال', 'call.accept': 'اٹھائیں', 'call.decline': 'منع کریں', 'call.anon': 'ایک رکن',
  'ring.title': 'آنے والی کال', 'ring.sec': 'کال کی گھنٹی', 'ring.d': 'وائس کال، ویڈیو کال یا "ابھی کال" کی درخواست آنے پر یہ گھنٹی بجتی ہے۔ یہ پسند اسی فون یا کمپیوٹر پر رہتی ہے۔',
  'ring.on': 'گھنٹی بجے', 'ring.on.d': 'بند کرنے پر کال صرف اسکرین پر دکھے گی', 'ring.vib': 'وائبریشن', 'ring.vol': 'آواز', 'ring.pick': 'رنگ ٹون چنیں', 'ring.play': '{n} سنیں', 'ring.stop': 'روکیں',
  'ring.closed': 'ایپ بند ہو تو فون کا اپنا الرٹ آتا ہے (اس کی آواز فون کی سیٹنگ سے)۔ اس کے لیے اوپر فون الرٹ چالو رکھیں۔', 'ring.link': 'رنگ ٹون بدلیں', 'set.ring': 'رنگ ٹون',
  ...names({ classic: 'کلاسک', oldbell: 'پرانی گھنٹی', digital: 'ڈیجیٹل', office: 'آفس فون', chime: 'چائم', crystal: 'کرسٹل', drops: 'پانی کی بوندیں', birds: 'چڑیاں', wood: 'لکڑی کی تھاپ', daff: 'دف', crickets: 'جھینگر', sonar: 'سونار', pulse: 'دھڑکن', cuckoo: 'کوئل گھڑی', doorbell: 'دروازے کی گھنٹی', bars: 'سُر پٹی', windchimes: 'ہوا کی گھنٹیاں', signal: 'سگنل', rising: 'چڑھتا سُر', loud: 'تیز الارم' }),
}, {
  'call.incoming': 'مكالمة واردة', 'call.incoming.group': 'مكالمة جلسة جماعية', 'call.voice': 'مكالمة صوتية', 'call.video': 'مكالمة مرئية', 'call.accept': 'ردّ', 'call.decline': 'رفض', 'call.anon': 'أحد الأعضاء',
  'ring.title': 'مكالمة واردة', 'ring.sec': 'رنين المكالمات', 'ring.d': 'يرنّ عند ورود مكالمة صوتية أو مرئية أو طلب "اتصل الآن". يُحفظ الاختيار على هذا الهاتف أو الحاسوب.',
  'ring.on': 'الرنين', 'ring.on.d': 'عند إيقافه تظهر المكالمة على الشاشة فقط', 'ring.vib': 'الاهتزاز', 'ring.vol': 'مستوى الصوت', 'ring.pick': 'اختر نغمة الرنين', 'ring.play': 'استمع إلى {n}', 'ring.stop': 'إيقاف',
  'ring.closed': 'إذا كان التطبيق مغلقًا يعرض الهاتف تنبيهه الخاص (بالصوت المضبوط في الهاتف). أبقِ تنبيهات الهاتف أعلاه مفعّلة لذلك.', 'ring.link': 'تغيير النغمة', 'set.ring': 'نغمة الرنين',
  ...names({ classic: 'كلاسيكي', oldbell: 'جرس قديم', digital: 'رقمي', office: 'هاتف المكتب', chime: 'رنّة هادئة', crystal: 'كريستال', drops: 'قطرات الماء', birds: 'عصافير', wood: 'طرق خشبي', daff: 'دُفّ', crickets: 'صراصير الليل', sonar: 'سونار', pulse: 'نبض', cuckoo: 'ساعة الوقواق', doorbell: 'جرس الباب', bars: 'قضبان نغمية', windchimes: 'أجراس الريح', signal: 'إشارة', rising: 'تصاعدي', loud: 'منبّه عالٍ' }),
});
