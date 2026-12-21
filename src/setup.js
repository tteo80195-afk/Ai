// First-run setup, for someone who never opens a terminal: enter API keys,
// check them, set the monthly limit. Reachable only from the computer the
// server runs on (the server enforces that; see isLocalRequest).
//
// A key that is entered is written to the local .env file and to the
// running server's settings. It is never sent back to the browser and never
// written to a log: replies carry only whether a key is set, and error text
// from a provider is scrubbed of anything key-like before it is returned.
import { costOfCall } from "./cost.js";
import { updateEnvFile } from "./envfile.js";
import { createProviders } from "./pipeline.js";

export const KEY_SETTINGS = {
  chatgpt: {
    label: "ChatGPT",
    company: "OpenAI",
    variable: "OPENAI_API_KEY",
    keysUrl: "https://platform.openai.com/api-keys",
    billingUrl: "https://platform.openai.com/settings/organization/billing/overview",
  },
  claude: {
    label: "Claude",
    company: "Anthropic",
    variable: "ANTHROPIC_API_KEY",
    keysUrl: "https://platform.claude.com/settings/keys",
    billingUrl: "https://platform.claude.com/settings/billing",
  },
  grok: {
    label: "Grok",
    company: "xAI",
    variable: "XAI_API_KEY",
    keysUrl: "https://console.x.ai",
    billingUrl: "https://console.x.ai",
  },
};

// Printable, no spaces, quotes or characters that mean something in .env.
const KEY_SHAPE = /^[A-Za-z0-9._\-+/=:~]{10,400}$/;


// Removes the key itself, and anything shaped like a key, from text that is
// about to leave the server.
export function scrub(text, secrets = []) {
  let clean = String(text);
  for (const secret of secrets) if (secret) clean = clean.split(secret).join("•••");
  return clean.replace(/\b(sk|xai|rk|pk)-[A-Za-z0-9_\-]{6,}/g, "•••").slice(0, 300);
}

function explain(kind, { setting, model, saved, detail }) {
  const kept = saved ? "Raktas išsaugotas." : "Raktas neišsaugotas.";
  switch (kind) {
    case "ok":
      return `Veikia: ${setting.company} priėmė raktą ir modelis ${model} atsakė. ${saved ? "Raktas išsaugotas." : ""}`.trim();
    case "auth":
      return `Raktas netinka: ${setting.company} jo nepriima. Patikrinkite, ar nukopijavote visą raktą be tarpų ir ar jis nebuvo ištrintas tiekėjo puslapyje. ${kept}`;
    case "funds":
      return `Raktas tinkamas, bet ${setting.company} paskyroje nėra lėšų arba išnaudotas limitas. Papildykite sąskaitą tiekėjo puslapyje – po to raktas pradės veikti. ${kept}`;
    case "permission":
      return `Raktas tinkamas, bet jam neleidžiama naudoti modelio ${model}. Tiekėjo puslapyje patikrinkite rakto teises. ${kept}`;
    case "model":
      return `Raktas priimtas, bet modelis ${model} nerastas. Gali būti, kad jo pavadinimas pasikeitė. ${kept}`;
    case "rate":
      return `Raktas tinkamas, bet šiuo metu viršytas užklausų dažnis. Pabandykite po minutės. ${kept}`;
    case "network":
      return `Nepavyko pasiekti ${setting.company}, todėl raktas nepatikrintas. Patikrinkite interneto ryšį ir spauskite „Tikrinti“ dar kartą. ${kept}`;
    case "provider":
      return `${setting.company} serveriai šiuo metu neatsako, todėl raktas nepatikrintas. Pabandykite vėliau. ${kept}`;
    default:
      return `Rakto ${setting.company} neatmetė, bet bandomoji užklausa nepavyko: ${detail} Paleiskite „Išsamią patikrą“ ir nukopijuokite jos rezultatus tam, kas prižiūri programą. ${kept}`;
  }
}

export function createSetup({ env, envFile, prices, ledger, onChange }) {
  // Edits to .env are applied one at a time, so that two keys saved at the
  // same moment do not overwrite each other.
  let writing = Promise.resolve();
  const writeEnv = (changes) => {
    const result = writing.then(() => updateEnvFile(envFile, changes));
    writing = result.catch(() => {});
    return result;
  };

  // One small real request: the only way to learn both that the key is
  // accepted and that the account can pay.
  async function probe(id, key) {
    const setting = KEY_SETTINGS[id];
    const provider = createProviders({ ...env, [setting.variable]: key })[id];
    const model = provider.models.fast;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const result = await provider.run({
        system: "Reply with the single word OK.",
        messages: [{ role: "user", content: "OK?" }],
        effort: "low",
        tier: "fast",
        maxOutputTokens: 2000,
        signal: controller.signal,
      });
      const usd = costOfCall(prices, { providerId: id, model: result.model, usage: result.usage });
      await ledger.record({ usd: usd ?? 0, unpricedCalls: usd === null ? 1 : 0 });
      return { kind: "ok", model };
    } catch (err) {
      const kind = err.kind === "aborted" ? "network" : (err.kind ?? "other");
      return { kind, model, detail: scrub(err.message, [key]) };
    } finally {
      clearTimeout(timer);
    }
  }

  function status() {
    return {
      keys: Object.fromEntries(
        Object.entries(KEY_SETTINGS).map(([id, { label, company, keysUrl, billingUrl }]) => [
          id,
          { label, company, keysUrl, billingUrl, set: Boolean(env[KEY_SETTINGS[id].variable]) },
        ]),
      ),
      budgetUsd: Number(env.MONTHLY_BUDGET_USD) > 0 ? Number(env.MONTHLY_BUDGET_USD) : null,
    };
  }

  // Checks a newly entered key and keeps it if the provider recognises it.
  async function saveKey(id, key) {
    const setting = KEY_SETTINGS[id];
    if (!setting) return { status: "invalid", saved: false, message: "Nežinomas tiekėjas." };
    if (typeof key !== "string" || !KEY_SHAPE.test(key.trim())) {
      return { status: "invalid", saved: false, message: "Tai nepanašu į API raktą: jame neturi būti tarpų, kabučių ar naujų eilučių. Nukopijuokite jį iš tiekėjo puslapio dar kartą." };
    }
    const value = key.trim();
    const result = await probe(id, value);
    // Kept unless the provider rejected the key itself. A check that failed
    // for another reason (no connection, a request the provider did not
    // like) says nothing against the key, and without a saved key the fuller
    // check that would explain the failure could not be run.
    const saved = result.kind !== "auth";
    if (saved) {
      await writeEnv({ [setting.variable]: value });
      env[setting.variable] = value;
      onChange();
    }
    return { status: result.kind, saved, message: explain(result.kind, { setting, saved, ...result }) };
  }

  // Checks the key that is already saved.
  async function checkKey(id) {
    const setting = KEY_SETTINGS[id];
    if (!setting || !env[setting.variable]) return { status: "missing", saved: false, message: "Raktas neįvestas." };
    const result = await probe(id, env[setting.variable]);
    return { status: result.kind, saved: true, message: explain(result.kind, { setting, saved: true, ...result }).replace(/ Raktas išsaugotas\.$/, "") };
  }

  async function removeKey(id) {
    const setting = KEY_SETTINGS[id];
    if (!setting) return;
    await writeEnv({ [setting.variable]: null });
    delete env[setting.variable];
    onChange();
  }

  async function setBudget(usd) {
    const limit = Number.isFinite(usd) && usd > 0 ? Math.round(usd * 100) / 100 : null;
    await writeEnv({ MONTHLY_BUDGET_USD: limit === null ? null : String(limit) });
    if (limit === null) delete env.MONTHLY_BUDGET_USD;
    else env.MONTHLY_BUDGET_USD = String(limit);
    ledger.setLimit(limit);
  }

  return { status, saveKey, checkKey, removeKey, setBudget };
}
