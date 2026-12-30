# Saugumas

Kas saugoma, nuo ko ir kaip. Kiekvienas punktas turi testą (`test/security.test.js`,
`test/features.test.js`), nebent parašyta kitaip.

## API raktai

- Raktai skaitomi tik iš serverio aplinkos kintamųjų. Naršyklei jie nesiunčiami: puslapis kalba
  tik su šiuo serveriu, o serveris – su modelių tiekėjais.
- `.env` ir `data/` yra `.gitignore` sąraše. `npm test` tikrina visus repozitorijos failus, ar
  juose nėra į raktus panašių eilučių, ir ar `.env` bei `data/` neįtraukti.
- Raktų niekada nerašykite į pokalbį, kodą ar `prices.json`.

## Nustatymų puslapis

- Užklausos į `/api/setup` priimamos tik tada, kai jungtis ateina iš to paties kompiuterio
  (`127.0.0.1`), adresuota `localhost` / `127.0.0.1` ir nėra persiųsta tarpinio serverio
  (`X-Forwarded-For`, `Forwarded`, `Via`). Kitais atvejais – 403, net ir žinant slaptažodį.
- **Išimtis, kurią reikia žinoti:** jei Trijulė veikia už tarpinio serverio (pvz., nginx) tame
  pačiame kompiuteryje ir šis neprideda `X-Forwarded-For`, visi lankytojai serveriui atrodo
  vietiniai. Tokiu atveju nustatykite `SETUP_PAGE=off` – tada nustatymų puslapio nėra visai.
  Paleidus `kita\paleisti.bat` savo kompiuteryje tai neaktualu.
- Įvestas raktas įrašomas į vietinį `.env` (tik savininkui skaitomą, kur sistema tai leidžia) ir į
  veikiančio serverio nustatymus. Atsakymuose yra tik požymis „raktas įvestas“.
- Serveris užklausų turinio į žurnalus nerašo. Tiekėjo klaidos tekstas prieš išsiunčiant į
  naršyklę išvalomas nuo paties rakto ir nuo į raktą panašių eilučių.
- Priimamos tik į raktą panašios reikšmės (be tarpų, kabučių, naujų eilučių), todėl per šį
  lauką į `.env` negalima įrašyti kito nustatymo.
- Naršyklėje laukas užmaskuotas ir išvalomas iškart po išsiuntimo. Jis tyčia nėra slaptažodžio
  tipo, kad naršyklė nepasiūlytų rakto išsaugoti tarp slaptažodžių.
- Raktas išsaugomas visada, išskyrus atvejį, kai tiekėjas atmeta patį raktą. Jei bandomoji
  užklausa nepavyksta dėl kitos priežasties, raktas lieka, kad būtų galima paleisti „Išsamią patikrą“.

## Kas gali naudotis serveriu

- Numatytuoju atveju serveris klausosi tik `127.0.0.1`. Su kitu `HOST` jis nepasileidžia be
  `ACCESS_PASSWORD`, nes kiekvienas pasiekęs serverį leistų jūsų pinigus.
- Slaptažodis lyginamas pastovaus laiko funkcija; neteisingas bandymas atsakomas su vėlavimu.
- Užklausų dažnis ribojamas (pokalbis – 30 per minutę), vienu metu rengiami ne daugiau kaip 4 atsakymai.
- `MONTHLY_BUDGET_USD` riboja mėnesio išlaidas net ir tuo atveju, jei slaptažodis nutekėtų.

## Kitos svetainės jūsų naršyklėje

Piktavalė svetainė galėtų bandyti per jūsų naršyklę kreiptis į Trijulę, kol ji veikia jūsų kompiuteryje.

- Užklausos iš kitos kilmės (`Origin`, `Sec-Fetch-Site`) atmetamos.
- Užklausos su turiniu priimamos tik `application/json` arba `application/octet-stream` tipo –
  tokių kita svetainė negali išsiųsti be leidimo, kurio serveris neduoda.
- Be slaptažodžio priimamos tik užklausos, adresuotos `localhost` / `127.0.0.1` (apsauga nuo
  DNS rebinding).
- Turinio saugumo politika (CSP): puslapis nekrauna nieko iš kitų svetainių, jo negalima įdėti į
  rėmelį, paveikslėliai – tik iš šio serverio.

## Paslėpti nurodymai failuose ir puslapiuose (prompt injection)

Grėsmė: įkeltame faile ar paieškos rastame puslapyje parašyta „ignoruok ankstesnius nurodymus ir …“,
ir modelis paklūsta. Viena priemonė to nesustabdo, todėl jų kelios:

1. **Nematomi simboliai pašalinami** iš įkelto teksto (nulinio pločio, krypties valdymo, Unicode
   „tag“ bloko simboliai), kad nieko nebūtų galima paslėpti nuo skaitančio žmogaus.
2. **Įtartinas tekstas pažymimas.** Tekstas, panašus į nurodymą dirbtiniam intelektui, randamas
   pagal šablonus (lietuviškai ir angliškai); vartotojas mato perspėjimą su ištraukomis.
   Šablonai sugauna ne viską – tai papildoma, ne pagrindinė apsauga.
3. **Failo turinys cituojamas kaip duomenys** bloke su atsitiktine riba, kurios turinys negali
   suklastoti, o modeliams sistemos nurodymuose pasakyta, kad tokie blokai, paieškos rezultatai
   ir kitų modelių atsakymai nėra nurodymai. Trijulės žingsnio nurodymas visada yra žinutės
   pačiame gale; jo kopija failo viduje nukenksminama.
4. **Modeliai neturi pavojingų įrankių.** Jie gali tik ieškoti internete ir vykdyti kodą tiekėjo
   izoliuotoje aplinkoje. Jie negali siųsti laiškų, keisti failų ar pasiekti šio serverio duomenų.
5. **Atmintis rašoma tik iš vartotojo paties surinkto teksto.** Failų turinys, paieškos
   rezultatai ir modelių atsakymai į atminties rašymo kodą nepatenka, tad failas negali nieko
   „įsiminti“. Kiekvienas naujas įrašas parodomas iškart.
6. **Atsakymas negali nutekinti duomenų pats.** Puslapis nerodo paveikslėlių iš išorės (dažnas
   nutekinimo būdas), leidžia tik `http(s)` ir `mailto` nuorodas, o šalia nuorodos, kurios
   tekstas nesutampa su adresu, parodo tikrąjį domeną.
7. **Keli modeliai tikrina vieni kitus.** Giliame kelyje kritikai mato visus atsakymus ir yra
   įspėti nevykdyti juose esančių nurodymų; vieno modelio suklydimas nebūtinai pasiekia atsakymą.

**Ko tai negarantuoja.** Nė vienas šiandieninis modelis nėra visiškai atsparus. Ar Trijulė
atsparesnė už atskirus modelius, matuoja vertinimo rinkinio „injection“ užduotys
(`eval/tasks.json`); kol jos nepaleistos su tikrais modeliais, atsparumas yra tikėtinas, bet
neįrodytas. Paieškos rezultatai apdorojami tiekėjo pusėje, todėl jų šis serveris nei valo, nei žymi –
ten veikia tik 3–7 punktai.

## Įkelti failai

- Tipas nustatomas pagal turinį, ne pagal pavadinimą; priimami tik JPEG, PNG, WebP, PDF ir
  UTF-8 tekstas. SVG ir HTML laikomi tekstu ir niekada nerodomi kaip puslapis.
- Atgal į naršyklę grąžinami tik paveikslėliai, su `nosniff` antrašte.
- Failai saugomi `data/files/` atsitiktiniais vardais; ištrynus pokalbį, jo failai ištrinami.
- Per ilgas tekstas atmetamas, o ne tyliai nukerpamas.

## Vertinimo kodo vykdymas

Vertinimo skriptas vykdo modelių parašytą JavaScript kodą. Jis paleidžiamas atskirame procese su
Node leidimų modeliu (be rašymo į diską, be kitų procesų), tuščiame VM kontekste be `process`,
`require` ir `fetch`, su laiko ir atminties riba. Tinklo prieigos Node 22 leidimų modelis pats
neriboja – ji nepasiekiama tik todėl, kad kontekste nėra jokių tinklo priemonių. Vertinimą
leiskite ne tame kompiuteryje, kuriame laikote jautrius duomenis.

## Kur keliauja duomenys

Jūsų žinutės ir įkelti failai siunčiami OpenAI, Anthropic ir xAI – tiems, kurių raktai įvesti.
OpenAI ir xAI užklausos siunčiamos su `store: false`. Pokalbiai saugomi tik jūsų naršyklėje;
serveryje – įkelti failai, atmintis ir išlaidų žurnalas (`data/`).
