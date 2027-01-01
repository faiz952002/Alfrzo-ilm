# Photos of the articles and category pages (`/articles/<slug>`, `/c/<group>/<topic>`)

`public/img/articles/`: `<slug>.webp` (1024 x 576) is the cover of an article and `<slug>-s.webp` the same photo for its card;
`<slug>-1.webp`, `<slug>-2.webp` stand between its paragraphs; `cat-<topic>.webp` and `group-<group>.webp` are the photos at the
top of the category pages.

## Rules for these photos

* Real photos of photographers from Google's Open Images list, no drawings, no computer-made pictures. Each one was looked at.
* No photo is used twice (tests/library.test.mjs checks the addresses and the files).
* No prophet, companion or other revered person is shown.
* The photographer is named under the photo, at the end of each article and under the header of each category page.

All photos are listed in Open Images as [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). They were cropped and made smaller.

The list is `data/articles/photos.json`; `node data/articles/pack.mjs` packs it with the articles.

| Photo | Photographer | Where it is from |
| --- | --- | --- |
| quran | Jean & Nathalie | https://www.flickr.com/photos/jries/1383462490 |
| quran-1 | John Perry | https://www.flickr.com/photos/8641997@N05/6170090781 |
| quran-2 | reibai | https://www.flickr.com/photos/reibai/6223458930 |
| cat-quran | Severin St. Martin | https://www.flickr.com/photos/severinstmartin/2245126120 |
| hadith | Austin Kirk | https://www.flickr.com/photos/aukirk/15799999113 |
| hadith-1 | Ben Sutherland | https://www.flickr.com/photos/bensutherland/6872374549 |
| hadith-2 | summonedbyfells | https://www.flickr.com/photos/summonedbyfells/14059228470 |
| cat-hadith | Andrij Bulba | https://www.flickr.com/photos/andrijbulba/977469653 |
| namaz | Andrey | https://www.flickr.com/photos/akras/16866916131 |
| namaz-1 | Joanna Bourne | https://www.flickr.com/photos/66992990@N00/6715374783 |
| namaz-2 | reibai | https://www.flickr.com/photos/reibai/2681437997 |
| cat-namaz | Jan Smith | https://www.flickr.com/photos/26085795@N02/4701552065 |
| wuzu | Omer Simkha | https://www.flickr.com/photos/homer_s/1580781974 |
| wuzu-1 | Bilal Kamoon | https://www.flickr.com/photos/bilal-kamoon/6835065706 |
| wuzu-2 | jac o p o | https://www.flickr.com/photos/native/1256887766 |
| dua | MIXTRIBE | https://www.flickr.com/photos/mixtribe/5001330121 |
| dua-1 | MzffR AKAR | https://www.flickr.com/photos/53engineer/3940017147 |
| dua-2 | chee.hong | https://www.flickr.com/photos/chleong/2995043404 |
| cat-dua | Paul Lucas | https://www.flickr.com/photos/8269539@N04/9396496558 |
| islamic-history | Rui Ornelas | https://www.flickr.com/photos/fotos_dos_ornelas/15333680915 |
| islamic-history-1 | Anna & Michal | https://www.flickr.com/photos/michalo/6930664858/ |
| islamic-history-2 | NH53 | https://www.flickr.com/photos/nh53/15429187299 |
| cat-islamic-history | Allie_Caulfield | https://www.flickr.com/photos/28577026@N02/3167957416 |
| fiqh | Jonathan Stonehouse | https://www.flickr.com/photos/gizmo_bunny/15518709397 |
| fiqh-1 | MollySVH | https://www.flickr.com/photos/18472724@N00/10465598265 |
| fiqh-2 | cplbasilisk | https://www.flickr.com/photos/cplbasilisk/1127179800 |
| cat-fiqh | Patricia Hammell Kashtock | https://www.flickr.com/photos/patkashtock/5396216652 |
| nikah-talaq | Marcel Leal | https://www.flickr.com/photos/36814576@N06/8243850753 |
| nikah-talaq-1 | Romel Sanchez | https://www.flickr.com/photos/idreamoutloud/340468940 |
| nikah-talaq-2 | boomshackalack | https://www.flickr.com/photos/boomshackalack/5613489435 |
| aqeedah | atomic80 | https://www.flickr.com/photos/atomic80/19450146026 |
| aqeedah-1 | Larry Smith | https://www.flickr.com/photos/lsmith2010/5818300573 |
| aqeedah-2 | truebacarlos | https://www.flickr.com/photos/truebacarlos/22304694236 |
| cat-aqeedah | Nolan Williamson | https://www.flickr.com/photos/giantsqurl/5471841183 |
| seerah | Giulio Bernardi | https://www.flickr.com/photos/thebbp/92413203 |
| seerah-1 | Adhi Rachdian | https://www.flickr.com/photos/rachdian/14623307158 |
| seerah-2 | Jason Rufus | https://www.flickr.com/photos/jasonrufus/6393466053 |
| cat-seerah | Adhi Rachdian | https://www.flickr.com/photos/rachdian/14807890695 |
| islamic-calendar | fidber | https://www.flickr.com/photos/metay/6904170054 |
| islamic-calendar-1 | Carol Pyles | https://www.flickr.com/photos/cpyles/3289890223 |
| islamic-calendar-2 | Syed Zeshan Ahmed | https://www.flickr.com/photos/17585856@N00/486079234 |
| cat-islamic-calendar | Harold Litwiler | https://www.flickr.com/photos/a_little_brighter/14485253388 |
| zakat | William Warby | https://www.flickr.com/photos/wwarby/11734232374 |
| zakat-1 | Nilce  Bravo | https://www.flickr.com/photos/56135521@N02/5448180858 |
| zakat-2 | Curt Smith | https://www.flickr.com/photos/curtsm/3500322687 |
| cat-zakat | Guilhem Vellut | https://www.flickr.com/photos/o_0/15698665817 |
| quran-hadith | Alachua County | https://www.flickr.com/photos/alachuacounty/9686488131 |
| quran-hadith-1 | StopSpamming | https://www.flickr.com/photos/90714989@N08/15166216606 |
| quran-hadith-2 | Kirsty McWhirter | https://www.flickr.com/photos/krustysplodge/16991929325 |
| cat-quran-hadith | Horia Varlan | https://www.flickr.com/photos/horiavarlan/4268897748 |
| halal-haram | Ian D. Keating | https://www.flickr.com/photos/ian-arlett/18860051012 |
| halal-haram-1 | el cajon yacht club | https://www.flickr.com/photos/el_cajon_yacht_club/14660221519/ |
| halal-haram-2 | Ami  Mor | https://www.flickr.com/photos/70857601@N00/14931351504 |
| cat-halal-haram | Jimmie | https://www.flickr.com/photos/jimmiehomeschoolmom/3528313596 |
| roza | Andrew Malone | https://www.flickr.com/photos/andrewmalone/356373806 |
| roza-1 | Shoshanah | https://www.flickr.com/photos/shoshanah/4141463712 |
| roza-2 | Gerónimo Lagos Agüero | https://www.flickr.com/photos/geronimolagos/11951885704 |
| cat-roza | kevincure | https://www.flickr.com/photos/kevincure/3021245611 |
| hajj | Turki Al-Fassam | https://www.flickr.com/photos/al-fassam/219772921 |
| hajj-1 | Salma Rashad | https://www.flickr.com/photos/salma-rashad/4225196180 |
| hajj-2 | Ali from Riyadh : ) | https://www.flickr.com/photos/rainsong/8383182224 |
| cat-hajj | FLORA1 | https://www.flickr.com/photos/flora1/23559618 |
| akhlaq | Tiago | https://www.flickr.com/photos/t_fern/8751560799 |
| akhlaq-1 | Jen DeVere Warner | https://www.flickr.com/photos/11777792@N06/1188145207/in/photolist-2NZybc-jpaeEi-6umFkA-8hR6S2-8gDbSe-vMNAPd-9FWETd-dGtjBc-6CyBmn-dksZpB-5LcoKF-4WWWNe-8ZpA3C-7Q92yX-pDZkXa-oe1jxu-9Y1WWV-4snH1h-apirBs-fdwTf5-6GCZDK-dQuJV2-8wZkBd-eHgwbi-brKjW1-8Fna4B-8WeQQt-unknoY-92MpHc-83dpDp-dLJb28-i8PG6A-qMcFj3-dyu2Ds-7MHTTX-nhq91r-7MKZXE-7MKZbq-2FjJdY-bM3hnR-4GhX3A-7scQX4-4dEtL2-5cd6PU-4Lftqu-btsDEs-6YNiR8-7Z3JLU-pBnts2-6CDEgd |
| akhlaq-2 | BODHICITTA | https://www.flickr.com/photos/qfzz/14689883478 |
| cat-akhlaq | Clint Budd | https://www.flickr.com/photos/58827557@N06/12066376284 |
| general-health | Rick McCharles | https://www.flickr.com/photos/rickmccharles/361268469 |
| general-health-1 | Yuya Tamai | https://www.flickr.com/photos/tamaiyuya/8563333167 |
| general-health-2 | shira gal | https://www.flickr.com/photos/miss_pupik/663318223 |
| cat-general-health | Zeetz Jones | https://www.flickr.com/photos/zeetzjones/306200038 |
| mental-health | Virginia State Parks | https://www.flickr.com/photos/vastateparksstaff/5934923283 |
| mental-health-1 | madelyn mulvaney | https://www.flickr.com/photos/persisting_stars/6167779568 |
| mental-health-2 | Tommie Hansen | https://www.flickr.com/photos/tommiehansen/14367502317 |
| cat-mental-health | Glenn Scofield Williams | https://www.flickr.com/photos/glennwilliamspdx/3978234294 |
| diet | Ritesh Man Tamrakar | https://www.flickr.com/photos/_rmt_/4062678527 |
| diet-1 | Tatsuo Yamashita | https://www.flickr.com/photos/yto/5965252737/ |
| diet-2 | Lollie-Pop | https://www.flickr.com/photos/lollie-pop/63845111 |
| cat-diet | Francesco Crippa | https://www.flickr.com/photos/fcrippa/2973533657 |
| fitness | oatsy40 | https://www.flickr.com/photos/oatsy40/6889546190 |
| fitness-1 | Jennifer C. | https://www.flickr.com/photos/29638108@N06/4440374954 |
| fitness-2 | ToNG!? | https://www.flickr.com/photos/hkedwardtong/5822386706 |
| cat-fitness | Charles D P Miller | https://www.flickr.com/photos/cdpm/6368383163 |
| sleep | Andrew Hyde | https://www.flickr.com/photos/bouldair/5434039475 |
| sleep-1 | Rob and Stephanie Levy | https://www.flickr.com/photos/robandstephanielevy/3339467182 |
| sleep-2 | Didriks | https://www.flickr.com/photos/dinnerseries/17975096640 |
| cat-sleep | Butz.2013 | https://www.flickr.com/photos/61508583@N02/7944150660 |
| stress | Steve Slater | https://www.flickr.com/photos/wildlife_encounters/9615911752 |
| stress-1 | Alessandro Caproni | https://www.flickr.com/photos/weyes/14683881798 |
| stress-2 | Steve Glover | https://www.flickr.com/photos/sg2012/7426353042 |
| cat-stress | KELANTAN JOTTINGS | https://www.flickr.com/photos/budakkelantan/4362189414 |
| womens-health | David Blaikie | https://www.flickr.com/photos/nikonvscanon/412416958 |
| womens-health-1 | Cecilia | https://www.flickr.com/photos/7666989@N04/3185786060 |
| womens-health-2 | Abdulla Al Muhairi | https://www.flickr.com/photos/serdal/14576110170 |
| cat-womens-health | Rizka Budiati Szkutnik | https://www.flickr.com/photos/rizkapb/2421345327 |
| mens-health | Damian Gadal | https://www.flickr.com/photos/23024164@N06/5337565771 |
| mens-health-1 | Jan-Erik Finnberg | https://www.flickr.com/photos/wheany/2241602737 |
| mens-health-2 | John Uhrig | https://www.flickr.com/photos/aerugino/11640528165 |
| cat-mens-health | Dale | https://www.flickr.com/photos/dalesbest/9555180380 |
| healthy-lifestyle | Lindsey Turner | https://www.flickr.com/photos/theogeo/1472341763/ |
| healthy-lifestyle-1 | Carol Motherwell | https://www.flickr.com/photos/carol_forsyth/8533476985 |
| healthy-lifestyle-2 | Audrey | https://www.flickr.com/photos/audreyjm529/174172148 |
| cat-healthy-lifestyle | Dick Thomas Johnson | https://www.flickr.com/photos/31029865@N06/15173076716 |
| ask-health | osseous | https://www.flickr.com/photos/osseous/12297326344 |
| ask-health-1 | Farm Studio Field | https://www.flickr.com/photos/farmstudiofield/3173632778 |
| ask-health-2 | Anthony Easton | https://www.flickr.com/photos/pinkmoose/2114484809 |
| cat-ask-health | Antonio Rubio | https://www.flickr.com/photos/61223211@N00/2811718952 |
| personal-finance | John Liu | https://www.flickr.com/photos/8047705@N02/5427063703 |
| personal-finance-1 | Marita | https://www.flickr.com/photos/marikoiv/6672663709 |
| personal-finance-2 | Abhijit Tembhekar | https://www.flickr.com/photos/abhijittembhekar/3559150772 |
| cat-personal-finance | valdemar vieira | https://www.flickr.com/photos/by-valdemar/15250079722 |
| investing | Andreas Poike | https://www.flickr.com/photos/andreas_poike/9761565422 |
| investing-1 | Metro Centric | https://www.flickr.com/photos/16782093@N03/4362704857 |
| investing-2 | fdecomite | https://www.flickr.com/photos/fdecomite/6035847386 |
| cat-investing | Timothy Vollmer | https://www.flickr.com/photos/sixteenmilesofstring/204698794 |
| saving | Sven | https://www.flickr.com/photos/flickrsven/716271543 |
| saving-1 | Maja Dumat | https://www.flickr.com/photos/blumenbiene/6132108775 |
| saving-2 | Abi Porter | https://www.flickr.com/photos/vanillaandlaceblog/7571002288 |
| cat-saving | Waltie | https://www.flickr.com/photos/waltie/2037193431 |
| budgeting | photosteve101 | https://www.flickr.com/photos/42931449@N07/5418395236 |
| budgeting-1 | Bill Rice | https://www.flickr.com/photos/billrice/14680184791 |
| budgeting-2 | babbagecabbage | https://www.flickr.com/photos/babbagecabbage/4909696171 |
| cat-budgeting | Karen | https://www.flickr.com/photos/56832361@N00/178077453 |
| taxes | Images Money | https://www.flickr.com/photos/59937401@N07/5856598869 |
| taxes-1 | James Morris | https://www.flickr.com/photos/x_jamesmorris/2592570286 |
| taxes-2 | Jiri Brozovsky | https://www.flickr.com/photos/7958754@N03/15713362350 |
| cat-taxes | EGIZU Getxo Euskaldun Elkartea | https://www.flickr.com/photos/egizu/2586147459 |
| banking | Angus Fraser | https://www.flickr.com/photos/angusf/4450137156 |
| banking-1 | Robert Cutts | https://www.flickr.com/photos/panr/5540089678 |
| banking-2 | flikr | https://www.flickr.com/photos/flikr/3080420568 |
| cat-banking | Taber Andrew Bain | https://www.flickr.com/photos/andrewbain/3018605753 |
| loans | Joakim Jardenberg | https://www.flickr.com/photos/jocke66/347449837 |
| loans-1 | Joe Buckingham | https://www.flickr.com/photos/oufoufsworld/4307457572 |
| loans-2 | Luigi Mengato | https://www.flickr.com/photos/luigimengato/5108068898 |
| cat-loans | kevin slavin | https://www.flickr.com/photos/slavin_fpo/32815224 |
| insurance | Vadim Timoshkin | https://www.flickr.com/photos/alant79/12195008234 |
| insurance-1 | Nagarjun Kandukuru | https://www.flickr.com/photos/nagarjun/16245784668 |
| insurance-2 | sowrirajan s | https://www.flickr.com/photos/sowri/2420689206 |
| cat-insurance | Kate Ter Haar | https://www.flickr.com/photos/katerha/8009951598 |
| business-finance | Jeffrey Beall | https://www.flickr.com/photos/denverjeffrey/12458257163 |
| business-finance-1 | Images Money | https://www.flickr.com/photos/59937401@N07/5856725357 |
| business-finance-2 | Ernie | https://www.flickr.com/photos/kouchi/1131325753 |
| cat-business-finance | Paul Arps | https://www.flickr.com/photos/slapers/6088712077 |
| financial-planning | Taber Andrew Bain | https://www.flickr.com/photos/andrewbain/1807075264 |
| financial-planning-1 | Humayunn Niaz Ahmed Peerzaada | https://www.flickr.com/photos/humayunnapeerzaada/4437627677 |
| financial-planning-2 | John Lambert Pearson | https://www.flickr.com/photos/orphanjones/620399426 |
| cat-financial-planning | Joe C | https://www.flickr.com/photos/nodomain1/2764934528 |
| career-guidance | Elliott Brown | https://www.flickr.com/photos/ell-r-brown/6804246004 |
| career-guidance-1 | Amber Rae | https://www.flickr.com/photos/amber-rae/4128615366 |
| career-guidance-2 | Eamon Curry | https://www.flickr.com/photos/eamoncurry/5679593443 |
| cat-career-guidance | Nick | https://www.flickr.com/photos/34517490@N00/4106995193 |
| job-search | Isaac Wedin | https://www.flickr.com/photos/izik/4411884507 |
| job-search-1 | Light Stalking | https://www.flickr.com/photos/lightstalking/6943442634 |
| job-search-2 | Ash Kyd | https://www.flickr.com/photos/ashkyd/8428087583 |
| cat-job-search | COD Newsroom | https://www.flickr.com/photos/codnewsroom/16250192929 |
| resume | Michael Gorzka | https://www.flickr.com/photos/mac-minimalist/4964255700 |
| resume-1 | Marco Spaapen | https://www.flickr.com/photos/marcusspaapen/5451137474 |
| resume-2 | Fotos GOVBA | https://www.flickr.com/photos/agecombahia/3589020329 |
| cat-resume | Michael Coté | https://www.flickr.com/photos/cote/2093483399/ |
| interview | University of Exeter | https://www.flickr.com/photos/26126239@N02/15455043461 |
| interview-1 | Tech Hub | https://www.flickr.com/photos/techhub/5047934960 |
| interview-2 | rahims | https://www.flickr.com/photos/rahims/796973298 |
| cat-interview | Dan Ancona | https://www.flickr.com/photos/afightingfaith/2697548984 |
| skills | Locus Research | https://www.flickr.com/photos/locusresearch/19017042326 |
| skills-1 | Jason Scott | https://www.flickr.com/photos/textfiles/5725098377 |
| skills-2 | Judy Pokras | https://www.flickr.com/photos/rawgirl/9253897747 |
| cat-skills | shira gal | https://www.flickr.com/photos/miss_pupik/996712323 |
| online-courses | Antonio Tajuelo | https://www.flickr.com/photos/antoniotajuelo/6156008193 |
| online-courses-1 | Jim Whimpey | https://www.flickr.com/photos/jimwhimpey/2367694813 |
| online-courses-2 | jinkazamah | https://www.flickr.com/photos/jinkazamah/4077177891 |
| cat-online-courses | Kris Hirst | https://www.flickr.com/photos/kris_hirst/154381530 |
| higher-education | chispita_666 | https://www.flickr.com/photos/gusilu/519440890 |
| higher-education-1 | Yusuke Kawasaki | https://www.flickr.com/photos/u-suke/2765202800/ |
| higher-education-2 | Christopher Sessums | https://www.flickr.com/photos/csessums/4426303100 |
| cat-higher-education | Stuart Seeger | https://www.flickr.com/photos/stuseeger/5578065359 |
| exam-prep | Patricia H. | https://www.flickr.com/photos/rocknroll_guitar/3995000114 |
| exam-prep-1 | Orin Zebest | https://www.flickr.com/photos/orinrobertjohn/1574578248 |
| exam-prep-2 | Morten Oddvik | https://www.flickr.com/photos/mortsan/4570359817 |
| cat-exam-prep | David Fowler | https://www.flickr.com/photos/cramnic/160963843 |
| study-tips | Mike | https://www.flickr.com/photos/39965300@N07/14206925991 |
| study-tips-1 | Charles Barilleaux | https://www.flickr.com/photos/bontempscharly/4174389528 |
| study-tips-2 | patrick janicek | https://www.flickr.com/photos/marsupilami92/6166088743 |
| cat-study-tips | whitenk | https://www.flickr.com/photos/kathrynw/3233707835 |
| education-planning | Governo do Estado de São Paulo | https://www.flickr.com/photos/governosp/12225251454 |
| education-planning-1 | LearningLark | https://www.flickr.com/photos/44282411@N04/6738379247 |
| education-planning-2 | Iria Flavia Spanish Courses | https://www.flickr.com/photos/iriaflavia/454190359 |
| cat-education-planning | Moving Mountains Trust | https://www.flickr.com/photos/movingmountainstrust/5163868963 |
| family | Leigh Blackall | https://www.flickr.com/photos/leighblackall/24778356 |
| family-1 | Southern Foodways Alliance | https://www.flickr.com/photos/southernfoodwaysalliance/5124067380 |
| family-2 | thskyt | https://www.flickr.com/photos/thskyt/4212283067 |
| cat-family | Dennis Wong | https://www.flickr.com/photos/denniswong/3525928200 |
| parenting | Eelke | https://www.flickr.com/photos/eelkedekker/4904108494 |
| parenting-1 | sarah taher | https://www.flickr.com/photos/127128809@N03/16156357831 |
| parenting-2 | Staccabees | https://www.flickr.com/photos/44689913@N04/4116671214 |
| cat-parenting | Yandle | https://www.flickr.com/photos/yandle/2671067304 |
| nikah | Tela Chhe | https://www.flickr.com/photos/telachhe/4642200628 |
| nikah-1 | Aniket Thakur | https://www.flickr.com/photos/photosbyaniket/6833683427 |
| nikah-2 | beno wibowo | https://www.flickr.com/photos/beno_wibowo/8868419060 |
| cat-nikah | Jorge Mejía peralta | https://www.flickr.com/photos/mejiaperalta/4681053152 |
| relationships | _TC Photography_ | https://www.flickr.com/photos/_motormouse_/14269749191 |
| relationships-1 | taylorandayumi | https://www.flickr.com/photos/taylorandayumi/4659013455 |
| relationships-2 | Graham Hills | https://www.flickr.com/photos/grahamhills/4741620682 |
| cat-relationships | George Bannister | https://www.flickr.com/photos/drgbb/4993311338 |
| life-goals | Thomas Leuthard | https://www.flickr.com/photos/thomasleuthard/15533345558 |
| life-goals-1 | Jeff Kramer | https://www.flickr.com/photos/jeffk/751264860 |
| life-goals-2 | H.C. Williams | https://www.flickr.com/photos/oceanstater/4177146125/ |
| cat-life-goals | Miguel Vieira | https://www.flickr.com/photos/miguelvieira/6764028689 |
| children | Think Draw | https://www.flickr.com/photos/thinkdraw/2928070 |
| children-1 | NoirKitsuné | https://www.flickr.com/photos/lilivanili/2764360636 |
| children-2 | Linda N. | https://www.flickr.com/photos/22748341@N00/122771941 |
| cat-children | Nancy Sims | https://www.flickr.com/photos/pugno_muliebriter/5042417794 |
| elder-care | Paul Simpson | https://www.flickr.com/photos/paulsimpson1976/4609427897 |
| elder-care-1 | Esteban Leon | https://www.flickr.com/photos/leobass/2264171448 |
| elder-care-2 | Big Lunch Extras | https://www.flickr.com/photos/biglunchextras/14236295154 |
| cat-elder-care | heartbeaz | https://www.flickr.com/photos/martl/3260179503 |
| home-family | Phalinn Ooi | https://www.flickr.com/photos/phalinn/4736186004 |
| home-family-1 | Maja Dumat | https://www.flickr.com/photos/blumenbiene/15813805145 |
| home-family-2 | gamene | https://www.flickr.com/photos/gamene/13895321981/ |
| cat-home-family | Oza Meilleur | https://www.flickr.com/photos/ozameilleur/3990349941 |
| social-life | marksquared | https://www.flickr.com/photos/68709553@N00/1235194994 |
| social-life-1 | Erik Cleves Kristensen | https://www.flickr.com/photos/erikkristensen/197015392 |
| social-life-2 | { pranav } | https://www.flickr.com/photos/neychurluvr/6617471009 |
| cat-social-life | Tanmayee Deshprabhu | https://www.flickr.com/photos/tanmayeedeshprabhu/16600164611 |
| happiness | ADT 04 | https://www.flickr.com/photos/alpesdehauteprovence-tourisme/8099723306 |
| happiness-1 | jimmy brown | https://www.flickr.com/photos/jimmybrown/9154424640/ |
| happiness-2 | Kathleen Tyler Conklin | https://www.flickr.com/photos/ktylerconk/857698097 |
| cat-happiness | Guilherme Morais | https://www.flickr.com/photos/onlyice/7584065436 |
| self-growth | Media Mike Hazard | https://www.flickr.com/photos/88709139@N08/17632016800 |
| self-growth-1 | Mark Dixon | https://www.flickr.com/photos/9602574@N02/9559419312 |
| self-growth-2 | Zach Flanders | https://www.flickr.com/photos/zachflanders/865987291 |
| cat-self-growth | snowmentality | https://www.flickr.com/photos/snowmentality/2539065125/ |
| motivation | George Bannister | https://www.flickr.com/photos/drgbb/7971832904 |
| motivation-1 | Steven Verbruggen | https://www.flickr.com/photos/minorissues/3769610224 |
| motivation-2 | Raquel Baranow | https://www.flickr.com/photos/666_is_money/6398501317 |
| cat-motivation | Wendy Seltzer | https://www.flickr.com/photos/wseltzer/976313388 |
| productivity | srgpicker | https://www.flickr.com/photos/srgblog/496506395 |
| productivity-1 | Guy Drori | https://www.flickr.com/photos/mrgamebox/3739647697 |
| productivity-2 | Scott Akerman | https://www.flickr.com/photos/sterlic/3154841718 |
| cat-productivity | Mary-Frances Main | https://www.flickr.com/photos/rexandsharkey/4387574276 |
| time-management | elif ayse | https://www.flickr.com/photos/elifayse/75715671 |
| time-management-1 | oatsy40 | https://www.flickr.com/photos/oatsy40/6385645161/ |
| time-management-2 | pixel.blend | https://www.flickr.com/photos/dnuttall/4241368932 |
| cat-time-management | Yusuke D. | https://www.flickr.com/photos/yd/2748308945 |
| confidence | Federation European Cyclists' | https://www.flickr.com/photos/eucyclistsfed/7896627110 |
| confidence-1 | David  Sorich | https://www.flickr.com/photos/dsorich/7816963162 |
| confidence-2 | Incase | https://www.flickr.com/photos/goincase/5036393063 |
| cat-confidence | 246-You | https://www.flickr.com/photos/fotois/4759065498 |
| goal-setting | sean hobson | https://www.flickr.com/photos/seanhobson/4517383187 |
| goal-setting-1 | hmomoy | https://www.flickr.com/photos/53807034@N05/5892528181 |
| goal-setting-2 | virtualtitus | https://www.flickr.com/photos/78364610@N04/7038287233 |
| cat-goal-setting | Sammis Reachers | https://www.flickr.com/photos/10390684@N07/20947624972 |
| habits | VasenkaPhotography | https://www.flickr.com/photos/vasenka/7977981174 |
| habits-1 | Mark Michaelis | https://www.flickr.com/photos/mmichaelis/7129587383 |
| habits-2 | Jonathan Pincas | https://www.flickr.com/photos/saynototheoffice/6171577083 |
| cat-habits | Franco Dal Molin | https://www.flickr.com/photos/orsorama/8878043988/ |
| discipline | Martin Pettitt | https://www.flickr.com/photos/mdpettitt/2076062616 |
| discipline-1 | Robert Couse-Baker | https://www.flickr.com/photos/29233640@N07/4315573950 |
| discipline-2 | Don DeBold | https://www.flickr.com/photos/ddebold/6562431493 |
| cat-discipline | London looks | https://www.flickr.com/photos/londonlooks/7825980558 |
| mindset | Alex Liivet | https://www.flickr.com/photos/alexmartin81/14769042834 |
| mindset-1 | Dave Nakayama | https://www.flickr.com/photos/dnak/4503437419 |
| mindset-2 | Pablo Romeo | https://www.flickr.com/photos/8724931@N07/3635594471 |
| cat-mindset | James Bowe | https://www.flickr.com/photos/jamesrbowe/6226619795 |
| success | Lindsey Nicholson | https://www.flickr.com/photos/linznicholson/10653436196/ |
| success-1 | Miguel Vieira | https://www.flickr.com/photos/miguelvieira/5999045959 |
| success-2 | Bratislavská župa | https://www.flickr.com/photos/fotopavolfreso/16682585792 |
| cat-success | jayhem | https://www.flickr.com/photos/jayhem/3422890469 |
| general-knowledge | University of Illinois Library | https://www.flickr.com/photos/illinoislibrary/14654383392 |
| general-knowledge-1 | Ben Sutherland | https://www.flickr.com/photos/bensutherland/5515573881 |
| general-knowledge-2 | Andrea Ciambra | https://www.flickr.com/photos/tchacky/9148291825 |
| cat-general-knowledge | 狐☯忠 ❂ Fidelis | https://www.flickr.com/photos/vulpesfidelis/5885344214 |
| science | Siyavula Education | https://www.flickr.com/photos/121935927@N06/13691723024 |
| science-1 | Tracy Hunter | https://www.flickr.com/photos/tracyhunter/11794981324 |
| science-2 | anthony kelly | https://www.flickr.com/photos/62337512@N00/3669682422 |
| cat-science | Barcelona | https://www.flickr.com/photos/rakfb/4077712626 |
| technology | 1und1 Internet SE | https://www.flickr.com/photos/1und1/11432081204 |
| technology-1 | Peter Shanks | https://www.flickr.com/photos/botheredbybees/2389301872 |
| technology-2 | Domas Mituzas | https://www.flickr.com/photos/midom/423471686 |
| cat-technology | NOAA Photo Library | https://www.flickr.com/photos/noaaphotolib/9669271621 |
| history | Chalky Lives | https://www.flickr.com/photos/traitlinburke/2780059784 |
| history-1 | Stefan Krasowski | https://www.flickr.com/photos/rapidtravelchai/9429657610 |
| history-2 | Doug Lawrence | https://www.flickr.com/photos/dougrglawrence/9425537905 |
| cat-history | Su--May | https://www.flickr.com/photos/su-may/7676417256 |
| geography | Guilhem Vellut | https://www.flickr.com/photos/o_0/15156083210 |
| geography-1 | Elliott Brown | https://www.flickr.com/photos/ell-r-brown/8131503690 |
| geography-2 | McKay Savage | https://www.flickr.com/photos/mckaysavage/8365055262 |
| cat-geography | Allie_Caulfield | https://www.flickr.com/photos/wm_archiv/2738780358 |
| languages | Albert Lugosi | https://www.flickr.com/photos/albertlugosi/19243794928 |
| languages-1 | P K | https://www.flickr.com/photos/uair01/3998147057 |
| languages-2 | Jose Camões Silva | https://www.flickr.com/photos/josecamoessilva/5512396037 |
| cat-languages | chrstphre ㋛ campbell | https://www.flickr.com/photos/chrstphre/3074143432 |
| literature | Alberto Racatumba | https://www.flickr.com/photos/racatumba/56806656 |
| literature-1 | forzaq8 | https://www.flickr.com/photos/forzaq8/365797285 |
| literature-2 | Alan Levine | https://www.flickr.com/photos/cogdog/8303041588 |
| cat-literature | perke | https://www.flickr.com/photos/perke/249721699 |
| arts-culture | Tracy Hunter | https://www.flickr.com/photos/tracyhunter/16490349033 |
| arts-culture-1 | liz west | https://www.flickr.com/photos/calliope/1408153748 |
| arts-culture-2 | Francisco Anzola | https://www.flickr.com/photos/fran001/18716762465 |
| cat-arts-culture | Jean-Pierre Dalbéra | https://www.flickr.com/photos/dalbera/5597492434/ |
| current-affairs | Shannon Hauser | https://www.flickr.com/photos/shauser/9559519298 |
| current-affairs-1 | Peter & Joyce Grace | https://www.flickr.com/photos/gracefamily/7015280793 |
| current-affairs-2 | UNED Universidad Nacional de Educación a Distancia | https://www.flickr.com/photos/uned/9350580844 |
| cat-current-affairs | Gordon Tarpley | https://www.flickr.com/photos/gordontarpley/15695049367/ |
| research | sylvar | https://www.flickr.com/photos/sylvar/262787798 |
| research-1 | David Lisbona | https://www.flickr.com/photos/dlisbona/384472201 |
| research-2 | David Fulmer | https://www.flickr.com/photos/annarbor/4350618884 |
| cat-research | University of Michigan Library | https://www.flickr.com/photos/mlibrary/6875262980 |
| cooking | Shehal Joseph | https://www.flickr.com/photos/shehal/2154191154 |
| cooking-1 | Farhan Chawla | https://www.flickr.com/photos/farhan/4176538388/ |
| cooking-2 | Madhav Pai | https://www.flickr.com/photos/madpai/321092130 |
| cat-cooking | Krista | https://www.flickr.com/photos/scaredykat/3107350593 |
| home-tips | Brad Coy | https://www.flickr.com/photos/bradfordcoy/2261867188 |
| home-tips-1 | Jay | https://www.flickr.com/photos/jryde/8529341932 |
| home-tips-2 | Sue | https://www.flickr.com/photos/sue_elias/17319465566 |
| cat-home-tips | Mike DelGaudio | https://www.flickr.com/photos/mydailycommute/299572491 |
| travel | John Pannell | https://www.flickr.com/photos/johnpannell/6991780 |
| travel-1 | Emma | https://www.flickr.com/photos/tomandemma/3957263843 |
| travel-2 | Smeet Chowdhury | https://www.flickr.com/photos/50628848@N07/7018401273 |
| cat-travel | Robbie Shade | https://www.flickr.com/photos/rjshade/12182518596 |
| fashion | Kamal Venkit | https://www.flickr.com/photos/70877472@N08/7642284350 |
| fashion-1 | Anthony Easton | https://www.flickr.com/photos/pinkmoose/16991228908 |
| fashion-2 | RubyGoes | https://www.flickr.com/photos/rubygoes/5306318326 |
| cat-fashion | Steve Snodgrass | https://www.flickr.com/photos/stevensnodgrass/5368539431 |
| beauty | Yuko Hara | https://www.flickr.com/photos/yuko_ppp/7702749278 |
| beauty-1 | Jocelyn Saurini | https://www.flickr.com/photos/jnissa/624566176 |
| beauty-2 | George Parrilla | https://www.flickr.com/photos/georgeparrilla/3347284423 |
| cat-beauty | wendati | https://www.flickr.com/photos/wendati/480189026 |
| food-nutrition | cookbookman17 | https://www.flickr.com/photos/cookbookman/5683907585 |
| food-nutrition-1 | Salvatore D'Alia | https://www.flickr.com/photos/saldalia/8252384965 |
| food-nutrition-2 | Denise Krebs | https://www.flickr.com/photos/mrsdkrebs/14624425279 |
| cat-food-nutrition | Mateus Dal Bianco | https://www.flickr.com/photos/mateusdalbianco/8083585582 |
| daily-routine | Wonderlane | https://www.flickr.com/photos/wonderlane/8742603023 |
| daily-routine-1 | Martha W McQuade | https://www.flickr.com/photos/uniform-studio/6636688463 |
| daily-routine-2 | Quim Pagans | https://www.flickr.com/photos/tempus7/115756591 |
| cat-daily-routine | Eric | https://www.flickr.com/photos/deadling/3059812694 |
| household-finance | Polycart | https://www.flickr.com/photos/polycart/5783063464 |
| household-finance-1 | lamdogjunkie | https://www.flickr.com/photos/lamdogjunkie/9296951538 |
| household-finance-2 | RobertG NL | https://www.flickr.com/photos/blueace/2151828848 |
| cat-household-finance | Timo Kuusela | https://www.flickr.com/photos/rdvortex/622508776 |
| minimalism | Nina Hale | https://www.flickr.com/photos/94693506@N00/1470281237 |
| minimalism-1 | ♪_Lisa_♪ | https://www.flickr.com/photos/angells60640/4841905602 |
| minimalism-2 | Midtown Crossing at Turner Park | https://www.flickr.com/photos/midtowncrossing/3007707947 |
| cat-minimalism | Sean Hayford Oleary | https://www.flickr.com/photos/sdho/60746284 |
| smart-living | Martin Jakobsen | https://www.flickr.com/photos/et_id_der_ikke_findes/8132589758 |
| smart-living-1 | Julie Gibbons | https://www.flickr.com/photos/organikal/4887400019 |
| smart-living-2 | Fernando Tomás | https://www.flickr.com/photos/bambino/11350061 |
| cat-smart-living | Michael Hicks | https://www.flickr.com/photos/mulad/2902904747 |
| group-islamic-spirituality | Guilhem Vellut | https://www.flickr.com/photos/o_0/15856606508 |
| group-health-wellness | daveynin | https://www.flickr.com/photos/daveynin/5047009787 |
| group-wealth-finance | Philip Brewer | https://www.flickr.com/photos/bradipo/1435739708 |
| group-career-education | liz west | https://www.flickr.com/photos/calliope/6883458285/ |
| group-family-life | Mary-Frances Main | https://www.flickr.com/photos/rexandsharkey/4725386422 |
| group-personal-development | NASA ICE | https://www.flickr.com/photos/nasa_ice/10880371365 |
| group-knowledge-learning | Sharada Prasad CS | https://www.flickr.com/photos/sharadaprasad/8601595280 |
| group-lifestyle-daily-life | Justin Vidamo | https://www.flickr.com/photos/21160499@N04/8204913897 |

## The sections on the Learn page (`public/img/sections`)

Made from a picture of the owner. Two sections were not in it: `knowledge-learning` uses parts of `general-knowledge` (the globe) and
`group-knowledge-learning`, `lifestyle-daily-life` uses parts of `habits` and `group-lifestyle-daily-life`, cut out and combined
(CC BY 2.0). The four photographers are named below the sections on the page.
