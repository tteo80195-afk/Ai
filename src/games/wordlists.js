// Built-in words for the word-explaining game: everyday things that can be
// described without saying the word itself.
export const WORDS = {
  lt: `obuolys duona pienas sūris kiaušinis medus arbata kava sriuba blynas ledai šokoladas agurkas pomidoras bulvė morka svogūnas česnakas braškė vyšnia
šuo katė arklys karvė avis ožka kiaulė višta antis žąsis gandras varna zylė pelėda lapė vilkas lokys kiškis ežys voverė
namas stogas langas durys raktas kėdė stalas lova spinta veidrodis laikrodis lempa žvakė puodas keptuvė šaukštas šakutė peilis lėkštė puodelis
mokykla mokytojas sąsiuvinis pieštukas kuprinė lenta biblioteka knyga laikraštis laiškas pašto ženklas telefonas kompiuteris klaviatūra ekranas kamera radijas televizorius ausinės internetas
automobilis autobusas traukinys lėktuvas laivas dviratis motociklas traktorius tiltas kelias šviesoforas stotis oro uostas bilietas lagaminas žemėlapis kompasas palapinė laužas kuprinė
saulė mėnulis žvaigždė debesis lietus sniegas vėjas perkūnija vaivorykštė rūkas ežeras upė jūra miškas kalnas pieva sala krioklys smėlis akmuo
gydytojas kepėjas ūkininkas vairuotojas siuvėjas dailininkas muzikantas aktorius žvejys gaisrininkas policininkas pardavėjas statybininkas virėjas pilotas
krepšinis futbolas plaukimas slidinėjimas šachmatai šokis daina gitara būgnas smuikas teatras kinas muziejus paroda cirkas
šypsena miegas sapnas juokas baimė džiaugsmas draugystė atostogos gimtadienis dovana vestuvės kelionė staigmena paslaptis tyla`,
  en: `apple bread milk cheese egg honey tea coffee soup pancake ice cream chocolate cucumber tomato potato carrot onion garlic strawberry cherry
dog cat horse cow sheep goat pig hen duck goose stork crow owl fox wolf bear hare hedgehog squirrel dolphin
house roof window door key chair table bed wardrobe mirror clock lamp candle pot frying pan spoon fork knife plate cup
school teacher notebook pencil backpack blackboard library book newspaper letter stamp telephone computer keyboard screen camera radio television headphones internet
car bus train aeroplane ship bicycle motorbike tractor bridge road traffic light station airport ticket suitcase map compass tent campfire lighthouse
sun moon star cloud rain snow wind thunderstorm rainbow fog lake river sea forest mountain meadow island waterfall sand stone
doctor baker farmer driver tailor painter musician actor fisherman firefighter police officer shopkeeper builder cook pilot
basketball football swimming skiing chess dance song guitar drum violin theatre cinema museum exhibition circus
smile sleep dream laughter fear joy friendship holiday birthday present wedding journey surprise secret silence`,
};

// Lines hold several words; a word of more than one part is kept whole only
// in the English list, where such pairs are marked below.
const PAIRS = ["ice cream", "frying pan", "traffic light", "police officer", "pašto ženklas", "oro uostas"];

export function wordList(lang) {
  let text = WORDS[lang] ?? WORDS.lt;
  for (const pair of PAIRS) text = text.replaceAll(pair, pair.replace(" ", "_"));
  return [...new Set(text.split(/\s+/).filter(Boolean).map((word) => word.replace("_", " ")))];
}
