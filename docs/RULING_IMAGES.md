# Pictures of the Farz / Wajib / Sunnat section (`/rulings`)

`public/img/rulings/<id>.webp` (960 x 480) is the picture of one act (ids: `public/js/rulingsdata.js`), and
`hero-<ruling>.webp` the banner of a ruling (`hero-all` for `/rulings`). No picture comes from an image website.

| Pictures | Where they are from |
| --- | --- |
| sharab, jua, sood, gheebat, zina, suar, khoon, jadoo, sajdah, eid-fitr, hajj, qurbani, fitra, sajda-tilawat, salam-jawab, attahiyyat, miswak, dahini-karwat, dahine-haath-khana, baayen-haath-khana, baith-kar-peena, salam-pehle, tahajjud, dahina-joota, peer-jumerat; hero-wajib, hero-sunnat, hero-haram | Cut out of the three design pictures (Haram, Wajib, Sunnat) that the site owner supplied, numbers and buttons removed, enlarged with Real-ESRGAN |
| hero-farz, hero-makruh, hero-mustahab, hero-all; chasht, eid-adha, qibla, masjid-dua | The same pictures in other colours, crops or with a drawn frame / compass |
| witr, namaz, ruku, takbeer-haath, khade-peena, idhar-udhar, itikaf, wuzu, pani-zaya, zakat, roza, lehsun-masjid | Made for this site: own 3D models (Blender) |
| azan, shawwal, and the evening and night skies behind the figures | Made for this site: drawn |

## Rules for these pictures

* No prophet, companion or other revered person is shown. The praying figures are plain silhouettes.
* Right and left are meant literally. The sleeping man lies on his **right** side; the hand that eats is the **right**
  one in the sunnat card and the **left** one in the makruh card; the shoe is the **right** one.
* No Quran text is drawn: the pages of the open book are blank. Verses and hadith are shown as text, from `public/data`.
* `tests/rulings.test.mjs` (RL2) checks that every act has its picture, the sizes and the weight.

The rulings themselves have not been checked by a scholar yet (`REVIEWED = false`): the page says so.
