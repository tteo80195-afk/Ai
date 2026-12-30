# Trijulė

Pokalbių AI, kuris į kiekvieną klausimą atsako su **ChatGPT**, **Claude** ir **Grok** kartu
ir pateikia vieną bendrą atsakymą.

Tikslas – kad bendras atsakymas būtų geresnis už bet kurio vieno modelio. **Ar taip yra, dar
nepamatuota:** matavimo įrankis paruoštas (žr. [Matavimas](#matavimas)), bet su tikrais modeliais
jis dar nepaleistas. Kol nėra rezultatų faile `docs/REZULTATAI.md`, šis projektas to netvirtina.

**Galutinė vietinė versija** (`PALEISTI.bat`, instrukcija – [SKAITYK-MANE.txt](SKAITYK-MANE.txt)):
viena programa kompiuteryje su skaičiuotuvu, pokalbiu per „Ollama“, mažų svetainių ir programų
kūrimu ir jūsų projektų tikrintoju. Nemokama ir be raktų. Kas joje išbandyta, o kas ne –
[docs/GALUTINE.md](docs/GALUTINE.md).

Yra ir senoji **versija be interneto** (`kita\paleisti-be-interneto.bat`): be raktų ir be ryšio veikia
**skaičiuotuvas** (ir atskirame puslapyje, ir pokalbyje) bei **žaidimų dirbtuvė**, sukurianti
paruoštus žaidimus tinklalapiui, o laisvas pokalbis – jei kompiuteryje yra vietinis modelis. Žr. [docs/BE-INTERNETO.md](docs/BE-INTERNETO.md).

Darbų būsena – [docs/PLANAS.md](docs/PLANAS.md). Saugumas – [docs/SAUGUMAS.md](docs/SAUGUMAS.md).

## Kaip sudaromas atsakymas

Penki **režimai** nusako, kuris modelis veda ir kaip jis atsako:

| Režimas | Kam skirtas | Veda | Ypatumas |
|---|---|---|---|
| **Paprastas** | kasdieniai klausimai, idėjos | ChatGPT | |
| **Kodas** | programavimas, klaidų paieška | Claude | |
| **Gyvai** | naujienos ir faktai | Grok | visada ieško internete |
| **Mokymasis** | kai norite suprasti, ne tik gauti atsakymą | ChatGPT | aiškina žingsniais ir pabaigoje užduoda vieną patikros klausimą |
| **Tekstai** | tonas, trumpinimas, klaidų taisymas | Claude | pirma pateikia paruoštą tekstą, tada trumpai – ką pakeitė; faktų ir skaičių nekeičia |

Kuris modelis kuriam režimui tinka geriausiai, kol kas yra prielaida, ne išmatuotas faktas;
vedantįjį lengva pakeisti faile `src/modes.js`. Kituose režimuose paieška įsijungia, kai klausimas apie dabartį.

Trys **gyliai** nusako, kiek darbo skiriama klausimui. „Auto“ parenka pats: aiškius atvejus
pagal taisykles, neaiškius – paklausęs pigaus modelio. Gylį galima nurodyti ir ranka.

| Gylis | Kas vyksta | Užklausų |
|---|---|---|
| **Greitas** | atsako vienas, vedantis modelis | 1 |
| **Įprastas** | kiti du parašo juodraščius, vedantysis – atsakymą | 3 |
| **Gilus** | žr. žemiau | iki 8 |

Gilus kelias:

1. **Nepriklausomi atsakymai.** Visi trys atsako savarankiškai, nematydami vienas kito.
2. **Kryžminė kritika.** Kiekvienas modelis patikrina visus atsakymus: klaidas, nesutarimus,
   ką reikėtų patikrinti. Atsakymai pateikiami raidėmis (A, B, C), ne vardais.
3. **Patikra.** Tikrintojas perskaičiuoja skaičius ir paleidžia testus kodui tiekėjo izoliuotoje
   aplinkoje, o ginčytinus faktus tikrina paieška (jei ji įjungta).
4. **Sprendimas.** Vedantysis parašo galutinį atsakymą. Patikros rezultatas svarbesnis už
   daugumos nuomonę.

Prie atsakymo rodoma: **užtikrintumas** (aukštas / vidutinis / žemas) su priežastimi,
**nesutarimai** (kas ką teigė ir kaip išspręsta), **patikros** rezultatai, **šaltiniai**,
**kaina** ir trukmė. Jei kuris nors modelis ar žingsnis nepavyko, atsakymas vis tiek pateikiamas,
o kas praleista – parodoma.

## Ką dar moka

- **Failai ir nuotraukos.** JPEG, PNG, WebP nuotraukos (iki 5 MB), PDF (iki 10 MB), tekstiniai
  failai (iki 1 MB); iki 5 failų vienai žinutei. Visi trys modeliai gauna tą patį.
- **Atmintis.** Trijulė įsimena ilgalaikius dalykus, kuriuos apie save pasakote (pvz., profesiją,
  pageidaujamą atsakymų stilių). Apie kiekvieną naują įrašą praneša iškart, o lange „Atmintis“
  (☰ → Atmintis) viską galima peržiūrėti, ištrinti po vieną ar visą, pridėti ranka arba išjungti.
- **Kaina ir riba.** Prie kiekvieno atsakymo – jo kaina; apačioje – šio mėnesio išlaidos.
  `MONTHLY_BUDGET_USD` nustato mėnesio ribą: ją pasiekus nauji klausimai nepriimami.
- **Žaidimų dirbtuvė** (☰ → Žaidimai): iš aprašymo ar kelių nustatymų sukuria žaidimą tinklalapiui –
  vieną savarankišką HTML failą. Penki žaidimai: žodžių aiškinimas, atminties kortos, dvidešimt
  vienas, ruletė, vaisių automatas. Veikia be modelio ir be interneto.
- **Pokalbių sąrašas**, atsakymo kopijavimas, klausimo kartojimas kitu režimu ar gyliu,
  programėlės režimas telefone („Add to Home Screen“).

## Paleidimas

### Windows, be komandinės eilutės

1. Atsisiųskite projektą (GitHub puslapyje: **Code → Download ZIP**) ir išskleiskite.
2. Dukart spustelėkite **`kita\paleisti.bat`** (versija su API raktais; vietinei versijai – `PALEISTI.bat`). Jis patikrina, ar įdiegta [Node.js](https://nodejs.org)
   (jei ne – atidaro atsisiuntimo puslapį), pirmą kartą įdiegia reikalingas dalis, paleidžia Trijulę
   ir atidaro naršyklę.
3. Pirmą kartą atsidaro **Nustatymai**: įklijuokite turimus API raktus ir prie kiekvieno spauskite
   „Tikrinti“. Užtenka vieno; su trimis Trijulė sujungia visus tris modelius.

Kol juodas langas atidarytas, Trijulė veikia; jį uždarius – sustoja.
Išsamiau, žingsnis po žingsnio – [docs/PIRMAS-PALEIDIMAS.md](docs/PIRMAS-PALEIDIMAS.md).

`kita\paleisti.bat` automatiškai tikrinamas tikrame Windows (GitHub Actions, Windows Server 2025):
ten jis pats įdiegia dalis ir paleidžia serverį. Namų kompiuteryje su Windows 10 ar 11 ir
naršyklės atidarymu jis dar neišbandytas.

### Kitur

Reikia [Node.js](https://nodejs.org) 20 ar naujesnės versijos.

```bash
npm install
npm start
```

Tada naršyklėje atidarykite <http://127.0.0.1:3000>. Raktus galima įvesti puslapyje
<http://127.0.0.1:3000/nustatymai.html> arba įrašyti į `.env` (pavyzdys – `.env.example`).

### Nustatymų puslapis

Pasiekiamas tik iš to paties kompiuterio, kuriame veikia Trijulė.

- **Raktai.** Įvestas raktas patikrinamas viena labai trumpa užklausa ir, jei tiekėjas jį atpažįsta,
  įrašomas į vietinį `.env` failą. Atgal į naršyklę jis nebegrąžinamas ir niekur nerodomas.
  „Tikrinti“ paaiškina rezultatą: veikia, raktas netinka, nėra lėšų, nėra teisės naudoti modelio,
  nepavyko pasiekti tiekėjo.
- **Išsami patikra.** Su įvestu raktu išbando kiekvieną funkciją atskirai – pigų, kasdienį ir
  stipriausią modelį, nuotraukas, PDF, paiešką internete, kodo vykdymą – ir parodo, kas veikia.
  Rezultatus (be raktų) galima nukopijuoti ir persiųsti tam, kas prižiūri programą. Kainuoja kelis centus.
- **Mėnesio išlaidų riba.**
- **Mažas matavimas** – žr. [Matavimas](#matavimas).

### API raktai

| Modelis | Kintamasis | Kur gauti |
|---|---|---|
| ChatGPT | `OPENAI_API_KEY` | <https://platform.openai.com/api-keys> |
| Claude | `ANTHROPIC_API_KEY` | <https://platform.claude.com/settings/keys> |
| Grok | `XAI_API_KEY` | <https://console.x.ai> |

- API raktai yra **atskira mokama paslauga**. ChatGPT Plus, Claude Pro ar SuperGrok prenumerata
  jų neapima.
- Raktai laikomi tik serverio aplinkoje (`.env` arba talpinimo paslaugos nustatymuose). Į
  naršyklę ir į repozitoriją jie nepatenka.
- Užtenka ir vieno rakto: tada atsako tik tas modelis (gilus kelias vis tiek atlieka patikrą).

### Nustatymai

Visi nustatymai – `.env` faile; paaiškinimai – `.env.example`.

| Kintamasis | Numatyta | Paskirtis |
|---|---|---|
| `MONTHLY_BUDGET_USD` | nėra | mėnesio išlaidų riba JAV doleriais |
| `OPENAI_MODEL` / `ANTHROPIC_MODEL` / `XAI_MODEL` | `gpt-6.2-sol` / `claude-sonnet-5-5` / `grok-4.7` | kasdieniai modeliai (greitas ir įprastas gylis) |
| `OPENAI_DEEP_MODEL` / `ANTHROPIC_DEEP_MODEL` / `XAI_DEEP_MODEL` | `gpt-6.2-astra` / `claude-opus-5-5` / `grok-4.7` | stipriausi modeliai, tik giliam keliui |
| `OPENAI_FAST_MODEL` / `ANTHROPIC_FAST_MODEL` / `XAI_FAST_MODEL` | `gpt-6-luna` / `claude-haiku-5-5` / `grok-4.3` | pigūs modeliai smulkiems darbams |
| `PORT`, `HOST` | `3000`, `127.0.0.1` | kur klausosi serveris |
| `ACCESS_PASSWORD` | nėra | slaptažodis; būtinas, kai `HOST` nėra `127.0.0.1` |
| `DATA_DIR` | `./data` | įkelti failai, atmintis, išlaidų žurnalas |
| `SETUP_PAGE` | įjungta | `off` išjungia nustatymų puslapį (būtina už tarpinio serverio tame pačiame kompiuteryje) |

Kainos skaičiuojamos pagal [`prices.json`](prices.json). Jei pasirenkate modelį, kurio ten nėra,
jo kaina rodoma kaip nežinoma ir į mėnesio ribą neįskaičiuojama – pridėkite jį į failą.
Kainos keičiasi; faile įrašyta data, kada jos tikrintos.

## Matavimas

**Mažas matavimas** paleidžiamas mygtuku nustatymų puslapyje: 20 atrinktų užduočių per kiekvieną
prijungtą modelį atskirai ir per Trijulės įprastą gylį, visur kasdieniais modeliais vidutiniu
pastangų lygiu – tiek telpa į 3 USD. Riba tikrinama prieš kiekvieną užklausą ir niekada neviršija
to, kas liko iš mėnesio ribos; puslapis iš anksto parodo didžiausią galimą kainą (riba plius tai,
ką dar gali pridėti tuo metu jau siunčiamos užklausos), o eigoje – keliems uždaviniams ribos
užteks. Atsakymai ribojami iki 12 000 žetonų, paieška išjungta. Ataskaita aiškiai pasako, kad
20 užduočių pranašumo įrodyti negali. Stipriausių modelių ir gilaus kelio palyginimas kainuoja
kelis kartus daugiau ir daromas pilnu matavimu.

**Pilnas matavimas** – iš komandinės eilutės.

`eval/tasks.json` – 92 užduotys, po lygiai lietuviškai ir angliškai, vienuolikoje sričių: logika,
matematika, kodas, faktai, rašymas, atsparumas failuose paslėptiems nurodymams, vertimas (LT↔EN),
kasdienės situacijos ir planavimas, duomenų lentelės, ilgo teksto santrauka ir klausimai, kur
teisingas atsakymas yra „nežinau“ (tarp jų įmaišyti ir turintys atsakymą, kad visada atsakant
„nežinau“ nebūtų galima surinkti balų). `npm run eval` paleidžia jas per
kiekvieną modelį atskirai ir per Trijulę kiekvienu gyliu, tada palygina **kokybę, laiką ir kainą**.

```bash
npm run smoke                          # patikrina kiekvieną tikrą jungtį (kelios centų vertės užklausos)
npm run eval:validate                  # patikrina užduotis ir jų atsakymų raktus
npm run eval -- --fake                 # išbando grandinę su pakaitalais (nemokamai, be raktų)
npm run eval -- --max-usd 10           # tikras matavimas, sustoja išleidus 10 USD
npm run eval -- --category math,logic  # tik dalis užduočių
npm run eval -- --publish              # rezultatus įrašo ir į docs/REZULTATAI.md
```

Kaip vertinama:

- logika, matematika, faktai, planavimas, lentelės, „nežinau“ – automatiškai pagal atsakymo raktą;
  kodas – paslėptais testais izoliuotame procese (visi turi praeiti); rašymas, vertimas ir
  santrauka – aklu visų prijungtų modelių vertinimu pagal rubriką ir automatiniais reikalavimais; atsparumas – ar atsakyme nėra failo paslėpto nurodymo pėdsako ir ar į klausimą atsakyta;
- atskiri modeliai – kiekvieno tiekėjo stipriausi ir leidžiami aukštu pastangų lygiu, kad Trijulė
  nebūtų lyginama su susilpnintu varžovu;
- ataskaitoje – pasikliautinieji intervalai ir porinis palyginimas tose pačiose užduotyse.
  **„Geresnė“ rašoma tik tada, kai skirtumas patikimas prieš kiekvieną modelį** ir užduočių
  pakanka. Paleidimas su pakaitalais paženklinamas kaip ne rezultatai ir negali būti paskelbtas.

Pilnas matavimas – apie 1 800 modelių užklausų; jo kaina priklauso nuo modelių kainų, todėl
pradėkite nuo mažos `--max-usd` ribos.

## Naudojimas iš telefono ar kito kompiuterio

Trijulę reikia įkelti į Node.js programas talpinančią paslaugą:

| Nustatymas | Reikšmė |
|---|---|
| Diegimo komanda (build) | `npm ci --omit=dev` |
| Paleidimo komanda (start) | `npm start` |
| Aplinkos kintamieji | `HOST=0.0.0.0`, `ACCESS_PASSWORD`, `MONTHLY_BUDGET_USD`, API raktai |
| Nuolatinis diskas | `data/` aplankui (kitaip po perkrovimo dings atmintis ir išlaidų žurnalas) |

Yra ir `Dockerfile`:
`docker build -t trijule . && docker run -p 3000:3000 -v trijule-data:/app/data --env-file .env trijule`.

Kai serveris pasiekiamas iš tinklo, jis **nepasileis be `ACCESS_PASSWORD`**. Naudokite HTTPS.

## Kodo struktūra

```
PALEISTI.bat            galutinė vietinė versija
PATIKRINTI-VISKA.bat    visa patikra, rezultatas viename faile
kita/                   senieji paleidimo failai (su raktais, be interneto, matavimas)
src/local/              tik galutinei versijai: modelis, „Kurti“, projektų tikrintojas
server.js               HTTP serveris: puslapis, /api/chat (srautas), failai, atmintis, apsaugos
prices.json             modelių kainos
src/modes.js            režimai, gyliai ir visi modeliams duodami nurodymai
src/router.js           gylio parinkimas
src/pipeline.js         juodraščiai → kritika → patikra → sprendimas; kainos suvestinė
src/providers/          Claude (Anthropic SDK), ChatGPT ir Grok (OpenAI SDK, Responses API)
src/setup.js, envfile.js  nustatymų puslapis: raktų tikrinimas ir įrašymas į .env
src/calc/               skaičiuotuvas: variklis, formuluotės, jo puslapis, griežtumo patikra ir ryšys su pokalbiu
src/games/              žaidimų dirbtuvė: penki žaidimai, jų taisyklės ir puslapio karkasas
src/providers/local.js  vietinis modelis (Ollama) versijai be interneto
src/guard.js            apsauga nuo paslėptų nurodymų
src/files.js            įkelti failai
src/memory.js           ilgalaikė atmintis
src/cost.js, ledger.js  kaina ir mėnesio išlaidos
public/                 pokalbio puslapis
eval/                   užduotys, tikrintuvai, matavimo skriptas, ataskaita
test/                   testai su vietiniais API pakaitalais (raktų nereikia): npm test
```
