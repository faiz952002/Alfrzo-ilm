// Texts for: /terms, /refund, /contact, /delete-account (pages/legal.js). Registered into i18n.js on import.
// Every rule here must match what the app and database really do (cancel cut-off: consultation_cancel_cutoff(),
// 2 hours; refund_due on a cancelled paid booking: cancel_consultation(); Premium: one payment = a fixed number
// of days, no automatic renewal). Business details were given by the owner (2026-12-08).
import { addStrings } from './i18n.js';

addStrings({
  'lg.terms': 'नियम और शर्तें', 'lg.refund': 'रिफ़ंड और रद्द करने की नीति', 'lg.contact': 'संपर्क करें', 'lg.privacy': 'निजता नीति',
  'lg.updated': 'आख़िरी बदलाव: 8 दिसंबर 2026',
  'lg.more': 'दूसरी नीतियाँ',
  'lg.agree': 'भुगतान करके आप {terms} और {refund} से सहमत होते हैं।',

  // terms
  'tm.intro': 'Alfrzo Ilm का इस्तेमाल करके आप इन नियमों से सहमत होते हैं। कृपया इन्हें ध्यान से पढ़ें।',
  'tm.svc.t': 'सेवा क्या है', 'tm.svc.d': 'Alfrzo Ilm एक ऑनलाइन मंच है जहाँ आप दीनी सवाल पूछ सकते हैं, जाँचे गए आलिमों के जवाब, लेख और रील्स देख सकते हैं, और आलिमों से मशविरा (बातचीत, ऑडियो या वीडियो) बुक कर सकते हैं।',
  'tm.adv.t': 'जवाब किस तरह के हैं', 'tm.adv.d': 'आलिमों के जवाब और मशविरे उनकी अपनी दीनी राय हैं। ये क़ानूनी, डॉक्टरी या पैसों से जुड़ी पेशेवर सलाह नहीं हैं। ज़रूरी फ़ैसलों से पहले अपने भरोसे के जानकार से भी पूछें।',
  'tm.acc.t': 'आपका खाता', 'tm.acc.d': 'खाता बनाते समय सही जानकारी दें और अपना पासवर्ड किसी को न बताएँ। आपके खाते से जो कुछ होता है, उसकी ज़िम्मेदारी आपकी है।',
  'tm.use.t': 'सही इस्तेमाल', 'tm.use.d': 'दूसरों की इज़्ज़त करें। गाली, नफ़रत, धोखा, स्पैम या ग़ैर-क़ानूनी चीज़ें पोस्ट न करें। निजता के लिए मैसेज और सवालों में फ़ोन नंबर, ईमेल या लिंक नहीं भेजे जा सकते। सवाल, जवाब, लेख और रील्स दिखने से पहले जाँचे जा सकते हैं।',
  'tm.susp.t': 'खाता रोकना', 'tm.susp.d': 'नियम तोड़ने पर हम कोई पोस्ट हटा सकते हैं या खाता रोक सकते हैं।',
  'tm.pay.t': 'Premium और भुगतान', 'tm.pay.d': 'Premium {price} में {days} दिन के लिए मिलता है। यह अपने-आप दोबारा नहीं कटता; आगे चाहिए तो फिर से ख़रीदना होगा। मशविरे की फ़ीस आलिम तय करते हैं और बुकिंग के समय दिखती है। सारे भुगतान Razorpay के ज़रिए होते हैं; आपके कार्ड या UPI की जानकारी हमारे पास नहीं आती। रिफ़ंड के नियम रिफ़ंड नीति में हैं।',
  'tm.liab.t': 'ज़िम्मेदारी की सीमा', 'tm.liab.d': 'हम सेवा को ठीक से चलाने की पूरी कोशिश करते हैं, पर यह बिना रुकावट या बिना ग़लती चलेगी, इसकी गारंटी नहीं दे सकते। किसी जवाब या मशविरे पर लिए गए फ़ैसले की ज़िम्मेदारी आपकी अपनी है।',
  'tm.law.t': 'क़ानून', 'tm.law.d': 'ये नियम भारत के क़ानून के तहत हैं। किसी विवाद पर धनबाद, झारखंड की अदालतों का अधिकार होगा।',
  'tm.chg.t': 'बदलाव', 'tm.chg.d': 'हम ये नियम बदल सकते हैं। बदलाव इसी पन्ने पर दिखेंगे; बदलाव के बाद सेवा इस्तेमाल करने का मतलब है कि आप नए नियमों से सहमत हैं।',

  // refund
  'rf.intro': 'पैसे कब और कैसे वापस मिलते हैं, यह पन्ना साफ़ बताता है।',
  'rf.prem.t': 'Premium', 'rf.prem.d': 'भुगतान के 7 दिन के अंदर रिफ़ंड माँगने पर पूरा पैसा वापस मिलेगा, और उस भुगतान से मिले Premium दिन हट जाएँगे। 7 दिन के बाद रिफ़ंड नहीं मिलता। Premium अपने-आप दोबारा नहीं कटता, इसलिए "बंद" करने की ज़रूरत नहीं।',
  'rf.cons.t': 'मशविरा (Consultation)', 'rf.cons.d': 'आप मशविरा शुरू होने से 2 घंटे पहले तक "मेरी बुकिंग" से रद्द कर सकते हैं; पैसा दिया था तो पूरा वापस मिलेगा। 2 घंटे से कम बचे हों तो रद्द नहीं हो सकता और रिफ़ंड नहीं मिलता। अगर आलिम मशविरा रद्द करें, या तय समय पर न आएँ, तो पूरा पैसा वापस मिलेगा (न आने की सूचना हमें 7 दिन के अंदर दें)।',
  'rf.how.t': 'रिफ़ंड कैसे माँगें', 'rf.how.d': 'रद्द की गई पेड बुकिंग पर रिफ़ंड अपने-आप "बाक़ी" दिखता है। Premium या आलिम के न आने पर नीचे दिए ईमेल पर लिखें: अपना खाते वाला ईमेल, भुगतान की तारीख़ और वजह।',
  'rf.time.t': 'पैसा कब आएगा', 'rf.time.d': 'मंज़ूरी के बाद रिफ़ंड उसी तरीक़े (UPI, कार्ड, नेट बैंकिंग) में Razorpay के ज़रिए भेजा जाता है। बैंक में आने में आम तौर पर 5–7 कामकाजी दिन लगते हैं।',

  // contact
  'ct.intro': 'किसी भी सवाल, शिकायत या रिफ़ंड के लिए हमसे संपर्क करें।',
  'ct.name': 'नाम', 'ct.addr': 'पता', 'ct.mail': 'ईमेल', 'ct.place': 'धनबाद, झारखंड, भारत',
  'ct.mail.none': 'संपर्क ईमेल अभी सेट नहीं है।',
  'ct.help': 'ऐप के अंदर किसी सवाल, जवाब या बातचीत की शिकायत उसी जगह "रिपोर्ट करें" से भी कर सकते हैं।',
  // /delete-account
  'da.how.t': 'खाता कैसे हटाएँ', 'da.open': 'सेटिंग्स खोलें',
  'da.how.d': 'लॉगिन कीजिए, सेटिंग्स खोलिए और सबसे नीचे "{btn}" दबाइए। पक्का करने के लिए पासवर्ड एक बार फिर माँगा जाता है, फिर खाता तुरंत हट जाता है।',
  'da.mail': 'लॉगिन नहीं हो रहा? अपने खाते वाले ईमेल से हमें लिखिए। खाता आपका है, यह देखकर हम उसे हटा देंगे:',
}, {
  'lg.terms': 'Terms & Conditions', 'lg.refund': 'Refund & Cancellation Policy', 'lg.contact': 'Contact us', 'lg.privacy': 'Privacy policy',
  'lg.updated': 'Last updated: 8 December 2026',
  'lg.more': 'Other policies',
  'lg.agree': 'By paying you agree to the {terms} and the {refund}.',

  'tm.intro': 'By using Alfrzo Ilm you agree to these terms. Please read them carefully.',
  'tm.svc.t': 'The service', 'tm.svc.d': 'Alfrzo Ilm is an online platform where you can ask Islamic questions, read answers, articles and reels from verified scholars, and book consultations (chat, audio or video) with scholars.',
  'tm.adv.t': 'What the answers are', 'tm.adv.d': "Scholars' answers and consultations are their own religious opinion. They are not legal, medical or financial professional advice. For important decisions, also ask someone you trust.",
  'tm.acc.t': 'Your account', 'tm.acc.d': 'Give true information when you sign up and keep your password to yourself. You are responsible for what happens with your account.',
  'tm.use.t': 'Fair use', 'tm.use.d': 'Respect others. Do not post abuse, hate, fraud, spam or anything illegal. To protect privacy, phone numbers, emails and links cannot be shared in messages and questions. Questions, answers, articles and reels may be reviewed before they appear.',
  'tm.susp.t': 'Suspension', 'tm.susp.d': 'If the rules are broken, we may remove a post or suspend an account.',
  'tm.pay.t': 'Premium and payments', 'tm.pay.d': "Premium costs {price} for {days} days. It does not renew automatically; buy it again if you want more. Consultation fees are set by the scholar and shown before booking. All payments go through Razorpay; we never receive your card or UPI details. Refund rules are in the refund policy.",
  'tm.liab.t': 'Limitation of liability', 'tm.liab.d': 'We do our best to keep the service running well, but cannot promise it will be uninterrupted or error-free. Decisions you take based on an answer or consultation are your own responsibility.',
  'tm.law.t': 'Law', 'tm.law.d': 'These terms are governed by the laws of India. The courts of Dhanbad, Jharkhand have jurisdiction over any dispute.',
  'tm.chg.t': 'Changes', 'tm.chg.d': 'We may change these terms. Changes appear on this page; using the service after a change means you accept the new terms.',

  'rf.intro': 'This page explains when and how money is returned.',
  'rf.prem.t': 'Premium', 'rf.prem.d': 'Ask for a refund within 7 days of paying and you get the full amount back; the Premium days from that payment are removed. After 7 days there is no refund. Premium never renews automatically, so there is nothing to cancel.',
  'rf.cons.t': 'Consultations', 'rf.cons.d': 'You can cancel a consultation from "My bookings" up to 2 hours before it starts; if you paid, you get the full amount back. With less than 2 hours left it cannot be cancelled and there is no refund. If the scholar cancels, or does not attend at the booked time, you get the full amount back (tell us within 7 days if the scholar did not attend).',
  'rf.how.t': 'How to ask for a refund', 'rf.how.d': 'A cancelled paid booking shows "Refund pending" by itself. For Premium, or a scholar who did not attend, write to the email below with your account email, the payment date and the reason.',
  'rf.time.t': 'When the money arrives', 'rf.time.d': 'Once approved, the refund is sent through Razorpay to the same method you paid with (UPI, card, net banking). It usually reaches your bank in 5–7 working days.',

  'ct.intro': 'Contact us for any question, complaint or refund.',
  'ct.name': 'Name', 'ct.addr': 'Address', 'ct.mail': 'Email', 'ct.place': 'Dhanbad, Jharkhand, India',
  'ct.mail.none': 'A contact email has not been set yet.',
  'ct.help': 'Inside the app you can also report a question, answer or conversation with its "Report" button.',
  // /delete-account
  'da.how.t': 'How to delete your account', 'da.open': 'Open settings',
  'da.how.d': 'Sign in, open Settings and press "{btn}" at the bottom. Your password is asked once more, then the account is deleted at once.',
  'da.mail': 'Cannot sign in? Write to us from the email address of your account. We check that the account is yours and delete it:',
});
