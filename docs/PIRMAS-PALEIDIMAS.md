# Pirmas paleidimas Windows kompiuteryje

Šis lapas skirtas tam, kas Trijulę paleidžia pirmą kartą ir nenaudoja komandinės eilutės.
Trumpiausia instrukcija yra faile **SKAITYK-MANE** programos aplanke; čia – tas pats ir
patikrinimo klausimai.

**Galutinė versija** veikia šiame kompiuteryje: nemokama, be API raktų, internetas reikalingas
tik įdiegimui ir naujoms jūsų projektų versijoms parsisiųsti.

## 1. Atsisiųskite

1. Naršyklėje atidarykite <https://github.com/tteo80195-afk/Ai/archive/refs/heads/claude/galutine.zip>.
   Atsisiųs failas **Ai-claude-galutine.zip**.
2. Aplanke „Atsisiuntimai“ spustelėkite jį dešiniuoju pelės mygtuku ir pasirinkite
   **Extract All…** („Išskleisti viską“). Iš neišskleisto ZIP programa neveiks.
3. Atidarykite išskleistą aplanką **Ai-claude-galutine**. Jei jame yra dar vienas toks pat aplankas,
   atidarykite ir jį – reikia to, kuriame matyti failas `PALEISTI`.

## 2. Įdiekite ir paleiskite

1. Įdiekite nemokamas programas: **Node.js** (<https://nodejs.org>, versija, pažymėta **LTS**) ir
   **Ollama** (<https://ollama.com/download>). Dalimi **Mano projektai** naudositės – dar ir
   **Git** (<https://git-scm.com/download/win>).
2. Dukart spustelėkite **`PALEISTI.bat`**. Jei Windows nerodo galūnės `.bat`, failas vadinasi
   tiesiog `PALEISTI`.

- **Pirmą kartą reikia interneto:** parsiunčiamos programos dalys ir vietinis modelis
  `qwen2.5-coder:7b` (apie 5 GB). Vėliau interneto nebereikia.
- Windows gali parodyti įspėjimą, nes failas atsisiųstas iš interneto. Lange „Windows protected
  your PC“ spauskite **More info**, tada **Run anyway**; lange „Open File – Security Warning“ – **Run**.
- Atsidaro juodas langas ir naršyklė. **Juodo lango neuždarykite** – kol jis atidarytas, Trijulė veikia.

Naršyklėje matysite keturias korteles: **Skaičiuotuvas**, **Pokalbis**, **Kurti** ir
**Mano projektai**.

## 3. Kas veikia be modelio

**Skaičiuotuvas.** Kortelėje **Skaičiuotuvas** arba kortelėje **Pokalbis** parašykite skaičiavimo
klausimą ir spauskite Enter. Pokalbyje atsakymą rasite po užrašu „Skaičiuotuvas“. Jis skaičiuoja
kortų, kauliukų, loterijos ir bandymų tikimybes, variantus, didelius skaičius, lygtis ir
procentus. Kai klausimo nesupranta, tai pasako, o ne spėja.

**Kas be modelio neveikia.** Kortelė **Kurti** ir kitokie pokalbio klausimai. Į, pvz., „Labas“,
pamatysite klaidą „vietinis modelis nepasiekiamas – ar paleista programa „Ollama“?“, o lango
viršuje parašyta, ko trūksta.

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

## Visa patikra jūsų kompiuteryje

Dukart spustelėkite **`PATIKRINTI-VISKA.bat`**. Ji paleidžia programos testus, patikrina, ar
modelis telpa vaizdo plokštėje, išmatuoja vertėją (50 klausimų), paprašo modelio sukurti 8
programas ir jas išbando, o galiausiai patikrina projektą Nakties-siutas. Tai gali trukti apie
valandą. Tada atsiųskite failą **PATIKROS-REZULTATAS** iš to paties aplanko.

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

## 6. Senoji versija su API raktais (neprivaloma, mokama)

Galutinei versijai jos nereikia. Ji palikta aplanke `kita`.

**Ši dalis su tikrais raktais dar neišbandyta iki galo**, todėl kas nors gali neveikti. Taip pat
neišmatuota, ar trys modeliai kartu atsako geriau už vieną.

1. Uždarykite galutinės versijos juodą langą.
2. Dukart spustelėkite **`kita\paleisti.bat`**. Pirmą kartą atsidaro puslapis **Nustatymai**.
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
nerašykite raktų į pokalbius.** Toje pačioje `kita` dalyje yra ir žaidimų dirbtuvė
(`kita\paleisti-be-interneto.bat`).

Penki žaidimai: Žodžių aiškinimas, Atminties kortos, Dvidešimt vienas, Ruletė, Vaisių automatas.
Pasirinkite žaidimą, pakeiskite nustatymus ir spauskite **Atsisiųsti žaidimą** – gausite vieną
HTML failą, veikiantį be interneto.

## Jei kas nors nepavyko

| Kas nutiko | Ką daryti |
|---|---|
| Juodas langas iškart užsidaro, naršyklė neatsidaro | Paleiskite dar kartą ir nufotografuokite tekstą |
| Juodas langas šmėsteli, o naršyklė atsidaro | Trijulė jau veikia kitame lange. Tai nieko blogo |
| „Nepavyko parsiųsti programos dalių“ | Patikrinkite interneto ryšį ir paleiskite dar kartą |
| Naršyklė neatsidarė | Patys atidarykite <http://127.0.0.1:3000> |

Kad sustabdytumėte Trijulę, uždarykite juodą langą.

## Kas išbandyta, o kas ne

Surašyta faile [GALUTINE.md](GALUTINE.md). Trumpai: namų Windows 10 ar 11 kompiuteryje su
vaizdo plokšte galutinė versija **dar neišbandyta** – tam ir yra `PATIKRINTI-VISKA.bat`.
