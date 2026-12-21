# Pirmas paleidimas Windows kompiuteryje

Šis lapas skirtas tam, kas Trijulę paleidžia pirmą kartą ir nenaudoja komandinės eilutės.
Visas kelias – apie 15 minučių, iš jų didžioji dalis – raktų gavimas tiekėjų puslapiuose.

## 1. Atsisiųskite

1. Atidarykite <https://github.com/tteo80195-afk/Ai>.
2. Spauskite žalią mygtuką **Code**, tada **Download ZIP**.
3. Atsisiųstą failą išskleiskite (dešinysis pelės mygtukas → „Extract All…“) į vietą, kurią
   prisiminsite, pavyzdžiui, į „Dokumentus“. Iš neišskleisto ZIP programa neveiks.

## 2. Paleiskite

Išskleistame aplanke dukart spustelėkite **`paleisti.bat`**.

- Windows gali parodyti įspėjimą, nes failas atsisiųstas iš interneto. Lange „Windows protected
  your PC“ spauskite **More info**, tada **Run anyway**; lange „Open File – Security Warning“ – **Run**.
- Jei kompiuteryje nėra programos Node.js, langas tai pasakys ir atidarys <https://nodejs.org>.
  Atsisiųskite versiją, pažymėtą **LTS**, įdiekite (visur „Next“) ir `paleisti.bat` paleiskite dar kartą.
- Pirmą kartą kelias minutes diegiamos reikalingos dalys. Vėliau paleidimas trunka kelias sekundes.
- Atsidaro juodas langas ir naršyklė. **Juodo lango neuždarykite** – kol jis atidarytas, Trijulė veikia.

## 3. Įveskite raktus

Pirmą kartą naršyklėje atsidaro puslapis **Nustatymai**.

API raktas – tai slaptažodis, kuriuo programa kreipiasi į modelį jūsų sąskaita. Tai **atskira
mokama paslauga**: ChatGPT Plus, Claude Pro ar SuperGrok prenumerata jos neapima. Kiekvieno tiekėjo
puslapyje reikia susikurti raktą ir įsidėti šiek tiek lėšų; nuorodos yra prie kiekvieno lauko.

1. Įklijuokite raktą į lauką ir spauskite **Tikrinti**.
2. Perskaitykite atsakymą:
   - **Veikia** – viskas gerai, raktas išsaugotas.
   - **Raktas netinka** – nukopijuotas ne visas raktas arba jis ištrintas. Neišsaugotas.
   - **Nėra lėšų** – raktas geras, bet sąskaita tuščia. Išsaugotas; pradės veikti papildžius.
3. Pakartokite su kitais raktais. Užtenka vieno; su trimis Trijulė sujungia visus tris modelius.

Raktas įrašomas tik į failą `.env` jūsų kompiuteryje. Puslapyje jis daugiau neberodomas.
**Niekam nesiųskite failo `.env` ir nerašykite raktų į pokalbius.**

Tame pačiame puslapyje nustatykite **mėnesio išlaidų ribą** – tai apsauga nuo netikėtų sąskaitų.

## 4. Patikrinkite, ar viskas veikia

Prie kiekvieno įvesto rakto yra mygtukas **Išsami patikra**. Ji atskirai išbando modelius,
nuotraukas, PDF, paiešką internete ir kodo vykdymą; kainuoja kelis centus.

Ši programa su tikrais raktais dar nebuvo paleista, todėl **pirmą kartą kas nors gali neveikti**.
Jei taip nutiks, spauskite **Kopijuoti rezultatus** ir nusiųskite juos tam, kas prižiūri programą –
raktų tame tekste nėra.

## 5. Naudokitės

Spauskite **Į pokalbį**.

- Viršuje – režimas (**Paprastas**, **Kodas**, **Gyvai**) ir gylis (**Auto**, Greitas, Įprastas, Gilus).
  Palikite „Auto“: paprastiems klausimams jis parinks pigų kelią, sunkiems – gilų.
- Gilus kelias naudoja stipriausius modelius ir kainuoja kelis kartus daugiau. Kaina rodoma po
  kiekvienu atsakymu, mėnesio išlaidos – puslapio apačioje.
- Sąvaržėle galima prisegti nuotrauką, PDF ar tekstinį failą.
- ☰ → **Atmintis** – ką Trijulė apie jus įsiminė; viską galima ištrinti.

## 6. Mažas matavimas (neprivaloma)

Nustatymų puslapio apačioje – mygtukas **Mažas matavimas**. Jis paleidžia 20 užduočių per
kiekvieną modelį atskirai ir per Trijulę (įprastu gyliu, kasdieniais modeliais), tada parodo, kas
atsakė teisingiau, greičiau ir pigiau.

- Prieš pradedant parodoma didžiausia galima kaina. Riba – 3 USD arba tiek, kiek liko iš mėnesio
  ribos, jei liko mažiau. Eigoje rodoma, keliems uždaviniams ribos užteks.
- Trunka apie 10–30 minučių; langą galima palikti atidarytą.
- **20 užduočių negali įrodyti, kad viena sistema geresnė už kitą** – ataskaita tai ir parašo.
  Šis bandymas parodo, ar viskas veikia ir kiek kainuoja.

## Jei kas nors nepavyko

| Kas nutiko | Ką daryti |
|---|---|
| Juodas langas iškart užsidaro | Paleiskite dar kartą ir nufotografuokite tekstą; greičiausiai neįdiegta Node.js |
| „Nepavyko įdiegti reikalingų dalių“ | Patikrinkite interneto ryšį ir paleiskite dar kartą |
| Naršyklė neatsidarė | Patys atidarykite <http://127.0.0.1:3000> |
| „Prievadas 3000 užimtas“ | Trijulė jau veikia kitame lange – naudokite tą naršyklės kortelę |
| Atsakymo vietoje – klaida | Nustatymuose paleiskite „Išsamią patikrą“ ir nukopijuokite rezultatus |

Kad sustabdytumėte Trijulę, uždarykite juodą langą. Pokalbiai lieka naršyklėje, o atmintis,
įkelti failai ir išlaidų žurnalas – aplanke `data`.
