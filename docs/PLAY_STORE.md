# The Play Store app

`android/` is a Trusted Web Activity: it opens https://alfrzo-ilm.onrender.com full screen in the phone's browser engine.
All features are the website's own, so a change on the website is in the app at once. A new upload is needed only when
something in `android/` changes (name, icon, address of the site, target API).

| | |
|---|---|
| Package | `com.alfrzoilm.app` (can never be changed after the first upload) |
| Android | 7.0 and newer, target API 36 |
| Permissions | internet, notifications. Camera, microphone and location are asked for by the browser, as on the website |
| Build | `.github/workflows/android-app.yml`: lint, unsigned bundle, and the app opened on an emulator |

## Signing and the address bar
1. The bundle is signed with the **upload key**. The key file and its password are kept by the owner, never in this
   repository. A lost upload key can be reset in Play Console (Google keeps the real signing key).
   `jarsigner -keystore alfrzo-ilm-upload.jks app-release.aab upload`
2. After the first upload, Play Console → Test and release → App integrity → App signing shows the SHA-256 of **Google's**
   signing key. Add it to `public/assetlinks.json` next to the upload key and deploy. Until then an app installed from
   the store shows the address bar of the browser at the top.
3. Every upload needs a higher `versionCode` in `android/app/build.gradle`.

## Before the first upload
- **Premium (₹99) is a digital purchase:** inside a Play app Google asks for its own billing. Decision of the owner: in the
  app it cannot be bought (no button, no price, no link; `public/js/inplay.js`, `public/js/pages/membership.js`); the website
  is unchanged. Members see there until when they have it. One-to-one paid calls with a scholar stay on Razorpay.
- The site must not be asleep when Google's reviewer opens the app (free Render plan: the first visit takes ~40 s).
- A test account for the reviewer (Play Console → App content → App access), made by the owner.

## Store listing
Default language Hindi (hi-IN), second English (en-IN). Category: Education. Limits: name 30, short 80, full 4000 letters.

### Hindi
**Name:** Alfrzo Ilm: Quran, Hadith, Dua

**Short:** क़ुरआन, हदीस, दुआ, नमाज़ के वक़्त और आलिमों से दीनी सवाल-जवाब, 12 भाषाओं में।

**Full:**
```
Alfrzo Ilm दीन सीखने और सवाल पूछने की एक जगह है।

क़ुरआन
• किताब की तरह पन्ने पलटकर पढ़ें
• तिलावत सुनें, तर्जुमा पढ़ें, बुकमार्क लगाएँ
• हिफ़्ज़ के लिए अलग मोड

हदीस
• सहीह बुख़ारी, सहीह मुस्लिम और दूसरी बड़ी किताबें अरबी में, किताब और नंबर के साथ
• जिन हदीसों का हिंदी और अंग्रेज़ी तर्जुमा मौजूद है, वह भी साथ में

सवाल-जवाब
• अपना दीनी सवाल पूछें, चाहें तो गुमनाम रहकर
• सत्यापित आलिमों के जवाब पढ़ें, या उनसे कॉल का वक़्त लें

रोज़ के काम
• आपके शहर के नमाज़ के वक़्त और क़िब्ला की दिशा
• नमाज़ और क़ज़ा का हिसाब, रमज़ान के रोज़े
• चार तरह की तस्बीह, गिनती और हिसाब के साथ
• दुआ और अज़कार, अल्लाह के 99 नाम
• ज़कात का हिसाब, हिजरी कैलेंडर

सीखें
• फ़र्ज़, वाजिब, सुन्नत, हलाल और हराम: तस्वीर और हवाले के साथ (फ़िक़्ह हनफ़ी)
• लेख और क्विज़
• 1,100 से ज़्यादा इस्लामी वॉलपेपर

12 भाषाएँ: हिंदी, English, اردو, العربية, বাংলা, ગુજરાતી, मराठी, தமிழ், తెలుగు, മലയാളം, ಕನ್ನಡ, ଓଡ଼ିଆ

ज़रूरी बात: यहाँ के जवाब आम रहनुमाई के लिए हैं। निकाह-तलाक़, मीरास और दूसरे अहम मामलों में अपने इलाक़े के योग्य मुफ़्ती से ज़रूर पूछें।
```

### English
**Name:** Alfrzo Ilm: Quran, Hadith, Dua

**Short:** Quran, hadith, duas, prayer times and Q&A with scholars, in 12 languages.

**Full:**
```
Alfrzo Ilm is one place to learn your religion and to ask about it.

Quran
• Turn the pages as in a printed Mushaf
• Listen to the recitation, read the translation, keep bookmarks
• A mode for memorising (hifz)

Hadith
• Sahih al-Bukhari, Sahih Muslim and the other great books in Arabic, with book and number
• Hindi and English translations where they are available

Questions and answers
• Ask your question, anonymously if you like
• Read the answers of verified scholars, or book a call with one

Every day
• Prayer times for your city and the direction of the Qibla
• A record of your prayers, qaza and fasts
• Four kinds of tasbeeh with sound and history
• Duas and adhkar, the 99 names of Allah
• Zakat calculator and Hijri calendar

Learn
• Farz, wajib, sunnat, halal and haram, with pictures and references (Hanafi fiqh)
• Articles and a quiz
• More than 1,100 Islamic wallpapers

12 languages: Hindi, English, Urdu, Arabic, Bengali, Gujarati, Marathi, Tamil, Telugu, Malayalam, Kannada, Odia

Please note: the answers here are general guidance. For marriage and divorce, inheritance and other important matters, ask a qualified mufti near you.
```

Pictures (sent to the owner, not kept here): icon 512 × 512, feature graphic 1024 × 500, eight phone screenshots
1080 × 1920 in each language, taken from the live site.

## Answers for "App content" in Play Console
| Question | Answer |
|---|---|
| Privacy policy | https://alfrzo-ilm.onrender.com/privacy |
| Delete account (web address) | https://alfrzo-ilm.onrender.com/delete-account |
| Ads | Yes: our own ads only, each one approved by the owner (`docs/ADS.md`) |
| App access | Some parts need a sign-in: give the test account |
| Target audience | 13 and over (not made for children) |
| Content rating | Members can talk to each other and post: yes. Shares location with others: no. Digital purchases: no (Premium cannot be bought in the app). Violence, sex, drugs, gambling: none |
| News / health / finance / government app | No |

### Data safety
Everything is sent encrypted (HTTPS). Members can ask for deletion. Nothing is sold; no analytics or advertising service.

| Data | Collected | Why | Note |
|---|---|---|---|
| Name, email | yes, needed for an account | account | reading works without an account |
| Photos | optional | question picture, profile photo | |
| Files | optional | certificates of people who apply as scholars | |
| Messages | optional | chat inside a booked consultation | |
| Voice and video | passed on live during a call | calls (LiveKit) | declare as processed for a moment, not stored |
| Other content of members | optional | questions, answers, reviews, reports | |
| App activity | optional | prayer record, tasbeeh, bookmarks, place in the Quran | kept with the account after signing in |
| Purchase history | if something is bought | payments (Razorpay) | card and bank details go to Razorpay only |
| Device identifier | only if alerts are on | address for push alerts | |
| Location | no | used on the phone only, for prayer times and Qibla | never sent to the server |

Check this table against the privacy page whenever a feature changes.
