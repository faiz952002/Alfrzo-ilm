// Texts for articles (migration 017): reading, writing, saving, review. Hindi, then English.
import { addStrings } from './i18n.js';

addStrings({
  'art.title': 'लेख', 'art.articles': 'लेख', 'art.latest': 'नए लेख', 'art.scholars': 'आलिमों के लेख', 'art.none': 'इस श्रेणी में अभी कोई लेख नहीं है।',
  'art.by': '{name} का लेख', 'art.byadmin': 'Alfrzo Ilm टीम', 'art.read': 'पढ़ें', 'art.save': 'लेख सेव करें', 'art.unsave': 'सेव से हटाएँ',
  'art.saved': 'लेख सेव हो गया', 'art.removed': 'सेव से हटा दिया', 'art.share': 'शेयर करें', 'art.notfound': 'यह लेख नहीं मिला',
  'art.write': 'लेख लिखें', 'art.edit': 'लेख बदलें', 'art.mine': 'मेरे लेख', 'art.mine.empty': 'आपने अभी कोई लेख नहीं लिखा।',
  'art.f.cat': 'श्रेणी', 'art.f.lang': 'भाषा', 'art.f.title': 'शीर्षक (5–150 अक्षर)', 'art.f.summary': 'छोटा सार (ज़्यादा से ज़्यादा 300 अक्षर)',
  'art.f.body': 'लेख (कम से कम 50 अक्षर)', 'art.f.bodyhint': 'नया पैराग्राफ़ शुरू करने के लिए एक ख़ाली लाइन छोड़ें। फ़ोन नंबर, ईमेल या लिंक न लिखें।',
  'art.draft': 'ड्राफ़्ट सेव करें', 'art.submit': 'जाँच के लिए भेजें', 'art.publish': 'प्रकाशित करें', 'art.delete': 'लेख हटाएँ',
  'art.delete.q': 'यह लेख हमेशा के लिए हटाएँ?', 'art.deleted': 'लेख हटा दिया गया', 'art.done.draft': 'ड्राफ़्ट सेव हो गया',
  'art.done.pending': 'लेख जाँच के लिए भेज दिया गया', 'art.done.published': 'लेख प्रकाशित हो गया',
  'art.only': 'लेख सिर्फ़ सत्यापित आलिम और एडमिन लिख सकते हैं।', 'art.off': 'लेख अभी उपलब्ध नहीं हैं।',
  'art.st.draft': 'ड्राफ़्ट', 'art.st.pending': 'जाँच में', 'art.st.published': 'प्रकाशित', 'art.st.rejected': 'वापस किया गया', 'art.st.hidden': 'छुपाया गया',
  'art.note': 'एडमिन का नोट: {note}', 'art.reedit': 'प्रकाशित लेख बदलने पर वह दोबारा जाँच में जाएगा।',
  'art.preview': 'यह लेख अभी सबको नहीं दिखता ({st})।', 'art.savedlist': 'सेव किए लेख', 'art.lang.hi': 'हिन्दी', 'art.lang.en': 'English',
  'art.len': '{n} अक्षर', 'art.cancel': 'रहने दें', 'art.min': '{n} मिनट में पढ़ें',
}, {
  'art.title': 'Article', 'art.articles': 'Articles', 'art.latest': 'Latest articles', 'art.scholars': 'Articles by scholars', 'art.none': 'No articles in this category yet.',
  'art.by': 'By {name}', 'art.byadmin': 'Alfrzo Ilm team', 'art.read': 'Read', 'art.save': 'Save article', 'art.unsave': 'Remove from saved',
  'art.saved': 'Article saved', 'art.removed': 'Removed from saved', 'art.share': 'Share', 'art.notfound': 'This article was not found',
  'art.write': 'Write an article', 'art.edit': 'Edit article', 'art.mine': 'My articles', 'art.mine.empty': 'You have not written any articles yet.',
  'art.f.cat': 'Category', 'art.f.lang': 'Language', 'art.f.title': 'Title (5–150 characters)', 'art.f.summary': 'Short summary (up to 300 characters)',
  'art.f.body': 'Article (at least 50 characters)', 'art.f.bodyhint': 'Leave an empty line to start a new paragraph. No phone numbers, e-mails or links.',
  'art.draft': 'Save draft', 'art.submit': 'Send for review', 'art.publish': 'Publish', 'art.delete': 'Delete article',
  'art.delete.q': 'Delete this article for good?', 'art.deleted': 'Article deleted', 'art.done.draft': 'Draft saved',
  'art.done.pending': 'Article sent for review', 'art.done.published': 'Article published',
  'art.only': 'Only verified scholars and admins can write articles.', 'art.off': 'Articles are not available yet.',
  'art.st.draft': 'Draft', 'art.st.pending': 'In review', 'art.st.published': 'Published', 'art.st.rejected': 'Sent back', 'art.st.hidden': 'Hidden',
  'art.note': 'Admin note: {note}', 'art.reedit': 'Editing a published article sends it for review again.',
  'art.preview': 'This article is not public yet ({st}).', 'art.savedlist': 'Saved articles', 'art.lang.hi': 'हिन्दी', 'art.lang.en': 'English',
  'art.len': '{n} characters', 'art.cancel': 'Cancel', 'art.min': '{n} min read',
});
