# Trijulė be interneto

Antroji Trijulės versija: paleidžiama be interneto ir be API raktų. Niekas nesiunčiama iš
kompiuterio, ir niekas nekainuoja.

## Kaip paleisti

- **Windows:** dukart spustelėkite `kita\paleisti-be-interneto.bat`.
- **Kitur:** `node server.js --offline --open`.

Pirmą kartą internetas dar reikalingas vieną kartą: įdiegti Node.js ir atsisiųsti reikalingas
dalis (tai padaro pats paleidimo failas). Po to viskas veikia be ryšio.

Net jei faile `.env` yra API raktų, ši versija jų nenaudoja.

## Kas veikia

### Skaičiuotuvas – veikia iškart, be jokio modelio

Atsidaro adresu <http://127.0.0.1:3000/skaiciuotuvas.html>. Skaičiuoja tiksliai: kortų
kombinacijų, kauliukų, loterijos ir bandymų tikimybes, variantus, didelius skaičius, lygtis,
procentus. Tikimybes galima patikrinti atsitiktiniu testu. Kodas perkeltas iš projekto
[Skaiciai](https://github.com/tteo80195-afk/Skaiciai) (`src/calc/`).

**Pokalbyje be interneto** skaičiavimo klausimą pirmiausia sprendžia skaičiuotuvas:

- Pvz.: „su 15 kortų kas rečiau full house 4+3 ar flush 8“ → rečiau flush 8: 1,9904 % prieš
  2,3215 %. Po atsakymu visada parašyta, kaip užduotis suprasta („Supratau taip: …“).
- Kortų ir kauliukų klausimus galima rašyti šnekamąja kalba: „kas sunkiau surinkti 8 vienos
  spalvos ar keturias ir tris vienodas, turiu 15 kortų“, „su 3 kauliukais išmesti bent 15“
  (skaičius, didesnis už sienelių skaičių, suprantamas kaip akių suma). „Vienos spalvos“ ir
  „vienos rūšies“ reiškia flush, „keturios ir trys vienodos“ – full house 4+3.
- Paprastus skaičiavimus galima rašyti kasdieniškai: „12 x 12“, „pusė nuo 300“, „trečdalis nuo
  90“, „20% daugiau nei 50“, „200 atėmus 15%“, „1,5 mln + 2“, „kvadratinė šaknis iš 2“, „ar 1
  pirminis“. „5!!“ yra dvigubas faktorialas (15), o „šaknis iš 16 + 9“ perklausiama.
- Kainos ir trumpi uždaviniai: „kainavo 80 eur, atpigo 25%, kiek dabar kainuoja“ (ir „kiek
  atpigo“), „30 iš 120 kiek procentų“, „50% nuo 20% nuo 1000“, „100 plius 10% minus 10%“,
  „turėjau 100 eurų, išleidau 30, kiek liko“, „5 dėžės po 4 obuolius, kiek iš viso“, „2, 4 ir 9
  vidurkis“, „17 dalinant iš 5 liekana“, „kambarys 4 x 5 m, koks plotas“, „keliais būdais galima
  išsirinkti 4 iš 6“.
- Sąlygos kauliukams, kortoms ir monetoms: „suma lyginė“, „suma pirminė“, „suma ne 7“, „suma nuo
  5 iki 7“, „suma 7 arba 8“, „be šešetų“, „visi skirtingi“; „daugiausiai 2 tūzai“, „negauti nė
  vieno tūzo“, „1 arba 2 tūzus“; „visi herbai“, „bent 2 skaičiai“. „Ne vienas“, „be PVM“,
  skirtingi vienetai ir panašios dviprasmės perklausiamos.
- Su kortų kombinacijomis galima klausti trijų dalykų (skaičiuojama tiksliai):
  - „su 15 kortų kokia tikimybė negauti flush 8“ → 98,0096 %;
  - „15 kortų, gauti bent vieną: flush 8 arba full house 4+3“ → 4,3012 %;
  - „15 kortų, gauti flush 8 ir full house 4+3 kartu“ → 0,01074 % (ta pati korta gali
    priklausyti abiem kombinacijoms).
- Po atsakymu yra dalis **„Kaip skaičiavau“**: formulės su tarpiniais skaičiais, kurie susideda
  į atsakymą. Pvz., flush 8 su 15 kortų: 4 · suma per k nuo 8 iki 13 iš C(13; k) · C(39; 15 − k)
  = 89 196 971 968 rankos iš C(52; 15). Lyginant ar jungiant dvi kombinacijas rodomi abiejų
  žingsniai.
  - Kai dėmenų per daug arba trumpos formulės nėra, taip ir parašyta, o žingsniai neišgalvojami.
  - Skaičiai R(m; r) ir W(m) – tarpiniai, kuriems vienos formulės nėra: tekste paaiškinta, ką jie
    reiškia, bet ranka jų greitai neperskaičiuosite.
  - „Tiksliai tiek“ lentelės stulpelio žingsniai rodomi tik tada, kai klausiate „tiksliai“.
- Vietinis modelis, jei yra, tik paaiškina; žingsnių jis negauna ir jų nekeičia. Jo paaiškinimas
  nerodomas, jei jame yra skaičius, kurio nėra klausime ar skaičiuotuvo atsakyme, arba savas
  skaičiavimas (formulė, lygybės ženklas). Ankstesnių atsakymų žingsniai modeliui taip pat
  neperduodami.
- **Skaičiai su tašku.** „1.500“ gali būti pusantro tūkstančio arba pusantro, todėl perklausiama:
  tūkstančius rašykite be taško, dešimtaines – su kableliu.
- **Skaičiai su tarpais.** Tarpas gali skirti tūkstančius arba du skaičius, todėl:
  - kur gali būti keli skaičiai (dbd, mbk, max, min, log, round, kortos, kauliukai,
    deriniai), dviprasmis tarpas („dbd 48 180“, „flush 8 100“) neatspėjamas, o perklausiama;
    aiškiai parašyta suprantama: „dbd 48 ir 180“ → 12, „mbk 4 6“ → 12;
  - kur vietos yra tik vienam skaičiui (reiškiniai, lygtys, procentai, pirminiai), tai
    tūkstančiai: „1 000 + 2 000“ → 3 000. Jei galima buvo suprasti ir kitaip („48 180 + 1“),
    atsakyme tai parašoma.
- Jei užduoties nesupranta (neiginys, nepažįstamas žodis, trūksta skaičiaus, dviprasmiška
  formuluotė), taip ir pasako, o vietiniam modeliui klausimo neperduoda.
- **Išimtis: žinutė, kuri tik atrodė kaip skaičiavimas** (pvz., „Kokia kortų kaladė geriausia
  2 žaidėjams?“). Jei yra vietinis modelis, ji perduodama jam, o po atsakymu parašoma, kad
  skaičių niekas netikrino. Jei po skaičiuotuvo atsakymo tęsiate pokalbį ir modelis atsako su
  skaičiais, po juo taip pat parašoma, kad skaičiuotuvas jų netikrino.
- Atmetama, pvz.: „flush 8 ar full house 4+3“ be palyginimo žodžio ir „flush 8 ir straight 10“
  be „kartu“ (tada pasiūloma, kaip perklausti),
  „flush iš 7 kortų“ (7 kortų flush ar 7 kortos rankoje?), „su 2 kauliukais išmesti 6“ (suma ar
  akis?), „turiu 4 širdis, kokia tikimybė…“ (sąlyginė tikimybė), „kiek kortų reikia…“.
- Taip pat atmetama: pakartojimai („gauti porą per 10 kartų“), džokeriai be skaičiaus („su
  džokeriais“), neiginiai („ne vienas“, „nei herbo“), „iš 121 eur atimti 21 % PVM“ (kaina be
  PVM ar 21 % mažesnė suma?).

Ribos, kurias verta žinoti:

- Atpažįstamos tik numatytos formuluotės – tai taisyklės, ne kalbos supratimas.
- „Bent viena“ ir „abi kartu“ – tik dviem kombinacijoms, be straight flush; „negauti“ – vienai.
  „Abi kartu“ su džokeriais neskaičiuojama, nes neaišku, ar džokeris abiem turi būti ta pati
  korta. Labai dideli deriniai (daug kortų, dvi kaladės ir džokeriai) atmetami.
- Skaičiuotuvo puslapyje šiems trims klausimams testo mygtuko nėra.
- Žaidimų (pvz., švytenės) taisyklių skaičiuotuvas nežino: pavadinimą praleidžia ir apie tai
  parašo.
- Ar klausimas yra skaičiavimas, sprendžiama pagal taisykles. Neįprastai suformuluotas
  klausimas gali nukeliauti modeliui kaip paprastas. Skaičiuotuvo atsakymą atpažinsite iš
  užrašo „Skaičiuotuvas“.
- Klausimai su prisegtais failais keliauja modeliui: skaičiuotuvas failų neskaito.
- Modelio paaiškinime tikrinami tik skaičiai skaitmenimis ir skaičiavimo ženklai, ne tai, ką jis
  apie juos teigia; žodžiais užrašytų žingsnių ši patikra nepagauna.
- Ankstesnių žinučių skaičiuotuvas nemato: „o su 16 kortų?“ reikia parašyti pilnai.
- Pats skaičiuotuvo puslapis atlaidesnis už pokalbį: nepažįstamus žodžius parodo įspėjimu,
  bet atsakymą vis tiek pateikia.

### Žaidimų dirbtuvė – veikia iškart, be jokio modelio

Atsidaro adresu <http://127.0.0.1:3000/zaidimai.html>. Aprašote, kokio žaidimo norite, arba
pasirenkate iš sąrašo, pakeičiate nustatymus, matote veikiantį žaidimą ir atsisiunčiate **vieną
HTML failą**. Tą failą įkeliate į savo tinklalapį – jis savarankiškas, niekur nesikreipia ir
veikia be interneto.

| Žaidimas | Kas tai | Ką galima keisti |
|---|---|---|
| Žodžių aiškinimas | komandos pakaitomis aiškina žodžius jų nepasakydamos, kol baigiasi laikas | komandos, raundo trukmė, iki kiek taškų, bauda už praleistą žodį, savi žodžiai |
| Atminties kortos | atverčiamos po dvi kortelės, ieškoma porų | porų ir žaidėjų skaičius, paveikslėliai |
| Dvidešimt vienas | kortų žaidimas prieš dalytoją | pradiniai žetonai, mažiausias statymas, kaladžių skaičius, dalytojo taisyklė |
| Ruletė | ruletė su vienu nuliu | pradiniai žetonai, mažiausias žetonas |
| Vaisių automatas | trys būgnai ir išmokų lentelė | pradiniai žetonai, mažiausias statymas |

Visiems galima keisti pavadinimą, kalbą (lietuvių arba anglų), spalvą ir foną.

Ką svarbu žinoti:

- **Dirbtuvė surenka žaidimą iš paruoštų dalių, o ne sugalvoja jį iš naujo.** Todėl žaidimai
  veikia patikimai, bet jų rūšių yra penkios. Kitokio žaidimo ji nesukurs.
- **Žodžių aiškinimo žaidimas yra savas**, to paties žanro kaip žinomi vakarėlių žodžių žaidimai,
  bet ne kurio nors iš jų kopija: savas pavadinimas, taisyklės ir išvaizda. Svetimo žaidimo
  pavadinimo ar išvaizdos savo tinklalapyje naudoti negalima.
- **Ruletė, dvidešimt vienas ir automatas žaidžiami tik žaidimo žetonais.** Žaidimams iš tikrų
  pinigų Lietuvoje ir daugelyje kitų šalių reikia licencijos; tokių dirbtuvė nekuria.
- Automatas vidutiniškai grąžina apie 85 % statymų, ruletė – 36/37; tai įprastos tokių žaidimų
  taisyklės, o ne paslėpta savybė.

### Pokalbis – tik jei kompiuteryje yra vietinis modelis

Be interneto ChatGPT, Claude ir Grok nepasiekiami. Pokalbiui reikia modelio, veikiančio pačiame
kompiuteryje. Trijulė moka naudotis programa **Ollama**:

1. Vieną kartą, kol yra internetas, įdiekite Ollama iš <https://ollama.com>.
2. Jos bibliotekoje (<https://ollama.com/library>) išsirinkite modelį ir atsisiųskite jį. Kuo
   didesnis modelis, tuo geresni atsakymai, bet tuo daugiau atminties ir galingesnio kompiuterio
   reikia. Programavimui rinkitės modelį, skirtą kodui.
3. Paleiskite `kita\paleisti-be-interneto.bat`. Trijulė pati ras įdiegtą modelį. Jei jų keli, norimą
   nurodykite faile `.env`: `OLLAMA_MODEL=modelio-pavadinimas`.

Ko tikėtis:

- Atsako vienas vietinis modelis. Trijų modelių sujungimo, paieškos internete ir atsakymų
  tikrinimo vykdant kodą čia nėra.
- Vietiniai modeliai silpnesni už debesies modelius ir įprastame kompiuteryje lėti.
- Nuotraukų vietinis modelis nemato; iš PDF gauna tik tekstą.
- **Su tikra Ollama ši dalis dar neišbandyta** – patikrinta tik su jos pakaitalu. Jei kas
  neveiks, pokalbyje bus parodyta priežastis.

### Modelis kaip vertėjas

Skaičiuotuvas supranta ne kiekvieną sakinį. Jei yra vietinis modelis, o skaičiuotuvas klausimo
nesuprato, modelis paprašomas **tik perrašyti** jį į vieną skaičiuotuvui suprantamą eilutę arba
atsakyti NEŽINAU. Skaičiuoja tik skaičiuotuvas. Atsakymas prasideda taip: „Modelis klausimą
suprato taip: `21 / 3` – patikrink, ar tikrai to klausei.“

Perrašymas atmetamas, jei:

- dingo arba pasikeitė bent vienas klausimo skaičius ar procentas;
- atsirado naujas skaičius; išimtis – vienetų keitimas, kai klausime yra abu vienetai
  („kiek minučių yra 3 valandose“ → „3 * 60“): tik teisinga kryptimi ir vieną kartą;
- klausime yra du to paties mato dydžiai skirtingais vienetais („5 m ir 30 cm“);
- eilutėje yra „=“, atsakymas, kelios eilutės ar ne skaičiuotuvo ženklai;
- pasikeitė, kas skaičiuojama (kauliukai, monetos, kortos, tūzai…) arba kaip lyginama („bent“,
  „daugiau nei“, „tiksliai“);
- veiksmas priešingas klausimo žodžiams (pvz., su nuolaida pridėta).

Modelio neklausiama, kai skaičiuotuvas pats perklausia (pvz., „ne vienas“, „1.500“), kai
klausime yra neiginys, PVM, palūkanos, „tik“, „pusantro“, kai žinutė tęsia ankstesnę („o jei…“),
ir kai modelio nėra. Žinutė, kuri neatrodo kaip uždavinys, siunčiama tik turinti du skaičius arba
vieną skaičių ir vienetų keitimą.

**Ko šios patikros nepamato:** ar modelis pasirinko teisingą veiksmą. „3 dėžės po 4“ perrašius į
„3 + 4“ skaičiai lieka tie patys. Todėl eilutę visada reikia perskaityti.

Kadangi modelis klausiamas ir apie žinutes su „kiek“ bei skaičiais, kurios atrodo ne kaip
uždaviniai, toks pokalbio atsakymas gali prasidėti vienu papildomu modelio kvietimu vėliau.

**Be tikros Ollama nepatikrinta:** ar modelis laikosi nurodymo atsakyti viena eilute; kokią dalį
klausimų jis perrašo teisingai, ypač lietuviškai ir mažas modelis; kiek dažnai parašo NEŽINAU,
kai reikia; kiek laiko tai trunka (laukiama ne ilgiau kaip 45 s).

### Vertėjo matavimas su savo modeliu

Windows: dukart spustelėkite `kita\matuoti-verteja.bat`. Kitur:

```bash
npm run matavimas
```

Per įdiegtą modelį perleidžiama 50 klausimų: 38 su žinomu atsakymu ir 12, į kuriuos skaičiaus
duoti negalima. Kiekvienas eina tuo pačiu keliu kaip pokalbyje. Ataskaitoje – kiek atsakyta
teisingai ir neteisingai, kiek kartų modelis atsisakė, kiek perrašymų atmetė patikros, vidutinis
laikas, neteisingi atsakymai su modelio eilute ir viskas, ką modelis parašė. Ji įrašoma į failą
`vertejo-matavimas-….txt`. Nieko neišsiunčiama ir nieko nekainuoja.

Jei Ollama turi kelis modelius, matuojamas tas pats, kurį naudotų pokalbis (`OLLAMA_MODEL` faile
`.env`). Trys iš 38 klausimų (13, 14 ir 35) lieka neatsakyti net teisingai perrašius, nes tokią
eilutę atmeta pačios patikros; ataskaitoje tai parašyta. Šie klausimai netaisyti tyčia: taisant
pagal matavimo klausimus matavimas nieko neberodytų.

Jei vietinio modelio nėra, Trijulė be interneto iškart atidaro žaidimų dirbtuvę. Grįžus į
pokalbį, skaičiavimo klausimai veikia ir be modelio.
