# Trijulė

Vienas pokalbių AI, sujungiantis **ChatGPT**, **Claude** ir **Grok** stiprybes.
Į kiekvieną žinutę atsako visi trys modeliai, o jūs matote vieną bendrą atsakymą.

## Trys režimai

| Režimas | Kam skirtas | Atsakymą rašo | Juodraščius pateikia |
|---|---|---|---|
| **Paprastas** | kasdieniai klausimai, tekstai, idėjos | ChatGPT | Claude ir Grok |
| **Kodas** | programavimas, klaidų paieška | Claude | ChatGPT ir Grok |
| **Gyvai** | naujienos ir faktai su paieška internete | Grok | ChatGPT ir Claude |

Kiekvienam režimui vadovauja tas modelis, kuris toje srityje stipriausias.

## Kaip tai veikia

1. Du modeliai vienu metu parašo trumpus juodraščius, kiekvienas iš savo pusės
   (pvz., režime „Kodas“ ChatGPT siūlo savo sprendimą, o Grok ieško, kas suges).
2. Vadovaujantis modelis perskaito pokalbį ir abu juodraščius ir parašo galutinį atsakymą.
3. Puslapyje po atsakymu galima išskleisti „Kitų modelių juodraščiai“ ir pamatyti, ką siūlė kiti.

Jei kuris nors modelis neprijungtas, neatsako ar vėluoja, Trijulė atsako su likusiais.
Jei nepavyksta vadovaujančiam modeliui, jo vietą perima kitas.

## Ką dar moka puslapis

- **Pokalbių sąrašas** (mygtukas ☰): ankstesni pokalbiai saugomi jūsų naršyklėje, juos galima atidaryti ir ištrinti.
- **Kopijuoti** – nukopijuoja visą atsakymą arba atskirą kodo bloką.
- **Bandyti dar kartą** – tą patį klausimą užduoda iš naujo. Prieš tai galima perjungti režimą,
  pavyzdžiui, tą patį klausimą perklausti režimu „Gyvai“.
- Telefone puslapį galima pridėti į pradžios ekraną („Add to Home Screen“) – jis atsidarys kaip programėlė.

## Paleidimas

Reikia [Node.js](https://nodejs.org) 20.12 ar naujesnės versijos.

```bash
npm install
cp .env.example .env     # ir įrašykite į .env savo API raktus
npm start
```

Tada naršyklėje atidarykite <http://localhost:3000>.

### API raktai

| Modelis | Kintamasis | Kur gauti |
|---|---|---|
| ChatGPT | `OPENAI_API_KEY` | <https://platform.openai.com/api-keys> |
| Claude | `ANTHROPIC_API_KEY` | <https://platform.claude.com/settings/keys> |
| Grok | `XAI_API_KEY` | <https://console.x.ai> |

Svarbu žinoti:

- API raktai yra **atskira mokama paslauga**. ChatGPT Plus, Claude Pro ar SuperGrok
  prenumerata jų neapima – kiekvienoje platformoje reikia atskirai įsidėti kreditų.
- Viena žinutė – tai trys užklausos (po vieną kiekvienam modeliui), todėl ji kainuoja
  maždaug tris kartus daugiau nei vieno modelio atsakymas.
- Užtenka ir vieno rakto: tada atsako tik tas modelis.

## Nustatymai

Visi nustatymai – `.env` faile (žr. `.env.example`).

| Kintamasis | Numatyta | Paskirtis |
|---|---|---|
| `OPENAI_MODEL` | `gpt-6.2-astra` | ChatGPT modelis |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Claude modelis |
| `XAI_MODEL` | `grok-4.7` | Grok modelis |
| `PORT` | `3000` | serverio prievadas |
| `HOST` | `127.0.0.1` | adresas; `0.0.0.0` – pasiekiamas iš tinklo |
| `ACCESS_PASSWORD` | – | slaptažodis, kurio paprašys puslapis |

Serveris pagal nutylėjimą pasiekiamas tik iš jūsų kompiuterio.

## Naudojimas iš telefono ar kito kompiuterio

Kad Trijulė būtų pasiekiama ne tik iš to kompiuterio, kuriame paleista, ją reikia įkelti į
Node.js programas talpinančią paslaugą. Nustatymai visur tie patys:

| Nustatymas | Reikšmė |
|---|---|
| Diegimo komanda (build) | `npm ci --omit=dev` |
| Paleidimo komanda (start) | `npm start` |
| Aplinkos kintamieji | `HOST=0.0.0.0`, `ACCESS_PASSWORD`, API raktai |

Aplanke yra ir `Dockerfile`, jei paslauga priima Docker konteinerius
(`docker build -t trijule . && docker run -p 3000:3000 --env-file .env trijule`).

Saugumas:

- Kai `HOST` nėra `127.0.0.1`, serveris **nepasileis be `ACCESS_PASSWORD`** – kitaip bet kas,
  radęs adresą, galėtų leisti jūsų API kreditus. Pasirinkite ilgą slaptažodį.
- Naudokite HTTPS adresą (talpinimo paslaugos jį paprastai duoda pačios), kad slaptažodis
  nekeliautų atviru tekstu.
- API raktus veskite tik į paslaugos aplinkos kintamuosius, ne į kodą.

Claude užklausose įjungtas `fallbacks: "default"`: jei pagrindinis Claude modelis
atsisako atsakyti, Anthropic toje pačioje užklausoje pabando kitą Claude modelį.

Darbų planas ir būsena – [docs/PLANAS.md](docs/PLANAS.md).

## Kodo struktūra

```
server.js               HTTP serveris: puslapis, /api/config, /api/chat (srautas)
src/modes.js            trys režimai ir modelių nurodymai
src/fusion.js           juodraščiai lygiagrečiai → galutinis atsakymas
src/providers/          Claude (Anthropic SDK), ChatGPT ir Grok (OpenAI SDK, Responses API)
public/                 pokalbio puslapis
Dockerfile              konteineris talpinimui
test/                   testai su vietiniu API pakaitalu (raktų nereikia)
```

Testai: `npm test`.
