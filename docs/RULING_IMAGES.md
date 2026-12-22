# Pictures of the Farz / Wajib / Sunnat / Halal / Haram section (`/rulings`)

`public/img/rulings/<id>.webp` (960 x 480) is the picture of one act (ids: `data/rulings/<kind>.json`), and
`hero-<ruling>.webp` the banner of a ruling (`hero-all` for `/rulings`).

The acts are kept in `data/rulings/<kind>.json`, one per line. After a change run `node data/rulings/pack.mjs`: it writes
the packed copies in `public/data/rulings` that the site loads.

| Pictures | Where they are from |
| --- | --- |
| namaz, roza, zakat, hajj, wuzu, ruku, sajdah, takbeer-tahreema; sharab, jua, sood, gheebat, zina, suar, khoon, jadoo; eid-fitr, qurbani, fitra, sajda-tilawat, salam-jawab, attahiyyat; miswak, dahini-karwat, dahine-haath-khana, baayen-haath-khana, baith-kar-peena, salam-pehle, tahajjud, dahina-joota, peer-jumerat; hero-farz, hero-wajib, hero-sunnat, hero-haram | Cut out of the four design pictures (Farz, Wajib, Sunnat, Haram) that the site owner supplied, numbers and buttons removed, enlarged with Real-ESRGAN |
| hero-makruh, hero-mustahab, hero-halal, hero-all; chasht, eid-adha, qibla, masjid-dua | The same pictures in other colours, crops or with a drawn frame / compass |
| qiyam, qada-akhira, do-sajde, qauma, jalsa, qada-oola, lafz-salam, qunoot, sajda-sahw, sune-sajda, naak-sajda, haath-baandhna, ruku-tasbeeh, ghutne-pakadna, salam-pherna, witr, takbeer-haath, khade-peena, idhar-udhar, itikaf, pani-zaya, lehsun-masjid, azan, shawwal | Made for this site: own 3D figures (Blender) or the outline of the praying man of the Farz picture, in front of drawn skies |
| teen-saans, miswak-roza, salam-poora | Made for this site: the glass of the Sunnat design picture three times; its miswak on a drawn evening sky; the words of the greeting (Amiri font) over hero-sunnat |
| all others | Photos of photographers, found in Google's Open Images list; each one is named below and on the page of its act |

## Rules for these pictures

* No prophet, companion or other revered person is shown.
* The Haram and Makruh cards show things, not people who could be recognised. No photo is used twice.
* The "forbidden" sign is left out where the thing in the photo is good in itself (a prayer rug, a headscarf, a book ...).
* Right and left are meant literally. The sleeping man lies on his **right** side; the hand that eats is the **right**
  one in the sunnat card and the **left** one in the makruh card; the shoe is the **right** one.
* No Quran text is drawn: the open book of the design pictures is blank, the photos show real printed copies. Verses and
  hadith are shown as text, from `public/data`.
* `tests/rulings.test.mjs` (RL2) checks that every act has its picture, the sizes and the weight.

The rulings themselves have not been checked by a scholar yet (`REVIEWED = false`): the page says so.

<!-- photo list -->
## Photographers

All of these photos are listed in Open Images as [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). They were cropped to 2:1, their
colours were changed a little, and on most Haram cards a "forbidden" sign was drawn over them.

| Act | Photographer | Photo |
| --- | --- | --- |
| tawheed | Dave Young | https://www.flickr.com/photos/dcysurfer/2119392140 |
| farishte | Mary Bliss | https://www.flickr.com/photos/dreamcicle/1363357046 |
| kitabein | Charles Hackley | https://www.flickr.com/photos/hackleypubliclibrary/16485253616 |
| rasool | Tom Thai | https://www.flickr.com/photos/eviltomthai/3580438124 |
| khatm-nubuwwat | oft-quoted Mandrake Silvertongue | https://www.flickr.com/photos/alex_m_jones/545437541 |
| aakhirat | Ryk Neethling | https://www.flickr.com/photos/rykneethling/6615372833 |
| taqdeer | Mike Lewinski | https://www.flickr.com/photos/ikewinski/9508586593 |
| hubb-e-rasool | kanegen | https://www.flickr.com/photos/kanegen/4176683034 |
| itaat | RAYANDBEE | https://www.flickr.com/photos/rayandbee/5779861183 |
| ikhlaas | Subharnab Majumdar | https://www.flickr.com/photos/subharnab/2803173834 |
| taqwa | Moyan Brenn | https://www.flickr.com/photos/aigle_dore/9053939735 |
| tauba | John Haslam | https://www.flickr.com/photos/foxypar4/2580060372 |
| tawakkul | acebal | https://www.flickr.com/photos/acebal/4672307539 |
| shukr | Joi Ito | https://www.flickr.com/photos/joi/3992091406 |
| sabr | Harold Litwiler | https://www.flickr.com/photos/a_little_brighter/19970975379 |
| durood-umr | Amani Hasan | https://www.flickr.com/photos/amani1306/2571851009 |
| chehra-dhona | Ivars Dicpeteris | https://www.flickr.com/photos/124813408@N04/17145452577 |
| haath-kohni | Joe Cheng | https://www.flickr.com/photos/jcheng/11438637 |
| sar-chauthai | Jojo Cruzado | https://www.flickr.com/photos/tungz10/4695129075 |
| paon-dhona | paulshaffner | https://www.flickr.com/photos/paulshaffner/2580734838 |
| ghusl-kulli | Malcolm Tredinnick | https://www.flickr.com/photos/malcolmtredinnick/2890498805 |
| ghusl-naak | Jared | https://www.flickr.com/photos/jared422/15894361786 |
| ghusl-badan | 準建築人手札網站 Forgemind ArchiMedia | https://www.flickr.com/photos/eager/8852114302 |
| haiz-ghusl | 準建築人手札網站 Forgemind ArchiMedia | https://www.flickr.com/photos/eager/5655051383 |
| tayammum-niyat | Antonio Tajuelo | https://www.flickr.com/photos/antoniotajuelo/3672235967 |
| tayammum-chehra | kyle post | https://www.flickr.com/photos/46244456@N02/7109620607 |
| tayammum-haath | Monica Guy | https://www.flickr.com/photos/53881187@N02/4983987437 |
| badan-paak | Ralph Hockens | https://www.flickr.com/photos/rhockens/3835405462 |
| kapde-paak | Rusty Clark - On the Air M-F 8am-noon | https://www.flickr.com/photos/rusty_clark/6227965116 |
| jagah-paak | Wonderlane | https://www.flickr.com/photos/wonderlane/9613780112 |
| satar-chhupana | Clean Wal-Mart | https://www.flickr.com/photos/cleanwalmart/404208552 |
| waqt | Jeremy Segrott | https://www.flickr.com/photos/126337928@N05/20859580571 |
| niyyat | ayako | https://www.flickr.com/photos/ayk/3460579 |
| qirat | Free Pictures  4K | https://www.flickr.com/photos/firaskaheel/18503660829 |
| fajr-farz | momo | https://www.flickr.com/photos/kudumomo/17927670655 |
| zuhr-farz | MrT HK | https://www.flickr.com/photos/mrthk/16155348288 |
| asr-farz | David Lisbona | https://www.flickr.com/photos/dlisbona/50691422 |
| maghrib-farz | Brian Jeffery Beggerly | https://www.flickr.com/photos/beggs/15173639794 |
| isha-farz | Jhong Dizon | https://www.flickr.com/photos/japokskee/4205499985 |
| juma-farz | watchsmart | https://www.flickr.com/photos/watchsmart/3276049078 |
| qaza-namaz | Hans Westbeek | https://www.flickr.com/photos/hans-westbeek/1193446454 |
| janaza | BerndMo | https://www.flickr.com/photos/49677509@N00/3634377246 |
| mayyit-ghusl | raider of gin | https://www.flickr.com/photos/fairerdingo/19037561253 |
| kafan | Mark B. Schlemmer | https://www.flickr.com/photos/mbschlemmer/13255109805 |
| dafan | R/DV/RS | https://www.flickr.com/photos/redvers/976692661 |
| roza-niyat | Murtaza Imran Ali | https://www.flickr.com/photos/murtazabravo/1016176309 |
| roza-rukna | Jim Peake | https://www.flickr.com/photos/mysuccessgatewaycom/16340813399 |
| qaza-roza | myfreeweb | https://www.flickr.com/photos/lol2fast4u/5517759922 |
| fidya | Andrew Hyde | https://www.flickr.com/photos/bouldair/5302916218 |
| kaffara-roza | David Blaine | https://www.flickr.com/photos/39718079@N00/5028594916 |
| zakat-sona | OC Always | https://www.flickr.com/photos/ocalways/7431435826 |
| zakat-tijarat | macinate | https://www.flickr.com/photos/macinate/2061434793 |
| zakat-janwar | allispossible.org.uk | https://www.flickr.com/photos/wheatfields/2439817188 |
| zakat-mustahiq | Amine AGREBI | https://www.flickr.com/photos/agrebi_design/3257788937 |
| ihram | Basheer Olakara | https://www.flickr.com/photos/olakara/8468058875 |
| arafat | Tyler Bell | https://www.flickr.com/photos/tylerbell/4104328832 |
| tawaf-ziyarat | Amalia Sari | https://www.flickr.com/photos/absolutraia/17544204975 |
| ilm | Brian Turner | https://www.flickr.com/photos/60588258@N00/4044983693 |
| quran-yaad | Free Pictures  4K | https://www.flickr.com/photos/firaskaheel/15962907254 |
| quran-amal | ercwttmn | https://www.flickr.com/photos/ricoslounge/80658268 |
| sawal | Danielle Buma | https://www.flickr.com/photos/-elleinad-/2492771221 |
| amr-maroof | david__jones | https://www.flickr.com/photos/cloudsoup/4497219778 |
| hifz-kifaya | Melissa  Wall | https://www.flickr.com/photos/melissawall/7225866440 |
| halal-rozi | Pete Bellis | https://www.flickr.com/photos/video4net/4103715296 |
| naap-poora | Naval History & Heritage Command | https://www.flickr.com/photos/navalhistory/11715228076 |
| qarz-lautana | Images Money | https://www.flickr.com/photos/59937401@N07/5857220614 |
| amanat | David Costa | https://www.flickr.com/photos/101899087@N06/9825068354 |
| insaaf | DonkeyHotey | https://www.flickr.com/photos/donkeyhotey/7468312536 |
| gawahi | redspotted | https://www.flickr.com/photos/redspotted/4690298275 |
| ahad | John Patrick Robichaud | https://www.flickr.com/photos/troismarteaux/2054161107 |
| sach | David Spender | https://www.flickr.com/photos/dspender/2564236129 |
| ittihad | Patrick  McConahay | https://www.flickr.com/photos/pat_mcconahay/15542646170 |
| sulah | Leszek Kozlowski | https://www.flickr.com/photos/bilk/4158041273 |
| jaan-bachana | Elliott Brown | https://www.flickr.com/photos/ell-r-brown/5324887359 |
| khud-hifazat | steve lodefink | https://www.flickr.com/photos/lodefink/5886871494 |
| mazloom-madad | Lisa Williams | https://www.flickr.com/photos/pixellou/5018547147 |
| sharmgah | Steve Collis | https://www.flickr.com/photos/swampa/8648404596 |
| nigah-neechi | Catface27 | https://www.flickr.com/photos/catsanchez/16251987612 |
| parda | MAURO CATEB | https://www.flickr.com/photos/mauroescritor/8120412765 |
| maa-baap-khidmat | osseous | https://www.flickr.com/photos/osseous/18750043814 |
| rishta-jodna | ㇹヮィㇳ | https://www.flickr.com/photos/shirokazan/7334066032 |
| biwi-kharcha | Julie Magro | https://www.flickr.com/photos/magro-family/6140765820 |
| aulad-tarbiyat | Hobbies on a Budget | https://www.flickr.com/photos/62030038@N02/8429799567 |
| aurat-huqooq | Utpal Vaishnav | https://www.flickr.com/photos/utpalvaishnav/4134072214 |
| iddat | Erich Ferdinand | https://www.flickr.com/photos/erix/3423325848 |
| iddat-wafat | Thank you for visiting my page | https://www.flickr.com/photos/davebloggs007/19837414702 |
| virasat-taqseem | Shane Becker | https://www.flickr.com/photos/veganstraightedge/3624002453 |
| wasiyat | Arek Olek | https://www.flickr.com/photos/arekolek/8338198550 |
| yateem-lautana | Narin BI | https://www.flickr.com/photos/bnarin/5557947932 |
| kaffara-qasam | Chicken Maison | https://www.flickr.com/photos/chickenmaison/7663862556 |
| kaffara-qatl | Robert Young | https://www.flickr.com/photos/robertpaulyoung/3103861047 |
| maal-hifazat | frankieleon | https://www.flickr.com/photos/armydre2008/3571754112 |
| mohlat | Karen | https://www.flickr.com/photos/56832361@N00/3203909371 |
| tehqeeq | psyberartist | https://www.flickr.com/photos/psyberartist/7575055990 |
| juma-khutba | CHeitz | https://www.flickr.com/photos/coreyheitzmd/15403200052 |
| kufr-bachna | Miguel Vieira | https://www.flickr.com/photos/miguelvieira/4699505699 |
| zikr | Imaginarium-Annelise | https://www.flickr.com/photos/imaginarium-annelise/7803409824 |
| fatiha | Muhammad Ghouri | https://www.flickr.com/photos/etobicokesouth/566912940 |
| surah-milana | D@LY3D | https://www.flickr.com/photos/daly3d/8365073281 |
| pehli-do | Ronald Musni | https://www.flickr.com/photos/ronaldferrermusni_photography/5532994844 |
| tadeel | Martin Hefner | https://www.flickr.com/photos/martinhefner/8899613142 |
| jehri | Vyacheslav Argenberg | https://www.flickr.com/photos/argenberg/168366327 |
| sirri | Robert Lowe | https://www.flickr.com/photos/rmlowe/4351782494 |
| eid-takbeerat | $udhakar | https://www.flickr.com/photos/chandamama/7995304799 |
| imam-pairwi | Russ | https://www.flickr.com/photos/russ-w/14289558612 |
| khamosh-muqtadi | Sarvodaya Shramadana Movement | https://www.flickr.com/photos/sarvodaya/353728971 |
| lautana-namaz | Bogdan Migulski | https://www.flickr.com/photos/migulski/3191793788 |
| nafl-poori | Wicker Paradise | https://www.flickr.com/photos/wicker-furniture/8721968813 |
| mannat-namaz | Carpetbeggers - Discount Persian Rugs | https://www.flickr.com/photos/carpetbeggers/9518679489 |
| witr-qaza | Iain A Wanless | https://www.flickr.com/photos/reemul/10784989426 |
| juma-azaan-kaam | wyinoue | https://www.flickr.com/photos/wyi/3416829001 |
| khutba-khamoshi | Jorge Láscar | https://www.flickr.com/photos/jlascar/8394693292 |
| takbeer-tashreeq | Varun Shiv Kapur | https://www.flickr.com/photos/varunshiv/5164460926 |
| qurbani-waqt | arwen_cz | https://www.flickr.com/photos/28450828@N02/6061690550 |
| qurbani-aib | J | https://www.flickr.com/photos/12452432@N03/4757676924 |
| qurbani-umr | Stacey MacNaught | https://www.flickr.com/photos/staceycav/9431697926 |
| qurbani-qaza | Lindsay Wilson | https://www.flickr.com/photos/snailsareslimy/5927713168 |
| fitra-bachche | Jenn Durfey | https://www.flickr.com/photos/dottiemae/5187413991 |
| ushr | John Clift | https://www.flickr.com/photos/johnnydante/3749180480 |
| mannat | Stefano Mortellaro | https://www.flickr.com/photos/fazen/5021494 |
| mannat-roza | Two Helmets Cooking | https://www.flickr.com/photos/34338566@N08/3189685666 |
| mannat-itikaf | Larry Wentzel | https://www.flickr.com/photos/wentzelepsy/3805022044 |
| darhi | Thomas Au | https://www.flickr.com/photos/mk_is_here/7026667435 |
| quran-wuzu | Iqbal Osman | https://www.flickr.com/photos/82066314@N06/9557296994 |
| tajweed | sangpengembara | https://www.flickr.com/photos/iwan_pribadi/4869427141 |
| durood-naam | upyernoz | https://www.flickr.com/photos/upyernoz/48715490 |
| miqat | Tracy Hunter | https://www.flickr.com/photos/tracyhunter/16861109168 |
| saee | Meena Kadri | https://www.flickr.com/photos/meanestindian/335172548 |
| saee-safa | Wonderlane | https://www.flickr.com/photos/wonderlane/4495820695 |
| saee-paidal | discovercolombia.com | https://www.flickr.com/photos/25807188@N02/5167362858 |
| muzdalifa | hajj2006 | https://www.flickr.com/photos/alienated/106762447 |
| muzdalifa-namaz | Mike Lewinski | https://www.flickr.com/photos/ikewinski/8106387198 |
| arafat-maghrib | eviljohnius | https://www.flickr.com/photos/eviljohnius/2906791013 |
| rami | Mad House Photography | https://www.flickr.com/photos/mad_house_photography/4283088457 |
| rami-din | takomabibelot | https://www.flickr.com/photos/38782010@N00/250615358 |
| halq | photosteve101 | https://www.flickr.com/photos/42931449@N07/5506706668 |
| hajj-tarteeb | Thomas Bresson | https://www.flickr.com/photos/computerhotline/4150889104 |
| hajj-qurbani | brittgow | https://www.flickr.com/photos/brittgow/4781721185 |
| tawaf-wida | Ahmad Bagadood | https://www.flickr.com/photos/tawqee3/2394780139 |
| tawaf-wuzu | Arwen Abenstern - KWP | https://www.flickr.com/photos/arwen-abendstern/2492122890 |
| tawaf-daayein | Mike Lewinski | https://www.flickr.com/photos/ikewinski/7997559540 |
| tawaf-namaz | Leonardo Aguiar | https://www.flickr.com/photos/sensechange/6940331833 |
| tawaf-hateem | Muhammad Ghouri | https://www.flickr.com/photos/etobicokesouth/26362354 |
| tawaf-saat | Ali from Riyadh : ) | https://www.flickr.com/photos/rainsong/6886916740 |
| tawaf-satar | Iqbal Osman | https://www.flickr.com/photos/82066314@N06/15056574694 |
| hajj-dam | Ian Lee | https://www.flickr.com/photos/ian02054/17779354101 |
| ihram-parhez | sarah.mckenzie11 | https://www.flickr.com/photos/47353545@N07/4361175986 |
| umrah-halq | I'm a G!RL | https://www.flickr.com/photos/rm-world/3098246527 |
| hajj-jaldi | Martijn | https://www.flickr.com/photos/41050948@N07/12884867564 |
| mehar-muqarrar | Kai Cai | https://www.flickr.com/photos/129484937@N04/15482077753 |
| muta | sara marlowe | https://www.flickr.com/photos/saramarlowe/2989514575 |
| sog | Christian Schnettelker | https://www.flickr.com/photos/manoftaste-de/9633432731 |
| iddat-ghar | Garry Knight | https://www.flickr.com/photos/garryknight/15083885116 |
| iddat-kharcha | el7bara | https://www.flickr.com/photos/el7bara/41643911 |
| barabari | Grannies Kitchen | https://www.flickr.com/photos/grannieskitchen/4363548485 |
| rishtedar-kharcha | William Warby | https://www.flickr.com/photos/wwarby/4915949921 |
| gum-cheez | Michael Pollak | https://www.flickr.com/photos/michaelpollak/8784244485 |
| nuqsaan | Kitty Terwolbeck | https://www.flickr.com/photos/kittysfotos/7545953418 |
| chheenk-jawab | Brian Reid | https://www.flickr.com/photos/brianreidfurniture/4106331345 |
| gunah-itaat | Charleston's TheDigitel | https://www.flickr.com/photos/29456235@N04/5396287733 |
| haq-maafi | Ree Dexter | https://www.flickr.com/photos/rdexter/4996110254 |
| fatiha-pehle | Jorge Láscar | https://www.flickr.com/photos/jlascar/18357138394 |
| tarteeb-qaza | Kevin Jarrett | https://www.flickr.com/photos/kjarrett/8124458199 |
| qurbani-din | Prince Roy | https://www.flickr.com/photos/princeroy/3909091801 |
| qurbani-ujrat | Didriks | https://www.flickr.com/photos/dinnerseries/17783706529 |
| baaki-din-rukna | Karen | https://www.flickr.com/photos/56832361@N00/141185977 |
| chaand-dekhna | Iain Cameron | https://www.flickr.com/photos/igcameron/16003347104 |
| mahram-safar | Deb Nystrom | https://www.flickr.com/photos/stella12/6170236890 |
| bachche-namaz | Piyush Kumar | https://www.flickr.com/photos/piyushkumar1/11846149956 |
| bistar-alag | Steve Mays | https://www.flickr.com/photos/smays/4456293976 |
| burai-rokna | David Lofink | https://www.flickr.com/photos/lofink/4447262258 |
| qanoon | Janet Lindenmuth | https://www.flickr.com/photos/j3net/6685173721 |
| mashwara | Wonderlane | https://www.flickr.com/photos/wonderlane/7244642326 |
| raaz | Dávid Sterbik | https://www.flickr.com/photos/27427786@N06/4406109015 |
| mazdoori-dena | Dave Catchpole | https://www.flickr.com/photos/yaketyyakyak/15499055622 |
| aib-batana | GillyBerlin | https://www.flickr.com/photos/gillyberlin/10867834175 |
| bhooka | Fred Benenson | https://www.flickr.com/photos/fcb/2599010738 |
| jaanwar-kharcha | Rhian | https://www.flickr.com/photos/rhian/5033258030 |
| wasiyat-likhna | Dmitry Dzhus | https://www.flickr.com/photos/nothingpersonal/5117240493 |
| bismillah-wuzu | Ariful Haque Bhuiyan | https://www.flickr.com/photos/arifbd111/3166891699 |
| haath-dhona | Fabrício Marcon | https://www.flickr.com/photos/cadeafoto/5406248513 |
| kulli | Dmitry Kalinin | https://www.flickr.com/photos/tree_leaf_clover/6508860689 |
| naak-paani | Gavin Schaefer | https://www.flickr.com/photos/uxud/3626296189 |
| teen-baar-dhona | David Stanley | https://www.flickr.com/photos/davidstanleytravel/8906629286 |
| daayein-se-wuzu | the Italian voice | https://www.flickr.com/photos/desiitaly/2254327579 |
| daarhi-khilal | Doggettx | https://www.flickr.com/photos/doggettx/2775205322 |
| ungli-khilal | Katherine Johnson | https://www.flickr.com/photos/aka_kath/213655846 |
| sar-ka-masah | J. FROG | https://www.flickr.com/photos/jfrogg/5641998985 |
| kaan-ka-masah | Simon_sees | https://www.flickr.com/photos/39551170@N02/15552263008 |
| wuzu-dua | Et-Zeichen | https://www.flickr.com/photos/78948650@N08/14354254058 |
| khala-dua | Chris Lattuada | https://www.flickr.com/photos/blineconstruction/5244658360 |
| khala-nikalna | Julian Burgess | https://www.flickr.com/photos/aubergene/970367879 |
| istinja | Hafiz Issadeen | https://www.flickr.com/photos/yimhafiz/4011545628 |
| paani-istinja | Kevin Hutchinson | https://www.flickr.com/photos/hutchike/204208369 |
| juma-ghusl | j bizzie | https://www.flickr.com/photos/k9d/8264317178 |
| ghusl-tareeqa | George M. Groutas | https://www.flickr.com/photos/jorge-11/5117840983 |
| naakhun | Emilian Robert Vicol | https://www.flickr.com/photos/free-stock/6970874548 |
| moonchh | Yandle | https://www.flickr.com/photos/yandle/3493158311 |
| baghal | mjtmail (tiggy) | https://www.flickr.com/photos/mjtmail/13915752234 |
| chalis-din | Maurina Rara | https://www.flickr.com/photos/maurina/4884203695 |
| khatna | Jornny Liu | https://www.flickr.com/photos/for3w/2207880039 |
| kanghi | Klaus Post | https://www.flickr.com/photos/klauspost/92782973 |
| surma | Renam Lima | https://www.flickr.com/photos/iwannabeyou/4558838013 |
| khushbu | joeannenah | https://www.flickr.com/photos/joannao/146802168 |
| azaan-jawab | yeowatzup | https://www.flickr.com/photos/yeowatzup/4324808056 |
| azaan-dua | Maurina Rara | https://www.flickr.com/photos/maurina/7573601544 |
| iqamat | nyuepik | https://www.flickr.com/photos/nyuepik/5531174806 |
| jamaat | Jordi Bernabeu Farrús | https://www.flickr.com/photos/jordibernabeu/14789402561 |
| saf | Jan Smith | https://www.flickr.com/photos/26085795@N02/4705987360 |
| sana | Aaron Garza | https://www.flickr.com/photos/ethnocentrized/10067777033 |
| taawwuz | Jean-Pierre Dalbéra | https://www.flickr.com/photos/dalbera/5594565005 |
| ameen | Guilhem Vellut | https://www.flickr.com/photos/o_0/65831812 |
| sajde-tasbeeh | Fort George G. Meade Public Affairs Office | https://www.flickr.com/photos/ftmeade/19537989730 |
| durood-namaz | KELANTAN JOTTINGS | https://www.flickr.com/photos/budakkelantan/4313232234 |
| dua-e-masura | Christopher | https://www.flickr.com/photos/qilin/3923341428 |
| tasbeeh-33 | elif ayse | https://www.flickr.com/photos/elifayse/42473842 |
| fajr-sunnat | 狐☯忠 ❂ Fidelis | https://www.flickr.com/photos/vulpesfidelis/6444174341 |
| zuhr-sunnat | ITU Pictures | https://www.flickr.com/photos/itupictures/14330845814 |
| maghrib-sunnat | abbilder | https://www.flickr.com/photos/abbilder/8732259810 |
| isha-sunnat | Arian Zwegers | https://www.flickr.com/photos/azwegers/6488850547 |
| taraweeh | Adhi Rachdian | https://www.flickr.com/photos/rachdian/14787558166 |
| masjid-nikalna | Varun Shiv Kapur | https://www.flickr.com/photos/varunshiv/5163858005 |
| tahiyyatul-masjid | upyernoz | https://www.flickr.com/photos/upyernoz/2896634361 |
| sutra | Ramnath Bhat | https://www.flickr.com/photos/ramnath1971/9660884971 |
| juma-jaldi | Mark Bold | https://www.flickr.com/photos/markbold/191094282 |
| juma-tayyari | Danielle Elder | https://www.flickr.com/photos/heydanielle/4975053515 |
| juma-durood | Ahmed Sadoon | https://www.flickr.com/photos/ahmedsadoon/14331955396 |
| juma-baad | elif ayse | https://www.flickr.com/photos/elifayse/16272611 |
| kusoof | Abel Pardo López | https://www.flickr.com/photos/sancho_panza/54940367 |
| istisqa | Dietmar Down Under | https://www.flickr.com/photos/dietmardownunder/3688771588 |
| eid-khajoor | Itinerant Tightwad | https://www.flickr.com/photos/itineranttightwad/3694711629 |
| eid-raasta | Tejvan Pettinger | https://www.flickr.com/photos/tejvan/7922150828 |
| bismillah-khana | Paul Joseph | https://www.flickr.com/photos/sashafatcat/469572854 |
| apne-saamne | Gagandeep Sapra | https://www.flickr.com/photos/gagandeepsapra/5276421343 |
| teen-ungli | Gagandeep Sapra | https://www.flickr.com/photos/gagandeepsapra/5277030648 |
| girra-luqma | Stacy Spensley | https://www.flickr.com/photos/notahipster/4129309424 |
| bartan-saaf | Didriks | https://www.flickr.com/photos/dinnerseries/6987209151 |
| khane-ki-dua | Jimmy Tan | https://www.flickr.com/photos/jimmytst/10818350825 |
| ikatthe-khana | budawood | https://www.flickr.com/photos/budawood/8435090147 |
| aib-na-nikalna | rusvaplauke | https://www.flickr.com/photos/rusvaplauke/1039497940 |
| pilane-wala | Andrew Hitchcock | https://www.flickr.com/photos/adpowers/7952248 |
| doodh-dua | Rebecca Siegel | https://www.flickr.com/photos/grongar/4831046292 |
| khajoor-iftar | Laura Hadden | https://www.flickr.com/photos/raucousrage/16226438781 |
| iftar-jaldi | Ross Griff | https://www.flickr.com/photos/rossaroni/13998896532 |
| sehri | Sergei Tereschenko | https://www.flickr.com/photos/deankts/14378918984 |
| iftar-dua | neekoh.fi | https://www.flickr.com/photos/neekohfi/5607449499 |
| aakhri-ashra | Bureau  of Land Management | https://www.flickr.com/photos/mypubliclands/16358792937 |
| chaand-dua | Jacob Haddon | https://www.flickr.com/photos/23618618@N06/16596500065 |
| wuzu-sona | Sheila Scarborough | https://www.flickr.com/photos/sheilascarborough/14929407703 |
| bistar-jhaadna | Sean MacEntee | https://www.flickr.com/photos/smemon/4512257590 |
| sone-ki-dua | Dominik Schwind | https://www.flickr.com/photos/dominik/4732484324 |
| teen-qul | woodleywonderworks | https://www.flickr.com/photos/wwworks/8048892019 |
| ayatul-kursi | osman sözer | https://www.flickr.com/photos/68454818@N04/14764288709 |
| jaagne-dua | Shawn Allen | https://www.flickr.com/photos/shazbot/1863172481 |
| qailoola | CasalMALY | https://www.flickr.com/photos/casalmaly/3455876322 |
| isha-baad-sona | William Ross | https://www.flickr.com/photos/thedarkthing/5364624030 |
| bura-khwab | Richard Riley | https://www.flickr.com/photos/rileyroxx/224683495 |
| daayein-pehen | Richard Moross | https://www.flickr.com/photos/richardmoross/4874705279 |
| safed-kapde | chia ying Yang | https://www.flickr.com/photos/enixii/8088752080 |
| naya-kapda | Tony Hisgett | https://www.flickr.com/photos/hisgett/3539454254 |
| baayan-joota | Luis Alberto Martinez Riancho | https://www.flickr.com/photos/arenagroove/1268750519 |
| topi-amama | karen2754 | https://www.flickr.com/photos/48677280@N00/2199919976 |
| kurta | flikr | https://www.flickr.com/photos/flikr/16146934081 |
| angoothi | Joshua Ganderson | https://www.flickr.com/photos/jganderson/3216125269 |
| musafaha | reynermedia | https://www.flickr.com/photos/89228431@N06/11220931254 |
| bachon-salam | Brisbane City Council | https://www.flickr.com/photos/brisbanecitycouncil/10789527843 |
| muskurana | Nakae | https://www.flickr.com/photos/nakae/205789929 |
| ijazat | Blondinrikard Fröberg | https://www.flickr.com/photos/blondinrikard/19232605511 |
| ghar-salam | liz west | https://www.flickr.com/photos/calliope/1816191564 |
| ghar-nikalna | gemteck1 | https://www.flickr.com/photos/jacbt/759101285 |
| chheenk | plfonne | https://www.flickr.com/photos/plfonne/5184116896 |
| jamahi | nrllhdgrmnc | https://www.flickr.com/photos/98990374@N07/16797420349 |
| majlis-jagah | French Finds | https://www.flickr.com/photos/frenchfinds/6240432704 |
| majlis-dua | Krysta Fecke | https://www.flickr.com/photos/43410334@N04/8942268057 |
| safar-dua | PermaCultured | https://www.flickr.com/photos/digika/6272189664 |
| safar-teen | babeltravel | https://www.flickr.com/photos/babeltravel/2719421267 |
| safar-ameer | Calsidyrose | https://www.flickr.com/photos/calsidyrose/4925267732 |
| safar-wapsi | Roser Goula | https://www.flickr.com/photos/rosergoula/6363620325 |
| chadhna-utarna | Paul Sableman | https://www.flickr.com/photos/pasa/15634115131 |
| nikah | State Farm | https://www.flickr.com/photos/statefarm/8429981827 |
| walima | Pan Pacific | https://www.flickr.com/photos/panpacificvancouver/5756333356 |
| aqiqah | Malcolm Manners | https://www.flickr.com/photos/mmmavocado/5459410785 |
| achha-naam | Graham and Sheila | https://www.flickr.com/photos/grahamandsheila/1778780270 |
| machhli | Britta Frahm | https://www.flickr.com/photos/20918261@N00/4241736171 |
| tiddi | Katja Schulz | https://www.flickr.com/photos/treegrow/15781283968 |
| bakra | Vlad Busuioc | https://www.flickr.com/photos/13255522@N04/13419980394 |
| bhed | Hitchster | https://www.flickr.com/photos/hitchster/3715217169 |
| gaay | Steve Shattuck | https://www.flickr.com/photos/steve_shattuck/3886049231 |
| oont | Tazz M | https://www.flickr.com/photos/tazz/25562214 |
| murgh | J Wynia | https://www.flickr.com/photos/jwynia/148153720 |
| hiran | Steve Slater | https://www.flickr.com/photos/wildlife_encounters/15329282582 |
| khargosh | Daniel Hall | https://www.flickr.com/photos/pictographic/5723575420 |
| bater | Linda Tanner | https://www.flickr.com/photos/goingslo/6428059649 |
| kabootar | Tyler Karaszewski | https://www.flickr.com/photos/tylerkaraszewski/6518166243 |
| battakh | James | https://www.flickr.com/photos/ellesmerefnc/4240176106 |
| shikari-kutta | Kinjeng Submiter | https://www.flickr.com/photos/kinjengsubmiter/4215833439 |
| kitabi-zabiha | Rexipe Rexipe | https://www.flickr.com/photos/rexipe/826991105 |
| anda | Breville USA | https://www.flickr.com/photos/breville/8735325947 |
| doodh | Stacy Spensley | https://www.flickr.com/photos/notahipster/3479133286 |
| paneer | Brian Boucheron | https://www.flickr.com/photos/bert_m_b/7820006274 |
| makkhan | Mike Haller | https://www.flickr.com/photos/mhaller1979/6533869645 |
| shahad | Tradlands | https://www.flickr.com/photos/tradlands/13043223675 |
| sirka | SuSanA Secretariat | https://www.flickr.com/photos/gtzecosan/5751518032 |
| zaitoon | Rene Schwietzke | https://www.flickr.com/photos/rene-germany/1860407050 |
| zaitoon-tel | Emily C | https://www.flickr.com/photos/603to212/3188022905 |
| anjeer | Hungry Dudes | https://www.flickr.com/photos/twohungrydudes/6199077116 |
| khajoor | Keith Roper | https://www.flickr.com/photos/keithroper/5037383694 |
| angoor | Cristóbal Alvarado Minic | https://www.flickr.com/photos/ctam/2881227036 |
| anaar | Antti T. Nissinen | https://www.flickr.com/photos/veisto/8281285620 |
| kela | Justus Blümer | https://www.flickr.com/photos/justusbluemer/6044979567 |
| ber | epen2c | https://www.flickr.com/photos/epen2c/3487103749 |
| kakdi | Jim Lightfoot | https://www.flickr.com/photos/112095551@N02/11587124414 |
| tarbooz | Steven Depolo | https://www.flickr.com/photos/stevendepolo/4673589988 |
| lauki | belgianchocolate | https://www.flickr.com/photos/frank-wouters/2847970500 |
| pyaz-lehsun | jh_tan84 | https://www.flickr.com/photos/21045446@N00/14687568609 |
| masoor | nick mote | https://www.flickr.com/photos/mote/144634037 |
| gehun | lamoix | https://www.flickr.com/photos/lamoix/9582720997 |
| jau | Anders Palovaara | https://www.flickr.com/photos/borevagen/3099831663 |
| chawal | Steven Depolo | https://www.flickr.com/photos/stevendepolo/5019483962 |
| sabziyan | Yuko Hara | https://www.flickr.com/photos/yuko_ppp/4907019452 |
| phal | [Crewe] | https://www.flickr.com/photos/ryanec/484603274 |
| adrak | Andy Roberts | https://www.flickr.com/photos/aroberts/2286834428 |
| kalonji | digital cat | https://www.flickr.com/photos/14646075@N03/7462726176 |
| ajwa | Kathy McGraw | https://www.flickr.com/photos/4blogs/6282206735 |
| talbina | Vegan Feast Catering | https://www.flickr.com/photos/veganfeast/4647033631 |
| sareed | jeffreyw | https://www.flickr.com/photos/jeffreyww/15439896429 |
| barish-paani | shes_so_high | https://www.flickr.com/photos/69353231@N02/11136799404 |
| samundar-paani | Jeff Turner | https://www.flickr.com/photos/respres/15571000351 |
| zamzam | peapod labs | https://www.flickr.com/photos/peapodlabs/7109980931 |
| kishmish-sharbat | Christian Schnettelker | https://www.flickr.com/photos/manoftaste-de/14294419649 |
| chai | angela n. | https://www.flickr.com/photos/aon/2619647039 |
| majboori | daren | https://www.flickr.com/photos/epac_island/491498699 |
| bhool-kar-khana | David Wright | https://www.flickr.com/photos/dhwright/312319379 |
| roze-ki-raat | Through the lense's eye... | https://www.flickr.com/photos/storyofourlives/15832596695 |
| safar-roza | Smeet Chowdhury | https://www.flickr.com/photos/50628848@N07/6350339607 |
| tijarat | David Berkowitz | https://www.flickr.com/photos/davidberkowitz/10505147985 |
| haath-kamai | istolethetv | https://www.flickr.com/photos/istolethetv/3195715680 |
| kheti | Don O'Brien | https://www.flickr.com/photos/dok1/13966257030 |
| bakri-paalna | Rev Stan | https://www.flickr.com/photos/revstan/8813088891 |
| badhai | denise carbonell | https://www.flickr.com/photos/denisecarbonell/2421307077 |
| darzi | Public.Resource.Org | https://www.flickr.com/photos/publicresourceorg/493975024 |
| lohar | Derek Key | https://www.flickr.com/photos/derekskey/5249580870 |
| mazdoori | marc falardeau | https://www.flickr.com/photos/49889874@N05/4969063262 |
| shirkat | Dennis Hamilton | https://www.flickr.com/photos/orcmid/4190912796 |
| udhaar | mpclemens | https://www.flickr.com/photos/mpclemens/4865880411 |
| salam-sauda | Daniel X. O'Neil | https://www.flickr.com/photos/juggernautco/9211167641 |
| rehn | olaszmelo | https://www.flickr.com/photos/bluetigger/411093099 |
| qarz-lena | whity | https://www.flickr.com/photos/whitefield_d/5584216543 |
| tohfa | Kate Ter Haar | https://www.flickr.com/photos/katerha/6476170803 |
| batai | David Wiley | https://www.flickr.com/photos/davidwiley/1162972516 |
| taleem-ujrat | Tony Austin | https://www.flickr.com/photos/tonyaustin/1251809592 |
| hijama | Barry Rogge | https://www.flickr.com/photos/roggeworld/2318413886 |
| ilaaj | Jamie | https://www.flickr.com/photos/jamiesrabbits/5747870989 |
| dum | Free Pictures  4K | https://www.flickr.com/photos/firaskaheel/16584742985 |
| tayammum | Marc Smith | https://www.flickr.com/photos/marc_smith/5300495451 |
| mozon-masah | SPERA.de Designerschuhe, Taschen und Accessoires | https://www.flickr.com/photos/spera-designerschuhe/16168458139 |
| qasr | Jasper Debaere | https://www.flickr.com/photos/125343086@N02/14876479977 |
| baith-kar-namaz | GA-Kayaker | https://www.flickr.com/photos/ga-kayaker/9056650177 |
| baarish-ghar | Angela Marie Henriette | https://www.flickr.com/photos/mara_earthlight/3998626499 |
| billi-jhoota | brett jordan | https://www.flickr.com/photos/x1brett/11650412245 |
| masjid-sona | upyernoz | https://www.flickr.com/photos/upyernoz/48687258 |
| aurat-masjid | Dr. Norbert Heidenbluth | https://www.flickr.com/photos/29388991@N08/14281040608 |
| hajj-tijarat | Tracy Hunter | https://www.flickr.com/photos/tracyhunter/5355408127 |
| juma-baad-kaam | the_whiteness | https://www.flickr.com/photos/the_whiteness/5149859866 |
| ghairmuslim-tijarat | Rusty Clark - On the Air M-F 8am-noon | https://www.flickr.com/photos/rusty_clark/8672325095 |
| ghairmuslim-ehsan | J. Triepke | https://www.flickr.com/photos/piro007/17109913491 |
| ghairmuslim-maa | Wicker Paradise | https://www.flickr.com/photos/wicker-furniture/7242473310 |
| ghud-daud | firelizard5 | https://www.flickr.com/photos/firelizard5/13679791224 |
| teer-andazi | Hotel Gastronomico Casa Rosalia | https://www.flickr.com/photos/hotelcasarosalia/8661758461 |
| daud | Olga Berrios | https://www.flickr.com/photos/ofernandezberrios/212362477 |
| kushti | Keith McDuffee | https://www.flickr.com/photos/gudlyf/9517454576 |
| mazaaq | Barbara L. Hanson | https://www.flickr.com/photos/baha1210/146170968 |
| shayari | Alberto Racatumba | https://www.flickr.com/photos/racatumba/56806657 |
| eid-khel | Selena N. B. H. | https://www.flickr.com/photos/moonlightbulb/15185406624 |
| gudiya | Daniel Paixão Fontes | https://www.flickr.com/photos/danielpaixao/3798945523 |
| parinda-paalna | Martin Pettitt | https://www.flickr.com/photos/mdpettitt/2566847489 |
| rakhwali-kutta | SheltieBoy | https://www.flickr.com/photos/montanapets/7302365598 |
| sawari | Brian Snelson | https://www.flickr.com/photos/exfordy/5221427821 |
| oon-libas | Tony Hisgett | https://www.flickr.com/photos/hisgett/5492116255 |
| chamda | Robert  Sheie | https://www.flickr.com/photos/85546319@N04/8525441785 |
| zeenat | Parker Knight | https://www.flickr.com/photos/rocketboom/6901683961 |
| aurat-sona | Iqbal Osman | https://www.flickr.com/photos/82066314@N06/14741949744 |
| mehndi | Khairil Yusof | https://www.flickr.com/photos/57634952@N00/2747980995 |
| khizab | Hari Singh | https://www.flickr.com/photos/hari_singh/3136272257 |
| rangeen-libas | Geneva Vanderzeil apairandasparediy.com | https://www.flickr.com/photos/66755335@N05/7974483372 |
| char-nikah | LaserGuided | https://www.flickr.com/photos/pilax/54895006 |
| kitabiya-nikah | Ali West | https://www.flickr.com/photos/71539256@N00/271435948 |
| bewa-nikah | James | https://www.flickr.com/photos/26942787@N03/2528142524 |
| cousin-nikah | Kyknoord | https://www.flickr.com/photos/kyknoord/25123122 |
| rujoo | belkin59 | https://www.flickr.com/photos/belkin59/5537254565 |
| khula | liz west | https://www.flickr.com/photos/calliope/4011585847 |
| daf-nikah | rbbaird | https://www.flickr.com/photos/rbbaird/5415583617 |
| azl-parwarish | Nicolas Buffler | https://www.flickr.com/photos/nicolasbuffler/7148903037 |
| ghar-kaam | Bernt Rostad | https://www.flickr.com/photos/brostad/7554542124 |
| bachon-pyaar | peapod labs | https://www.flickr.com/photos/peapodlabs/7109982667 |
| faal | Adam Selwood | https://www.flickr.com/photos/adselwood/2638497894 |
| qabr-ziyarat | Tim Green | https://www.flickr.com/photos/atoach/2593019563 |
| moti | HarshLight | https://www.flickr.com/photos/harshlight/196884152 |
| qurbani-gosht | pocketcultures | https://www.flickr.com/photos/pocketcultures/4256350030 |
| rishtedar-khana | Didriks | https://www.flickr.com/photos/dinnerseries/16749477048 |
| akele-khana | Melissa | https://www.flickr.com/photos/buzzymelibee/8674496248 |
| neelgaay | Charles Barilleaux | https://www.flickr.com/photos/bontempscharly/7714872278 |
| shirk | bradleypjohnson | https://www.flickr.com/photos/bradleypjohnson/3806111964 |
| but-parasti | Steven Taschuk | https://www.flickr.com/photos/stebulus/231058538 |
| ghair-sajda | Ramón Cutanda López | https://www.flickr.com/photos/ramoncutanda/3874597004 |
| riya | oliwaa | https://www.flickr.com/photos/oliwaa/8660862993 |
| najoomi | far closer | https://www.flickr.com/photos/farcloser/4319602259 |
| badshaguni | Ralph Daily | https://www.flickr.com/photos/ralphandjenny/5118410589 |
| ghair-qasam | David Goehring | https://www.flickr.com/photos/carbonnyc/11855926316 |
| jhooti-qasam | Richie Diesterheft | https://www.flickr.com/photos/puroticorico/5080265174 |
| na-ummeedi | Edgar Pierce | https://www.flickr.com/photos/edgarpierce/4234069947 |
| deen-mazaaq | www.audio-luci-store.it | https://www.flickr.com/photos/audiolucistore/11046609315 |
| jhooti-hadees | r berndt | https://www.flickr.com/photos/35018956@N04/12019581273 |
| namaz-chhodna | Carpetbeggers - Discount Persian Rugs | https://www.flickr.com/photos/carpetbeggers/15191591381 |
| juma-chhodna | Milan Boers | https://www.flickr.com/photos/milanboers/3507454046 |
| zakat-rokna | Adam Dachis | https://www.flickr.com/photos/dachis/14569056769 |
| roza-chhodna | Chris Makarsky | https://www.flickr.com/photos/cmak/2536603071 |
| takabbur | Jos | https://www.flickr.com/photos/20299709@N00/624150998 |
| hasad | Steven-L-Johnson | https://www.flickr.com/photos/stevenljohnson/8299106317 |
| bad-gumani | Mark Hillary | https://www.flickr.com/photos/markhillary/337684270 |
| fuzool-kharchi | perke | https://www.flickr.com/photos/perke/57081783 |
| murdar | Arnold Gatilao | https://www.flickr.com/photos/arndog/2424896528 |
| ghairullah-zabiha | Didriks | https://www.flickr.com/photos/dinnerseries/17969969275 |
| gala-ghonta | deargdoom57 | https://www.flickr.com/photos/deargdoom57/8345747103 |
| chot-se-mara | Smabs Sputzer | https://www.flickr.com/photos/10413717@N08/6908970206 |
| gir-kar-mara | Arantza Ansotegui | https://www.flickr.com/photos/121552653@N02/14537778639 |
| darinda-khaya | Angell Williams | https://www.flickr.com/photos/53357045@N02/4973645036 |
| but-zabiha | Institute for the Study of the Ancient World | https://www.flickr.com/photos/isawnyu/5596568516 |
| naam-chhoda | bluecatproject | https://www.flickr.com/photos/bluecatproject/2501841324 |
| darinde | Rob Bixby | https://www.flickr.com/photos/scubabix/16380908206 |
| panje-wale | Patrick Doheny | https://www.flickr.com/photos/14132971@N05/1449127522 |
| gadha | dfbphotos | https://www.flickr.com/photos/dfb_photos/6354570513 |
| nasha | Drew from Zhrodague | https://www.flickr.com/photos/drewzhrodague/1240316 |
| sharab-bechna | liz west | https://www.flickr.com/photos/calliope/105236649 |
| sone-ke-bartan | Port Adelaide Enfield Local History Photos | https://www.flickr.com/photos/paelocalhistory/13396023685 |
| haram-kamai | Karl Baron | https://www.flickr.com/photos/kalleboo/2456717970 |
| chori | bixentro | https://www.flickr.com/photos/bixentro/346558163 |
| daaka | Micah Sittig | https://www.flickr.com/photos/msittig/401589217 |
| rishwat | Quazie | https://www.flickr.com/photos/quazie/578252290 |
| naap-tol | Images Money | https://www.flickr.com/photos/59937401@N07/5857910508 |
| milawat | Shannon Holman | https://www.flickr.com/photos/shannonholman/104190179 |
| yateem-maal | Михал Орела | https://www.flickr.com/photos/mihalorel/4044172388 |
| khiyanat | Nick Taylor | https://www.flickr.com/photos/indigoprime/2418561795 |
| zameen-hadapna | andy1120willis | https://www.flickr.com/photos/andy1120willis/19360582776 |
| mazdoori-rokna | el cajon yacht club | https://www.flickr.com/photos/el_cajon_yacht_club/9532892854 |
| qarz-taalna | Images Money | https://www.flickr.com/photos/59937401@N07/5857281616 |
| zakheera | Galeria de Daniel Ivoskus | https://www.flickr.com/photos/divoskus/5904388335 |
| qasam-bechna | Rudy Herman | https://www.flickr.com/photos/roodee/3355446859 |
| sood-likhna | Alberto G. | https://www.flickr.com/photos/albertogp123/5843033199 |
| virasat | Jo Naylor | https://www.flickr.com/photos/pandora_6666/3649848044 |
| lottery | Jim G | https://www.flickr.com/photos/jimg944/4167556951 |
| bheek | frankieleon | https://www.flickr.com/photos/armydre2008/3866118066 |
| gharar | Pamla J. Eisenberg | https://www.flickr.com/photos/27398485@N08/3545725264 |
| najash | KeithBurtis | https://www.flickr.com/photos/keithburtis/2712540324 |
| sarkari-maal | Carlo Alfredo Clerici | https://www.flickr.com/photos/psicologiaclinica/5607239638 |
| jo-paas-nahi | Random Retail | https://www.flickr.com/photos/walmart3/15224927468 |
| jhoot | Turinboy | https://www.flickr.com/photos/turinboy/6321902545 |
| jhooti-gawahi | Step | https://www.flickr.com/photos/stepnout/186117378 |
| chughli | João Paulo Corrêa de Carvalho | https://www.flickr.com/photos/jpcorreacarvalho/3453111275 |
| tohmat | Jon Rawlinson | https://www.flickr.com/photos/london/161982972 |
| gaali | Renee Wilson | https://www.flickr.com/photos/renee-wilson/5826124275 |
| mazaaq-udana | takomabibelot | https://www.flickr.com/photos/takomabibelot/3599603248 |
| bure-laqab | Martin Dürr | https://www.flickr.com/photos/133314796@N05/18083611365 |
| jasoosi | Michael | https://www.flickr.com/photos/mecookie/5668831705 |
| wada-todna | Richard Leonard | https://www.flickr.com/photos/richardleonard/101336937 |
| ehsaan-jatana | ecooper99 | https://www.flickr.com/photos/22201094@N08/7717329130 |
| lanat | Giuseppe | https://www.flickr.com/photos/desmoheart/1999559141 |
| afwaah | Jordi Bernabeu Farrús | https://www.flickr.com/photos/jordibernabeu/14095984502 |
| jhoot-hasana | Erin Costa | https://www.flickr.com/photos/erin_costa/4813594373 |
| do-rukha | HarshLight | https://www.flickr.com/photos/harshlight/3176572482 |
| nasab-taana | Yortw | https://www.flickr.com/photos/yortw/5699297104 |
| nauha | Jenny Williams | https://www.flickr.com/photos/24697663@N04/4247960671 |
| ilm-chhupana | Karen Neoh | https://www.flickr.com/photos/kneoh/14931423362 |
| fahash-baat | Erich Ferdinand | https://www.flickr.com/photos/erix/2703910556 |
| maa-baap | Wicker Paradise | https://www.flickr.com/photos/wicker-furniture/9518420666 |
| rishta-todna | Windell Oskay | https://www.flickr.com/photos/oskay/2067680107 |
| padosi | Will Hart | https://www.flickr.com/photos/cthulhuwho1/3806152982 |
| baat-band | nugroho adhi | https://www.flickr.com/photos/alonrider/8126924519 |
| biwi-zulm | bluesbby | https://www.flickr.com/photos/17367470@N05/20769970120 |
| haiz-talaq | The 5th Ape | https://www.flickr.com/photos/jamiecampbell/1334528818 |
| halala | Ah Tay | https://www.flickr.com/photos/54419377@N04/5643721780 |
| mehar | Iqbal Osman | https://www.flickr.com/photos/82066314@N06/14063182450 |
| phoot-daalna | lmnop88a | https://www.flickr.com/photos/d_lee/186961769 |
| nasab-badalna | Rémi Vincent | https://www.flickr.com/photos/remiforall/4086682057 |
| mahram-nikah | KELANTAN JOTTINGS | https://www.flickr.com/photos/budakkelantan/3973625490 |
| do-behnein | José Moutinho | https://www.flickr.com/photos/jamoutinho/9109615850 |
| iddat-nikah | gnomonic | https://www.flickr.com/photos/28120556@N08/14922558141 |
| shadi-shuda | Ken and Nyetta | https://www.flickr.com/photos/kjfnjy/8752708823 |
| bad-nigahi | Gaye Launder | https://www.flickr.com/photos/28912254@N04/16312239274 |
| tanhai | Antonio Tajuelo | https://www.flickr.com/photos/antoniotajuelo/14801439095 |
| be-pardagi | Daniel X. O'Neil | https://www.flickr.com/photos/juggernautco/5189940824 |
| fahashi | gothopotam | https://www.flickr.com/photos/zagrobot/2687905423 |
| satar | Jo Guldi | https://www.flickr.com/photos/landschaft/305976146 |
| haiz-qurbat | Tony Alter | https://www.flickr.com/photos/78428166@N00/9259254054 |
| mard-aurat-libas | THOR | https://www.flickr.com/photos/geishaboy500/3043236086 |
| resham | Durgarao Vuddanti | https://www.flickr.com/photos/121184682@N04/13359167455 |
| sona-mard | zeevveez | https://www.flickr.com/photos/zeevveez/11009861844 |
| tattoo | Justin Cravalho | https://www.flickr.com/photos/byhumanhand/5127197559 |
| naqli-baal | Kevin Gessner | https://www.flickr.com/photos/kevingessner/3417398703 |
| abroo | Tatsuo Yamashita | https://www.flickr.com/photos/yto/4215569946 |
| daant-ghisna | M.Peinado | https://www.flickr.com/photos/mpeinadopa/4430085176 |
| takhne-neeche | Robert  Sheie | https://www.flickr.com/photos/85546319@N04/18681983586 |
| ghar-jhankna | CTO Zurich | https://www.flickr.com/photos/cyprustourismch/9189249575 |
| qatl | twintiger007 | https://www.flickr.com/photos/51792270@N03/16118260442 |
| khudkushi | Jim Pennucci | https://www.flickr.com/photos/pennuja/5659740616 |
| zulm | denise carbonell | https://www.flickr.com/photos/denisecarbonell/1161898544 |
| aulad-qatl | Angela Schmeidel Randall | https://www.flickr.com/photos/arandall/3960079668 |
| beti-zulm | thepeachpeddler | https://www.flickr.com/photos/thepeachpeddler/6356576891 |
| jaanwar-zulm | Steve Browne & John Verkleir | https://www.flickr.com/photos/proxyindian/15366404058 |
| jaanwar-nishana | Alberto .... | https://www.flickr.com/photos/albertoalerigi/8251439266 |
| jaanwar-ladana | Barry Peters | https://www.flickr.com/photos/barrypeters/13630680305 |
| hathiyar | Thomas Quine | https://www.flickr.com/photos/quinet/16009026252 |
| darana | Rohit Chhiber | https://www.flickr.com/photos/rohitchhiber/5280166680 |
| aag-jalana | Morgennebel | https://www.flickr.com/photos/morgennebel/4500506623 |
| moaahid | uak_rock | https://www.flickr.com/photos/66643486@N00/3244217320 |
| peshab-chheente | Jim Linwood | https://www.flickr.com/photos/brighton/14305512385 |
| raaste-gandagi | emilydickinsonridesabmx | https://www.flickr.com/photos/emilyrides/5325475455 |
| fasaad | John S. Quarterman | https://www.flickr.com/photos/98706376@N00/6800421075 |
| ihraam-shikar | Charles D P Miller | https://www.flickr.com/photos/cdpm/3644452100 |
| be-wuzu-namaz | Steve Arnold | https://www.flickr.com/photos/stevoarnold/2716679511 |
| eid-roza | boulanger.IE | https://www.flickr.com/photos/fkmr/9596276 |
