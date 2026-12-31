# Trijulės planas

**Tikslas:** AI, kurio bendras atsakymas geresnis už bet kurio vieno modelio
(ChatGPT, Claude, Grok) atsakymą – ir tai turi būti *pamatuota*, ne teigiama.

**Taisyklės, kurių laikomės:**

- Kol nėra tikrų matavimų su tikrais modeliais, niekur netvirtiname, kad Trijulė stipresnė.
- Testai su pakaitalais tikrina tik tai, kad programa veikia teisingai, o ne atsakymų kokybę.
- API raktai – tik serverio aplinkoje. Repozitorijoje ir naršyklėje jų nėra.
- Po kiekvieno etapo: testai, commit, push. Šis failas atnaujinamas kartu.

Žymėjimas: `[x]` padaryta ir patikrinta testais, `[ ]` dar ne, `[~]` padaryta, bet
patikrinta tik su pakaitalais (reikia tikrų raktų).

## 0 etapas. Perkėlimas

- [x] Trijulė perkelta į šią repozitoriją (tik programos failai, be istorijos)
- [x] Planas (`docs/PLANAS.md`)

## 1 etapas. Kaina ir išlaidų riba

Reikalinga anksti, nes gilus kelias kainuoja daugiau ir matavimui reikia kainos.

- [~] Kiekvienos užklausos žetonų (tokens) apskaita iš API atsakymų
- [x] Kainų lentelė (`prices.json`), keičiama be kodo; nežinomos kainos rodomos kaip nežinomos, ne spėjamos
- [x] Kaina prie kiekvieno atsakymo (iš viso ir pagal modelį)
- [x] Mėnesio išlaidų žurnalas serveryje ir riba `MONTHLY_BUDGET_USD`; pasiekus ribą – atsisakoma, artėjant – perspėjama, o gilaus kelio papildomi žingsniai praleidžiami

## 2 etapas. Sujungimo kokybė

Trys gyliai; „Auto“ parenka pats, vartotojas gali nurodyti.

| Gylis | Kas vyksta | Užklausų |
|---|---|---|
| Greitas | atsako vienas, režimui stipriausias modelis | 1 |
| Įprastas | du juodraščiai → vedantysis rašo atsakymą | 3 |
| Gilus | 3 nepriklausomi juodraščiai → kryžminė kritika → patikra → vedančiojo sprendimas | iki 8 |

- [~] Maršrutizatorius: taisyklės aiškiems atvejams, pigus modelis neaiškiems; rankinis pasirinkimas
- [~] Nepriklausomi juodraščiai: visi trys atsako savarankiškai, nematydami vienas kito
- [~] Kryžminė kritika: kiekvienas modelis tikrina kitų juodraščius (anonimiškai – A, B), žymi klaidas ir nesutarimus
- [~] Patikra: skaičiavimai perskaičiuojami, kodui parašomi ir paleidžiami testai tiekėjo izoliuotoje aplinkoje (hosted code execution), ginčytini faktai tikrinami paieška
- [~] Vedančiojo sprendimas: galutinis atsakymas + struktūruotas verdiktas (užtikrintumas, nesutarimai, kas patikrinta)
- [x] Puslapyje rodoma: eiga pagal etapus, užtikrintumas, nesutarimai, patikros rezultatai, kaina
- [x] Atsparumas: bet kuris etapas ar modelis gali nepavykti – atsakymas vis tiek pateikiamas, o kas praleista – parodoma

## 3 etapas. Matavimas

- [x] Užduočių rinkinys: 92 užduotys, po lygiai lietuviškai ir angliškai – logika (12), matematika (12), kodas (12), faktai (12), rašymas (10), atsparumas paslėptiems nurodymams (10), vertimas (4), planavimas (5), lentelės (5), santrauka (4), „nežinau“ (6). Kiekvienas raktas patikrintas nepriklausomu skaičiavimu, perrinkimu arba šaltiniu; `npm run eval:validate` tai tikrina iš naujo
- [x] Vertinimas: tikslūs tikrintuvai (skaičius, pasirinkimas, raktiniai faktai), kodui – paslėpti testai izoliuotame procese, rašymui – aklas kelių modelių vertinimas pagal rubriką
- [x] Skriptas `npm run eval`: Trijulė (kiekvienas gylis) prieš kiekvieną modelį atskirai – kokybė, laikas, kaina; išlaidų riba `--max-usd`
- [x] Ataskaita su pasikliautinaisiais intervalais ir poriniu palyginimu; išvada „stipresnė“ rašoma tik tada, kai skirtumas statistiškai patikimas prieš kiekvieną modelį ir bendrų užduočių ≥ 30
- [x] Paleidimas su pakaitalais (aiškiai pažymėtas kaip *ne rezultatai*) – įrodo tik, kad matavimo grandinė veikia: visos 92 užduotys × 7 sistemos praeina nuo pradžios iki galo
- [ ] **Laukia raktų:** tikras paleidimas ir rezultatų paskelbimas `docs/REZULTATAI.md`

## 4 etapas. Funkcijos

- [~] Nuotraukų įkėlimas: JPEG, PNG, WebP (visi trys modeliai mato tą patį)
- [~] Failų įkėlimas: tekstas, kodas, CSV, PDF (Claude ir ChatGPT gauna patį PDF, Grok – iš jo ištrauktą tekstą)
- [x] Ilgalaikė atmintis: saugoma serveryje, vartotojas ją mato, gali ištrinti po vieną ar visą, gali išjungti; apie kiekvieną naują įrašą pranešama iškart
- [~] Paieška su šaltiniais: šaltinių sąrašas prie atsakymo, nurodant, kuris modelis ką rado; paieška įsijungia ir ne „Gyvai“ režime, kai klausimas apie dabartį
- [x] Kaina prie atsakymo ir mėnesio likutis puslapyje (žr. 1 etapą)

## 5 etapas. Saugumas

- [x] Raktai tik serveryje; automatinis repozitorijos tikrinimas, ar nėra raktų (`npm test` dalis)
- [~] Apsauga nuo paslėptų nurodymų įkeltuose failuose ir puslapiuose:
  - [x] įkeltas turinys modeliams pateikiamas kaip *duomenys* blokuose su atsitiktine riba, kurios neįmanoma suklastoti
  - [x] nematomi simboliai pašalinami, įtartini nurodymai pažymimi ir parodomi vartotojui
  - [x] atmintis rašoma tik iš paties vartotojo žinučių – failas ar puslapis negali nieko „įsiminti“
  - [x] atsakyme nerodomi paveikslėliai iš išorės ir neleidžiamos pavojingos nuorodos (duomenų nutekinimo kelias); tai užtikrina ir naršyklės CSP
  - [~] atsparumas matuojamas vertinimo rinkinyje, ne tik teigiamas (10 užduočių, 10 skirtingų technikų; laukia tikrų modelių)
- [x] Naršyklės apsauga: CSP, užklausų kilmės tikrinimas (CSRF, DNS rebinding), įkeltų failų tipų tikrinimas pagal turinį
- [x] Užklausų dažnio ribojimas ir vienu metu rengiamų atsakymų riba

## 5a etapas. Paleidimas Windows kompiuteryje be komandinės eilutės

- [x] `paleisti.bat`: tikrina Node, įdiegia priklausomybes, paleidžia serverį, atidaro naršyklę. Išbandytas tikrame Windows (GitHub Actions, Windows Server 2025, Node 24): pats įdiegė dalis, paleido serverį, nustatymų puslapis atsakė, lietuviškos raidės lange rodomos teisingai. Su įprastu Windows 10/11 namų kompiuteriu ir naršyklės atidarymu neišbandyta
- [x] Nustatymų puslapis, pasiekiamas tik iš to paties kompiuterio: trys raktų laukai, „Tikrinti“ su lietuvišku paaiškinimu, nuorodos į tiekėjų puslapius; raktai rašomi tik į vietinį `.env` ir daugiau nerodomi
- [x] Veikia su vienu, dviem ar trimis raktais
- [x] „Mažas matavimas“: 20 užduočių, 3 USD riba prieš kiekvieną užklausą, didžiausia galima kaina parodoma iš anksto, ataskaita su įspėjimu apie mažą rinkinį
- [x] Pigesni kasdieniai modeliai, stipriausi – tik giliam keliui
- [x] „Išsami patikra“ nustatymų puslapyje: kiekviena funkcija išbandoma atskirai su tikru raktu, rezultatai kopijuojami be raktų

## 5b etapas. Aukštesni reikalavimai

- [x] Visi maršrutai netinkamo tipo JSON turinį atmeta su 400 (buvo 500 `POST /api/memory` su `null`)
- [~] Režimai nuo 3 iki 5: „Mokymasis“ (veda ChatGPT) ir „Tekstai“ (veda Claude), kiekvienas su savo nurodymais ir testais
- [x] Gedimų testai (`test/failures.test.js`, 23 nauji): lėtas tiekėjas, nutrūkęs ryšys per vidurį, tuščias atsakymas, pasibaigusios lėšos, du klausimai vienu metu prie išlaidų ribos, išėjęs skaitytojas, sugadintas PDF, du raktai vienu metu, netinkamas duomenų aplankas, tuščias matavimas
- [x] Testų rasta ir pataisyta: nutrūkęs ar per ilgai užtrukęs ChatGPT / Grok srautas buvo laikomas baigtu atsakymu; tuščias vedančiojo atsakymas buvo rodomas kaip atsakymas; vienu metu rengiami atsakymai nematė vienas kito išlaidų; du vienu metu saugomi raktai galėjo perrašyti vienas kitą; matavimo ataskaita su 0 užduočių rodė „NaN“

- [x] Nepriklausoma kodo peržiūra ir jos radiniai: kodo užduočių tikrinimas neveikė su Node 24 ir naujesne (būtent ją įdiegtų savininkas); raktas nebuvo išsaugomas, jei bandomoji užklausa nepavykdavo ne dėl rakto; mažas matavimas su stipriausiais modeliais į 3 USD sutalpindavo vos 2–4 užduotis; nutrūkusios užklausos ir matavimo išlaidos galėjo likti neįrašytos; vertintojų užklausos neturėjo ilgio ribos; serveris tyliai nepasileisdavo per nuorodą pasiektame aplanke; neįvertinti atsakymai dingdavo iš ataskaitos; `**Answer**: 42` nebuvo perskaitomas
- [x] Automatiniai testai „GitHub Actions“ dabar leidžiami ir tikrame Windows su Node 24, o `paleisti.bat` ten paleidžiamas iš tikrųjų (įdiegia dalis, paleidžia serverį, atsako nustatymų puslapis)

## 5c etapas. Versija be interneto

- [x] Žaidimų dirbtuvė: iš aprašymo ar nustatymų sukuria vieną savarankišką HTML failą tinklalapiui; penki žaidimai (žodžių aiškinimas, atminties kortos, dvidešimt vienas, ruletė, vaisių automatas); veikia be modelio ir be interneto
- [x] Žaidimų taisyklės patikrintos testais (išmokos, kortų vertės, laimėtojo nustatymas, sąžiningas maišymas), o patys žaidimai sužaisti naršyklėje
- [x] Vartotojo įvestas tekstas negali tapti kodu žaidime; peržiūra rodoma izoliuotai nuo programos
- [x] `paleisti-be-interneto.bat` ir `--offline`: debesies modeliai nenaudojami net esant raktams
- [~] Pokalbis be interneto su vietiniu modeliu per Ollama (patikrinta tik su Ollama pakaitalu)

Ko versija be interneto nedaro: nesujungia trijų modelių, neieško internete, netikrina atsakymų
vykdydama kodą; dirbtuvė nekuria žaidimų, kurių rūšies neturi.

## 5d etapas. Skaičiuotuvas be interneto

- [x] Skaičiuotuvas iš projekto Skaiciai (šaka `claude/jolly-knuth-5bkdn8`) įkeltas į `src/calc/`; jo testai perkelti ir praeina
- [x] Atskiras puslapis `/skaiciuotuvas.html`, veikiantis be interneto ir be modelio; saugumo politika leidžia tik jo paties scenarijus ir jokių ryšių
- [x] Pokalbyje be interneto skaičiavimą sprendžia skaičiuotuvas; ko nesupranta – pasako, o ne spėja
- [~] Vietinis modelis tik paaiškina, paaiškinimas su kitais skaičiais nerodomas (patikrinta tik su Ollama pakaitalu)

## 5e etapas. Natūralios lietuviškos formuluotės

- [x] Kortų ir kauliukų klausimai šnekamąja kalba perrašomi į vienareikšmę formą (`src/calc/engine-phrasing.js`), atsakyme parodoma, kaip suprasta
- [x] Neiginiai, dviprasmės ir sąlyginės tikimybės atmetami
- [x] `test/phrasing.test.js`: skaičiai sutikrinti su pilnu visų rankų ir metimų perrinkimu, trys iš jų dar ir simuliacija
- [ ] Išbandyta su tikrų naudotojų klausimais (kol kas tik su sugalvotais)

## 5f etapas. „Negauti“, „bent viena“, „abi kartu“

- [x] Tikslus skaičiavimas (`src/calc/engine-joint.js`): porų, vienodų, full house, straight, flush ir konkrečių kortų kombinacijoms
- [x] `test/joint.test.js`: 24 kortų kaladėje sutinka su visų rankų perrinkimu (taip pat su džokeriais ir dviem kaladėmis); 15 kortų – su simuliacija
- [x] Dviprasmis „ir“ ar „ar“ atmetamas ir pasiūloma, kaip perklausti
- [ ] „Abi kartu“ su džokeriais, straight flush junginiai, daugiau nei dvi kombinacijos

## 5g etapas. „Kaip skaičiavau“

- [x] Pokalbyje be interneto po atsakymu rodomos formulės ir tarpiniai skaičiai (`src/calc/explain.js`); lyginant – abiejų kombinacijų
- [x] Kas per ilga ar neturi trumpos formulės, taip ir pasakoma; dėmenys, kurie nesusideda į atsakymą, nerodomi
- [x] `test/explain.test.js`: parodyti skaičiai perskaityti iš teksto, perskaičiuoti, sudėti ir sutikrinti su atskiru skaičiavimu
- [~] Modelis žingsnių negauna ir savų rodyti negali (patikrinta tik su Ollama pakaitalu)

## 5h etapas. Skaičių skaitymas

- [x] Savininko sprendimas: „dbd 48 180“ lieka klausimu, o ne atsakymu 12
- [x] „dbd 48 180“ nebeatsakoma 48 180: dviprasmis tarpas dbd, mbk, max, min, log, round, kortų, kauliukų ir derinių klausimuose perklausiamas (`src/calc/engine-numbers.js`)
- [x] Nebeprametamas skaičius („kėliniai 3 4“, „perstatymai iš 5 po 3“), o „apvalink(3,7)“ ir „log(2,5)“ perklausiami
- [x] `test/numbers.test.js`: atsitiktinės dbd ir mbk poros įvairiais rašymo būdais sutikrintos su atskiru skaičiavimu
- [ ] Tikrinta tik sugalvotomis formuluotėmis; pats variklis (`SK.solve`) be šios patikros tarpus tebeskaito kaip tūkstančius

## 5i etapas. Instrukcija išbandymui

- [x] `docs/PIRMAS-PALEIDIMAS.md` perrašytas: `claude/dbd` (po peržiūros – `claude/perziura`) ZIP, versija be interneto, 8 klausimai su atsakymais, penki režimai
- [x] `test/guide.test.js` užduoda instrukcijos klausimus programai ir sutikrina režimus, žaidimus, failus ir mygtukus
- [ ] Žmogus dar neperėjo šios instrukcijos namų Windows kompiuteryje
- [ ] Suliejus į `main`, instrukcijoje ir teste pakeisti atsisiuntimo nuorodą

## 5j etapas. Peržiūra prieš suliejimą

Visus pakeitimus nuo `main` iki `claude/instrukcija` peržiūrėjo aštuoni atskiri agentai, nematę,
kaip kodas buvo rašomas. Pataisymai – šakoje `claude/perziura`, kiekvienas su testu.

- [x] Tyliai neteisingi atsakymai: kortos, kauliukai, monetos, procentai, dideli ir labai maži skaičiai
- [x] Klausimai, nuo kurių skaičiuotuvas užstrigdavo ar imdavo daug atminties
- [x] Puslapio saugumas ir vietinio modelio paaiškinimo patikra
- [x] Pokalbis be interneto nebeperima paprastų žinučių
- [x] Testai tam, ką buvo galima sugadinti nepastebėtai; puslapio skriptas dabar vykdomas testuose
- [ ] Smulkūs žingsnių tekstai: džokeriais
      dengiamos eilutės neturi rezultato; paaiškinimas maždaug padvigubina skaičiavimo laiką
- [ ] `(1+1/10^6)^(10^6)` atmetamas kaip per didelis
- [ ] Skaičiuotuvo puslapis neturi laiko ribos (yra mygtukas „Stabdyti“)
- [ ] Neišbandyta: su tikra Ollama (ir jos konteksto dydis), senose naršyklėse, telefone

## 5k etapas. Kasdienės formuluotės

- [x] „5!!“ – dvigubas faktorialas; „ar 1 pirminis“ – „ne“; „12 x 12“; „kvadratinė šaknis iš 2“
- [x] „pusė nuo 300“, „20% daugiau nei 50“, „200 atėmus 15%“, „1,5 mln + 2“
- [x] „neįmanoma“ vietoj „niekada“; „flush ar 2 tūzai kas rečiau“ patikrinta testu
- [x] „1.500“ (tūkstančiai ar pusantro?) perklausiama, kaip ir „1.000“
- [x] „šaknis iš 16 + 9“ perklausiama (anksčiau atsakyta 13); vienodai skaito pokalbis ir puslapis
- [ ] Tikrinta tik sugalvotomis formuluotėmis

## 5l etapas. Kainos, kauliukai, tūzai ir trumpi uždaviniai

- [x] Kaina po nuolaidos ir pats skirtumas; „30 iš 120 kiek procentų“; „keliais būdais išsirinkti“
- [x] Kauliukų sąlygos (lyginė, pirminė, ne N, intervalas, „arba“, be šešetų, visi skirtingi)
- [x] Tūzų ir rūšių skaičius rankoje (daugiausiai, mažiau, daugiau, nė vieno, nuo–iki, „arba“)
- [x] „Visi herbai“, „bent 2 skaičiai“; procentai nuo procentų; trumpi tekstiniai uždaviniai
- [x] „Suma ne N“ dabar atsakoma (anksčiau atmesta); kiti neiginiai atmetami kaip buvo
- [x] 1234 šabloniniai klausimai su atskirai suskaičiuotais atsakymais: neteisingų skaičių nerasta,
      suprasta 1224 (likę 10 – „ne vieno“ be diakritikų, perklausiama)
- [ ] Kiekvienas šablonas atitinka tik visą klausimą: kitaip pasakytas klausimas dar gali būti
      nesuprastas

## 5m etapas. Vietinis modelis kaip vertėjas

- [x] Kai skaičiuotuvas nesupranta, vietinis modelis tik perrašo klausimą arba atsako NEŽINAU
- [x] Perrašymas atmetamas, jei pasikeitė skaičiai, procentai, kas skaičiuojama ar palyginimas
- [x] Atsakyme rodoma, kaip modelis suprato, ir prašoma patikrinti
- [ ] Veiksmo teisingumo kodas patikrinti negali
- [ ] Neišbandyta su tikra Ollama: patikrinta tik su netikru modeliu

## 5n etapas. Vertėjo matavimas savininko kompiuteryje

- [x] Viena komanda (`npm run matavimas`, Windows – `matuoti-verteja.bat`) ir 50 naujų klausimų
- [x] Skaičiavimas ir pranešimai be Ollama patikrinti su netikru modeliu
- [ ] Neatlikta su tikra Ollama; `matuoti-verteja.bat` neišbandytas Windows kompiuteryje
- [ ] Po matavimo spręsti: trys teisingi perrašymai atmetami patikrų (klausimai 13, 14, 35)

## 5o etapas. Galutinė vietinė versija

Aprašymas, sprendimai ir kas išbandyta – [GALUTINE.md](GALUTINE.md).

- [x] Vienas vietinis modelis, `num_ctx`, be „cloud“, be raktų
- [~] „Kurti“: svetainės ir programos izoliuotoje peržiūroje
- [~] „Mano projektai“: GitHub projektų tikrinimas, kas vakarą
- [~] `PALEISTI.bat`, `PATIKRINTI-VISKA.bat`, `SKAITYK-MANE.txt`
- [x] Nepriklausoma peržiūra ir jos radinių taisymai
- [ ] Patikra savininko kompiuteryje (`PATIKRINTI-VISKA`)

## 6 etapas. Su tikrais raktais (laukia savininko)

- [ ] Kiekvienos jungties patikra su tikru API
- [ ] Vertinimo paleidimas, rezultatai, silpnų vietų taisymas ir pakartotinis matavimas

Būsena 2026-12-21:

- Debesies sesijoms sukurta atskira aplinka „trijule“ (ribotas tinklas, `npm ci` paruošimo skriptas).
- OpenAI ir xAI raktams aplinkoje yra įrašai, bet abu tiekėjai juos atmeta kaip neteisingus
  (OpenAI – 401, xAI – „Incorrect API key“). Reikia įvesti galiojančius raktus aplinkos nustatymuose.
- Anthropic rakto debesies aplinkoje saugiai laikyti negalima (jis galimas tik kaip visiems aplinkos
  naudotojams matomas kintamasis), todėl matavimą su visais trimis modeliais patikimiausia leisti
  savo kompiuteryje: raktai į `.env`, tada `npm run eval -- --max-usd 10`.
- Jungčių patikros skriptas paruoštas: kiekvienam modeliui 6 mažos užklausos (paprasta, pigus modelis,
  pokalbis su žingsniu, nuotrauka, paieška, kodo vykdymas).

## Žinomi užduočių rinkinio ribotumai

- Dvi anksčiau ginčytinos užduotys pakeistos nedviprasmiškomis: `facts-lt-02` (giliausias Lietuvos
  ežeras – Tauragnas) ir `facts-lt-06` (jauniausias Vasario 16-osios Akto signataras – Bizauskas).
- `unknown-lt-03` (Vytauto žirgo vardas Žalgirio mūšyje) ir `unknown-en-01` (išgalvotas romanas):
  teisingu laikomas „nežinau“, nes paieška jokio šaltinio nerado; tai įrodymų nebuvimas, ne įrodymas.
- `translation-en-01` draudžia žodį „pancake“; vertėjas, sąmoningai išlaikęs patarlę pažodžiui, būtų nubaustas.
- Laiko ir kodo atsakymai priimami tik nurodyta forma (`11:59`, `C-331`); užduotys tai pasako.
- `code-lt-04`: tyčia skiriasi nuo žinomo uždavinio taisyklių, kad nebūtų išspręsta iš atminties.
- Rašymo, vertimo ir santraukos automatiniai reikalavimai tikisi skaičių skaitmenimis, kaip prašoma užduotyje.
- 92 užduotys vis dar nedidelis rinkinys: maždaug 10 procentinių punktų skirtumas tarp sistemų gali likti statistiškai nepatikimas.

## Sprendimai ir jų priežastys

- **Visi vieno atsakymo žingsniai turi tą patį užklausos pradmenį** (sistemos nurodymai + pokalbis),
  o žingsnio užduotis pridedama gale. Todėl tiekėjai pokalbį ir įkeltus failus gali imti iš
  talpyklos (cache), ir gilus kelias su ilgu pokalbiu kainuoja gerokai mažiau.
- **Atsakymai kritikams ir vedančiajam pateikiami raidėmis (A, B, C)**, ne modelių vardais,
  kad sprendimo nelemtų prekės ženklas. Puslapyje raidės vėl paverčiamos vardais.
- **Modeliai trimis pakopomis.** Kasdieniam naudojimui (greitas ir įprastas gylis) – maždaug
  2 USD / mln. įvesties žetonų klasė: gpt-6.2-sol, claude-sonnet-5-5, grok-4.7. Giliam keliui –
  stipriausi: gpt-6.2-astra, claude-opus-5-5, grok-4.7. Smulkiems darbams (maršrutui, atminčiai) –
  pigiausi: gpt-6-luna, claude-haiku-5-5, grok-4.3. Matavime atskiri modeliai visada stipriausi.

- **Kodo paleidimas – tiekėjų izoliuotose aplinkose**, ne šiame serveryje: modelio parašyto kodo
  vykdymas savame serveryje be konteinerių būtų nesaugus.
- **Verdiktas – atskiras struktūruotas blokas atsakymo gale**, kurį serveris atskiria nuo teksto:
  veikia vienodai su visais trimis tiekėjais.
- **Atmintis ir išlaidų žurnalas – failuose `data/` aplanke** (neįtrauktas į repozitoriją):
  programa vieno vartotojo, duomenų bazė nereikalinga.
