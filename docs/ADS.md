# Ads in the app

The app has no ad network (no AdMob, no AdSense). Their filters cannot promise that no loan, song, film, adult or
gambling ad ever appears, so every ad here is a line in `public/js/sponsor.js`, added only after the owner said yes to it.

**Never:** interest and loans, insurance, gambling and lotteries, songs, films and series, adult content, dating,
alcohol, tobacco, other drugs, astrology and amulets, politics, medicine that promises a cure, or a picture a
family could not look at together.

**Where:** at the end of an article and on the first page of the wallpapers, one card, marked "Ad". Never on Home, in the
Quran, hadith, duas, prayer, questions or calls. Nothing is counted or followed: the advertiser sees only who opens the link.

## Adding one
1. The owner gets the name, picture, sentence and link, looks at the page behind the link, and says yes.
2. Picture: square, 288 × 288 or larger, `public/img/ads/<id>.webp`.
3. A line in `SPONSORS` (`kind` must be one of `KINDS`; `until` = last day paid for), the sentence as `ad.<id>` in
   `public/js/i18n.ads.js` (Hindi, English) and `data/lang/*.json`, then `node tools/lang-build.mjs`.
4. `npm test`, merge, deploy.

An ad for an app file outside the Play Store (`apk: true`) is left out inside the Play Store app; put the store's address
in `store` once the app is there. In Play Console the question "Contains ads" is answered **Yes**.
