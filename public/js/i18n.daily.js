// Texts for: /daily, /prayer, /calendar, /tasbeeh (pages/daily.js, pages/tasbeeh.js). Registered into i18n.js on import.
// The dhikr phrases are the common, well-known words of remembrance; their Arabic is in pages/tasbeeh.js.
import { addStrings } from './i18n.js';

const hiMonths = ['मुहर्रम', 'सफ़र', 'रबीउल अव्वल', 'रबीउस्सानी', 'जुमादल ऊला', 'जुमादल आख़िरा', 'रजब', 'शाबान', 'रमज़ान', 'शव्वाल', 'ज़िल क़ादा', 'ज़िल हिज्जा'];
const enMonths = ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhul Qadah', 'Dhul Hijjah'];
const months = list => Object.fromEntries(list.map((n, i) => ['hm.' + (i + 1), n]));

addStrings({
  ...months(hiMonths),
  'dy.title': 'रोज़ाना', 'dy.menu': 'रोज़ाना: नमाज़, तस्बीह, कैलेंडर', 'dy.intro': 'नमाज़ के वक़्त, हिजरी तारीख़ और तस्बीह – सब एक जगह।',
  'dy.device': 'आपकी सेटिंग और गिनती सिर्फ़ इसी फ़ोन/ब्राउज़र में रहती है।',
  'dy.open': 'खोलें', 'dy.hijri': 'आज की हिजरी तारीख़', 'dy.events': 'आने वाले ख़ास दिन', 'dy.inDays': '{n} दिन बाद', 'dy.todayEv': 'आज',

  'pt.title': 'नमाज़ के वक़्त', 'pt.next': 'अगली नमाज़', 'pt.in': '{t} बाक़ी', 'pt.place': 'जगह', 'pt.pick': 'शहर चुनें',
  'pt.gps': 'मेरी लोकेशन इस्तेमाल करें', 'pt.mine': 'मेरी लोकेशन', 'pt.gpsBusy': 'लोकेशन ढूँढ रहे हैं…', 'pt.gpsNo': 'लोकेशन नहीं मिली। शहर चुन लें।',
  'pt.noPlace': 'नमाज़ के वक़्त देखने के लिए अपना शहर चुनें या लोकेशन दें।',
  'pt.method': 'हिसाब का तरीक़ा', 'pt.asr': 'अस्र का वक़्त', 'pt.shafi': 'आम (शाफ़ई, मालिकी, हंबली)', 'pt.hanafi': 'हनफ़ी',
  'pt.m.karachi': 'कराची (भारत, पाकिस्तान)', 'pt.m.mwl': 'मुस्लिम वर्ल्ड लीग', 'pt.m.isna': 'उत्तरी अमेरिका (ISNA)', 'pt.m.egypt': 'मिस्र', 'pt.m.makkah': 'उम्मुल क़ुरा, मक्का',
  'pt.fajr': 'फ़ज्र', 'pt.sunrise': 'सूरज निकलना', 'pt.dhuhr': 'ज़ुहर', 'pt.asrN': 'अस्र', 'pt.maghrib': 'मग़रिब', 'pt.isha': 'इशा',
  'pt.prev': 'पिछला दिन', 'pt.nextDay': 'अगला दिन', 'pt.today': 'आज',
  'pt.note': 'वक़्त सूरज की स्थिति से इसी फ़ोन पर निकाले जाते हैं। अपनी मस्जिद के वक़्त से कुछ मिनट का फ़र्क़ हो सकता है – जमाअत के लिए मस्जिद का वक़्त मानें।',
  'pt.privacy': 'लोकेशन सिर्फ़ इस फ़ोन में रहती है, सर्वर पर नहीं भेजी जाती।',

  'hc.title': 'हिजरी कैलेंडर', 'hc.adj': 'तारीख़ आगे/पीछे करें', 'hc.adjD': 'चाँद दिखने के हिसाब से आपके इलाक़े की तारीख़ एक-दो दिन अलग हो सकती है।',
  'hc.days': '{n} दिन', 'hc.prev': 'पिछला महीना', 'hc.next': 'अगला महीना',
  'hc.note': 'तारीख़ें उम्मुल क़ुरा कैलेंडर से हैं। रमज़ान, ईद वग़ैरह का ऐलान अपने इलाक़े की रुयते हिलाल कमेटी से ही मानें।',
  'ev.newyear': 'इस्लामी नया साल', 'ev.ashura': 'आशूरा', 'ev.israa': 'शबे मेराज', 'ev.shaban': 'शबे बरात', 'ev.ramadan': 'रमज़ान शुरू',
  'ev.qadr': 'शबे क़द्र (27वीं रात)', 'ev.fitr': 'ईदुल फ़ित्र', 'ev.arafah': 'यौमे अरफ़ा', 'ev.adha': 'ईदुल अज़हा',

  'tb.title': 'तस्बीह', 'tb.tap': 'गिनने के लिए दबाएँ', 'tb.count': 'गिनती', 'tb.target': 'लक्ष्य', 'tb.free': 'बिना सीमा',
  'tb.reset': 'शून्य करें', 'tb.resetQ': 'यह गिनती शून्य कर दें?', 'tb.done': 'माशाअल्लाह! {n} पूरे हुए', 'tb.vibrate': 'कंपन (वाइब्रेशन)',
  'tb.today': 'आज कुल', 'tb.goal': 'रोज़ का लक्ष्य', 'tb.streak': 'लगातार {n} दिन', 'tb.week': 'पिछले 7 दिन', 'tb.custom': 'अपनी संख्या',
  'tb.p.subhan': 'सुब्हानअल्लाह', 'tb.m.subhan': 'अल्लाह पाक है',
  'tb.p.hamd': 'अल्हम्दुलिल्लाह', 'tb.m.hamd': 'सारी तारीफ़ अल्लाह के लिए है',
  'tb.p.akbar': 'अल्लाहु अकबर', 'tb.m.akbar': 'अल्लाह सबसे बड़ा है',
  'tb.p.tahlil': 'ला इलाहा इल्लल्लाह', 'tb.m.tahlil': 'अल्लाह के सिवा कोई माबूद नहीं',
  'tb.p.istighfar': 'अस्तग़फ़िरुल्लाह', 'tb.m.istighfar': 'मैं अल्लाह से माफ़ी माँगता/माँगती हूँ',
  'tb.p.salawat': 'अल्लाहुम्मा सल्लि अला मुहम्मद', 'tb.m.salawat': 'ऐ अल्लाह, मुहम्मद ﷺ पर रहमत भेज',
}, {
  ...months(enMonths),
  'dy.title': 'Daily', 'dy.menu': 'Daily: prayer, tasbeeh, calendar', 'dy.intro': 'Prayer times, the Hijri date and tasbeeh – all in one place.',
  'dy.device': 'Your settings and counts stay on this phone/browser only.',
  'dy.open': 'Open', 'dy.hijri': "Today's Hijri date", 'dy.events': 'Coming special days', 'dy.inDays': 'in {n} days', 'dy.todayEv': 'Today',

  'pt.title': 'Prayer times', 'pt.next': 'Next prayer', 'pt.in': '{t} left', 'pt.place': 'Place', 'pt.pick': 'Choose a city',
  'pt.gps': 'Use my location', 'pt.mine': 'My location', 'pt.gpsBusy': 'Finding your location…', 'pt.gpsNo': 'Could not get your location. Please choose a city.',
  'pt.noPlace': 'Choose your city or share your location to see prayer times.',
  'pt.method': 'Calculation method', 'pt.asr': 'Asr time', 'pt.shafi': 'Standard (Shafi, Maliki, Hanbali)', 'pt.hanafi': 'Hanafi',
  'pt.m.karachi': 'Karachi (India, Pakistan)', 'pt.m.mwl': 'Muslim World League', 'pt.m.isna': 'North America (ISNA)', 'pt.m.egypt': 'Egypt', 'pt.m.makkah': 'Umm al-Qura, Makkah',
  'pt.fajr': 'Fajr', 'pt.sunrise': 'Sunrise', 'pt.dhuhr': 'Dhuhr', 'pt.asrN': 'Asr', 'pt.maghrib': 'Maghrib', 'pt.isha': 'Isha',
  'pt.prev': 'Previous day', 'pt.nextDay': 'Next day', 'pt.today': 'Today',
  'pt.note': 'Times are calculated on this phone from the position of the sun. They can differ by a few minutes from your mosque – follow the mosque for congregation.',
  'pt.privacy': 'Your location stays on this phone and is not sent to the server.',

  'hc.title': 'Hijri calendar', 'hc.adj': 'Adjust the date', 'hc.adjD': 'Depending on moon sighting, the date in your area can differ by a day or two.',
  'hc.days': '{n} days', 'hc.prev': 'Previous month', 'hc.next': 'Next month',
  'hc.note': 'Dates follow the Umm al-Qura calendar. For Ramadan, Eid and similar days follow the announcement of your local moon-sighting committee.',
  'ev.newyear': 'Islamic New Year', 'ev.ashura': 'Ashura', 'ev.israa': "Isra and Mi'raj", 'ev.shaban': 'Shab-e-Barat (15 Shaban)', 'ev.ramadan': 'Ramadan begins',
  'ev.qadr': 'Laylat al-Qadr (27th night)', 'ev.fitr': 'Eid al-Fitr', 'ev.arafah': 'Day of Arafah', 'ev.adha': 'Eid al-Adha',

  'tb.title': 'Tasbeeh', 'tb.tap': 'Tap to count', 'tb.count': 'Count', 'tb.target': 'Target', 'tb.free': 'No limit',
  'tb.reset': 'Reset', 'tb.resetQ': 'Reset this count to zero?', 'tb.done': 'MashaAllah! {n} completed', 'tb.vibrate': 'Vibration',
  'tb.today': 'Today in total', 'tb.goal': 'Daily goal', 'tb.streak': '{n} days in a row', 'tb.week': 'Last 7 days', 'tb.custom': 'Own number',
  'tb.p.subhan': 'SubhanAllah', 'tb.m.subhan': 'Glory be to Allah',
  'tb.p.hamd': 'Alhamdulillah', 'tb.m.hamd': 'All praise is for Allah',
  'tb.p.akbar': 'Allahu Akbar', 'tb.m.akbar': 'Allah is the Greatest',
  'tb.p.tahlil': 'La ilaha illallah', 'tb.m.tahlil': 'There is no god but Allah',
  'tb.p.istighfar': 'Astaghfirullah', 'tb.m.istighfar': 'I seek forgiveness from Allah',
  'tb.p.salawat': "Allahumma salli 'ala Muhammad", 'tb.m.salawat': 'O Allah, send blessings upon Muhammad ﷺ',
});
