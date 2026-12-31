# Galutinė vietinė versija

Paleidžiama `PALEISTI.bat`, instrukcija žmogui – [SKAITYK-MANE.txt](../SKAITYK-MANE.txt).
Šaka `claude/galutine`; į `main` nesulieta.

## Sprendimai (priimti neklausiant, pasirinktas saugesnis variantas)

**Viena programa.** Tas pats serveris su `--galutine`: vienas naršyklės langas, keturios
kortelės. `.env` neskaitomas, raktai nenaudojami, debesies modeliai nekuriami, klausoma tik
`127.0.0.1`. Senoji versija ir jos `.bat` failai perkelti į `kita/` (niekas neištrinta), nes
`paleisti.bat` ir `PALEISTI.bat` Windows kompiuteryje būtų tas pats vardas.

**Vienas modelis: `qwen2.5-coder:7b`** (Q4, apie 4,7 GB atsisiuntimo). `num_ctx` 12288:
Ollama skaičiavimu modelis tada užima apie 5,8 GB (su 16384 – 6,0 GB, su 4096 – 5,2 GB), taigi 8 GB
vaizdo plokštėje lieka atsarga Windows ir naršyklei. „Cloud“ modeliai atmetami pagal vardą ir
pagal Ollama nurodytą nuotolinį serverį. Ilgas pokalbis trumpinamas nuo seniausių žinučių.

**„Kurti“ (be Aider).**
- Failai rašomi tik į `kuriniai/<vardas>/`. Vardus sudaro programa (mažosios raidės be
  lietuviškų), failų vardai tikrinami griežtai, nuorodos į kitus aplankus atmetamos.
- Modelio tekstas kompiuteryje nevykdomas. JavaScript tik perskaitomas (ar nėra rašybos klaidų).
- Nukirptas, neužbaigtas ar sutrumpintas („likęs kodas toks pat“) atsakymas neišsaugomas;
  vieną kartą paprašoma iš naujo.
- Kiekviena versija lieka `data/kurti/`; „Atšaukti“ grąžina ankstesnę. Ranka pakeisti failai
  prieš keitimą irgi išsaugomi.
- Peržiūra: rėmelis be savo adreso (sandbox), savo saugumo taisyklė leidžia tik to kūrinio
  failus; nėra ryšio su mūsų programa ir internetu.

**Žinomas likutis peržiūroje.** Jei puslapis bando pats pereiti į svetimą adresą, naršyklė
užklausą sustabdo, bet prieš tai gali atidaryti tuščią jungtį (ir išsiaiškinti adreso vardą).
Modelio rašytas paprastas kodas to nedaro, bet tyčia piktavališkas kodas taip galėtų pranešti
trumpą žinią adreso varde. Peržiūroje nėra jokių jūsų duomenų, išskyrus tai, ką patys į ją
įrašote.

**„Mano projektai“.**
- Sąrašas `mano-projektai.txt` (sukuriamas pirmą kartą), viena eilutė – vienas projektas.
- Tik skaito: sekli kopija į `data/projektai/`, be `docs/reports`, be išsaugotų slaptažodžių,
  siuntimas į GitHub uždraustas. Privačių projektų netikrina.
- Šaka: nurodyta sąraše, kitaip naujausia `darbas/*-pagrindinis`, kitaip numatytoji.
- Greitas rinkinys (Nakties-siutui): sintaksė, `tests/_load.js`, `tests/core.node.js` ir
  `materials.node.js`, `tests/golden.js --check`, `tests/_regress.js`. Testai leidžiami tiesiai
  per Node, nes `npm run test:core` Windows kompiuteryje neveiktų (komanda parašyta bash kalba).
  Kitiems projektams – jų `npm test`; jei testų nėra, verdiktas „NEPAVYKO PATIKRINTI“.
- „VEIKIA“ tik tada, kai kiekvienas testas pats parašė, kad praėjo. Testas, pasibaigęs be tokio
  įrašo, neleistas ar per ilgai trukęs, yra „neaišku“.
- Be interneto tikrinama paskutinė pilnai parsiųsta kopija, rašoma jos data. Jei vienintelė bėda
  tada – nepasiekti išoriniai failai (Nakties-siutas krauna šriftus iš `fonts.googleapis.com`),
  tai nelaikoma programos gedimu ir tai parašoma ataskaitoje.
- Testai gauna tik tai, ko reikia programai paleisti: jokių raktų ar slaptažodžių iš aplinkos.
  Vis dėlto jie veikia jūsų vartotojo teisėmis, todėl į sąrašą dėkite tik savo projektus.
- Modelis gali trumpai paaiškinti klaidą; tai pažymėta „modelio spėjimas“ ir verdikto nekeičia.

**Kas vakarą** – Windows užduočių planuoklė (jūsų vartotojo, be administratoriaus), 20:00.
Praleidžiama, kai kompiuteris išjungtas, neprisijungta arba nešiojamas veikia tik iš
akumuliatoriaus (tokie planuoklės numatytieji nustatymai; jų nekeičiau).

## Kas išbandyta

(Pildoma darbo pabaigoje.)
