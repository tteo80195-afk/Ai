# Pirmas paleidimas Windows kompiuteryje

Šis lapas skirtas tam, kas Trijulę paleidžia pirmą kartą ir nenaudoja komandinės eilutės.

Pradėkite nuo **versijos be interneto** (1–5 skyriai): jai nereikia API raktų ir ji nieko
nekainuoja. Versija su trimis debesies modeliais aprašyta 6 skyriuje.

## 1. Atsisiųskite

Skaičiuotuvas ir kiti naujausi dalykai kol kas yra tik šakoje **claude/vertejo-matavimas** (atskiroje
projekto versijoje). Žalias mygtukas **Code** pagrindiniame GitHub puslapyje atsiunčia senesnę
versiją be skaičiuotuvo, todėl naudokite šią nuorodą:

1. Naršyklėje atidarykite <https://github.com/tteo80195-afk/Ai/archive/refs/heads/claude/vertejo-matavimas.zip>.
   Atsisiųs failas **Ai-claude-vertejo-matavimas.zip**.
2. Aplanke „Atsisiuntimai“ spustelėkite jį dešiniuoju pelės mygtuku ir pasirinkite
   **Extract All…** („Išskleisti viską“). Iš neišskleisto ZIP programa neveiks.
3. Atidarykite išskleistą aplanką **Ai-claude-vertejo-matavimas**. Jei jame yra dar vienas toks pat aplankas,
   atidarykite ir jį – reikia to, kuriame matyti failas `paleisti-be-interneto`.

## 2. Paleiskite

Dukart spustelėkite **`paleisti-be-interneto.bat`**. Jei Windows nerodo galūnės `.bat`, failas
vadinasi tiesiog `paleisti-be-interneto`.

- **Pirmą kartą reikia interneto.** Jei kompiuteryje nėra programos Node.js, juodas langas tai
  pasakys ir atidarys <https://nodejs.org>. Atsisiųskite versiją, pažymėtą **LTS**, įdiekite
  (visur „Next“) ir `paleisti-be-interneto.bat` paleiskite dar kartą.
- Pirmą kartą dar parsiunčiamos reikalingos dalys. Kai jos įdiegtos, interneto nebereikia.
- Windows gali parodyti įspėjimą, nes failas atsisiųstas iš interneto. Lange „Windows protected
  your PC“ spauskite **More info**, tada **Run anyway**; lange „Open File – Security Warning“ – **Run**.
- Atsidaro juodas langas ir naršyklė. **Juodo lango neuždarykite** – kol jis atidarytas, Trijulė veikia.

Naršyklėje pirmiausia atsidaro **Žaidimų dirbtuvė**, o ne pokalbis. Taip būna, kai kompiuteryje
nėra vietinio modelio. Viršuje spauskite **Į pokalbį**.

## 3. Kas veikia be interneto ir be modelio

**Skaičiuotuvas.** Pokalbyje parašykite skaičiavimo klausimą ir spauskite Enter. Atsakymą rasite
po užrašu „Skaičiuotuvas“. Jis skaičiuoja kortų, kauliukų, loterijos ir bandymų tikimybes,
variantus, didelius skaičius, lygtis ir procentus. Kai klausimo nesupranta, tai pasako, o ne spėja.
Yra ir atskiras skaičiuotuvo puslapis – nuoroda **Skaičiuotuvas** meniu ☰ (viršuje kairėje).

**Žaidimų dirbtuvė.** Penki žaidimai: Žodžių aiškinimas, Atminties kortos, Dvidešimt vienas,
Ruletė, Vaisių automatas. Pasirinkite žaidimą, pakeiskite nustatymus ir spauskite
**Atsisiųsti žaidimą** – gausite vieną HTML failą, veikiantį be interneto.

**Kas be modelio neveikia.** Į kitokį klausimą, pvz., „Labas“, pamatysite klaidą
„vietinis modelis nepasiekiamas – ar paleista programa „Ollama“?“. Tokiems klausimams reikia
kompiuteryje įdiegtos programos Ollama su atsisiųstu modeliu; kaip tai padaryti, aprašyta
[BE-INTERNETO.md](BE-INTERNETO.md). **Su tikra Ollama Trijulė dar neišbandyta.**

## 4. Išbandykite: 8 klausimai

Nukopijuokite klausimą į laukelį pokalbio apačioje ir spauskite Enter. Palyginkite **pirmą
atsakymo eilutę** su lentele. Po ja rasite, kaip klausimas suprastas („Supratau taip“), o prie
kortų klausimų – ir dalį „Kaip skaičiavau“.

Paskutinis klausimas tyčia dviprasmis: skaičiuotuvas turi neatsakyti, o perklausti. Jis parašys
„Šios užduoties nesupratau, todėl neskaičiuoju ir nespėlioju.“ ir po to eilutę iš lentelės.

<!-- klausimai: šią lentelę skaito test/guide.test.js -->
| Nr. | Įrašykite | Turi atsakyti |
|---|---|---|
| 1 | `su 15 kortų kas rečiau full house 4+3 ar flush 8` | Rečiau – Flush 8: 1,9904 % (Full house 4+3: 2,3215 %). |
| 2 | `su 15 kortų kokia tikimybė negauti flush 8` | Negauti flush 8: 98,0096 % |
| 3 | `su 3 kauliukais išmesti bent 15` | 9,2593 % |
| 4 | `kiek bus 1 000 + 2 000` | 3 000 |
| 5 | `dbd 48 ir 180` | 12 |
| 6 | `15% nuo 200` | 30 |
| 7 | `kėliniai žodžio ANANASAS` | 420 |
| 8 | `dbd 48 180` | Neaišku, kaip skaityti „48 180“: keli skaičiai ar vienas su tūkstančių tarpu? Jei skaičiai atskiri, rašykite „dbd 48 ir 180“; tūkstančius rašykite be tarpo. |
<!-- /klausimai -->

Jei atsakymas kitoks, užsirašykite klausimą ir tai, ką pamatėte, ir perduokite tam, kas prižiūri
programą.

## Jei įdiegta Ollama: vertėjo matavimas

Dukart spustelėkite `matuoti-verteja.bat`, palaukite, kol lange pasirodys „Viskas įrašyta į failą“,
ir tą failą (`vertejo-matavimas-….txt`, tame pačiame aplanke) atsiųskite.

## 5. Penki režimai

Režimas pasirenkamas pokalbio viršuje. Jis pakeičia, ko prašoma modelio, todėl be modelio
režimai nieko nekeičia: skaičiuotuvas skaičiavimus atlieka bet kuriame iš jų.

<!-- rezimai: šią lentelę skaito test/guide.test.js -->
| Režimas | Kam | Yra versijoje be interneto | Ko prašoma modelio |
|---|---|---|---|
| Paprastas | Kasdieniai klausimai, tekstai, idėjos | taip | atsakyti tiesiai ir aiškiai |
| Kodas | Programavimas, klaidų paieška, architektūra | taip | duoti veikiantį, pilną kodą |
| Gyvai | Naujienos ir faktai su paieška internete | ne | ieškoti internete ir pridėti šaltinių nuorodas |
| Mokymasis | Aiškinimas žingsniais su patikros klausimu | taip | aiškinti žingsniais ir baigti vienu patikros klausimu |
| Tekstai | Tonas, trumpinimas, taisymas | taip | taisyti, trumpinti ar keisti toną nekeičiant faktų |
<!-- /rezimai -->

Kaip gerai tikri modeliai laikosi šių nurodymų, dar neišbandyta.

## 6. Versija su API raktais (neprivaloma, mokama)

**Ši dalis su tikrais raktais dar neišbandyta iki galo**, todėl kas nors gali neveikti. Taip pat
neišmatuota, ar trys modeliai kartu atsako geriau už vieną.

1. Uždarykite versijos be interneto juodą langą.
2. Dukart spustelėkite **`paleisti.bat`**. Pirmą kartą atsidaro puslapis **Nustatymai**.
3. API raktas – tai slaptažodis, kuriuo programa kreipiasi į modelį jūsų sąskaita. Tai **atskira
   mokama paslauga**: ChatGPT Plus, Claude Pro ar SuperGrok prenumerata jos neapima. Nuorodos į
   tiekėjų puslapius yra prie kiekvieno lauko.
4. Įklijuokite raktą ir spauskite **Tikrinti**. Puslapis paaiškins, ar raktas veikia, netinka, ar
   sąskaitoje nėra lėšų. Užtenka vieno rakto; su trimis Trijulė sujungia visus tris modelius.
5. Tame pačiame puslapyje nustatykite **mėnesio išlaidų ribą**.
6. Mygtukas **Išsami patikra** prie rakto išbando kiekvieną funkciją atskirai (kainuoja
   pinigus). Jei kas nors nepavyko, spauskite **Kopijuoti rezultatus** – raktų tame tekste nėra.
7. Spauskite **Į pokalbį**.

Neprivalomas **Mažas matavimas** puslapio apačioje paleidžia apie 20 užduočių; didžiausia kaina
parodoma prieš pradedant. Tiek užduočių per mažai, kad įrodytų, jog viena sistema geresnė už kitą.

Raktas įrašomas tik į failą `.env` jūsų kompiuteryje. **Niekam nesiųskite failo `.env` ir
nerašykite raktų į pokalbius.**

## Jei kas nors nepavyko

| Kas nutiko | Ką daryti |
|---|---|
| Juodas langas iškart užsidaro, naršyklė neatsidaro | Paleiskite dar kartą ir nufotografuokite tekstą |
| Juodas langas šmėsteli, o naršyklė atsidaro | Trijulė jau veikia kitame lange. Jei norite kitos versijos, uždarykite tą langą ir paleiskite iš naujo |
| „Nepavyko įdiegti reikalingų dalių“ | Patikrinkite interneto ryšį ir paleiskite dar kartą |
| Naršyklė neatsidarė | Patys atidarykite <http://127.0.0.1:3000> |

Kad sustabdytumėte Trijulę, uždarykite juodą langą.

## Kas išbandyta, o kas ne

Išbandyta:

- `claude/vertejo-matavimas` ZIP atsisiųstas, išskleistas ir paleistas **Linux** kompiuteryje; naršyklėje pereiti
  2–3 skyrių žingsniai, o 8 klausimai užduoti ir visiškai atjungus tinklą.
- **Windows Server** kompiuteryje (GitHub automatinė patikra) `paleisti-be-interneto.bat`
  paleidžia serverį ir sukuria žaidimą.
- 4 skyriaus atsakymus ir 5 skyriaus režimus su programa sutikrina automatinis testas.

**Neišbandyta:** namų Windows 10 ar 11 kompiuteryje (ZIP išskleidimas, įspėjimai, Node.js
diegimas, naršyklės atsidarymas), telefone, su tikra Ollama ir iki galo su tikrais API raktais.
