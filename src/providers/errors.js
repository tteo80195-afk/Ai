// A failure worth showing to the user, already worded for them. `kind` says
// what went wrong in a form code can act on:
//   auth        the key is not accepted
//   funds       the key is fine but the account has no credit or quota left
//   permission  the key may not use this model
//   model       the model does not exist
//   rate        too many requests right now
//   provider    the provider is having trouble
//   network     the provider could not be reached
//   aborted     the request was cancelled
//   refused     the model declined to answer
//   other       anything else
export class ProviderError extends Error {
  constructor(message, kind = "other") {
    super(message);
    this.kind = kind;
  }
}

const FUNDS = /credit|quota|billing|balance|insufficient|payment|funds|purchase|spending limit/i;
const BAD_KEY = /incorrect api key|invalid api key|invalid x-api-key|invalid bearer|api key .*(invalid|not valid|revoked|expired)/i;

// Works out the kind from what an SDK error carries. Both SDKs expose the
// HTTP status; the wording and the error code differ per provider.
export function classify({ status, code, message = "", aborted = false, unreachable = false }) {
  if (aborted) return "aborted";
  if (unreachable) return "network";
  if (code === "insufficient_quota" || ([400, 402, 403, 429].includes(status) && FUNDS.test(message))) return "funds";
  if (status === 401 || code === "invalid_api_key" || BAD_KEY.test(message)) return "auth";
  if (status === 403) return "permission";
  if (status === 404) return "model";
  if (status === 429) return "rate";
  if (status >= 500) return "provider";
  return "other";
}

const LOST = /terminated|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|socket hang up|fetch failed|network|premature close|other side closed/i;

// For an error that did not come from the provider's API at all: a dropped
// connection surfaces as a bare runtime error, and so does a cancelled one.
export function describeOther(err) {
  if (err instanceof ProviderError) return err;
  const message = err?.message ?? String(err);
  if (err?.name === "AbortError" || /aborted/i.test(message)) return new ProviderError(wording("aborted", {}), "aborted");
  if (LOST.test(message) || LOST.test(err?.cause?.message ?? "") || LOST.test(err?.code ?? "")) {
    return new ProviderError(wording("network", {}), "network");
  }
  return new ProviderError(message);
}

// The sentence shown for each kind. `keyName` and `modelVar` are the names
// of the settings the user would change.
export function wording(kind, { keyName, modelVar, status, message }) {
  switch (kind) {
    case "auth":
      return `neteisingas API raktas (${keyName})`;
    case "funds":
      return "raktas tinkamas, bet paskyroje nėra lėšų arba išnaudotas limitas";
    case "permission":
      return "raktas neturi teisės naudoti šio modelio";
    case "model":
      return `modelis nerastas – patikrinkite ${modelVar}`;
    case "rate":
      return "viršytas užklausų dažnis, pabandykite po minutės";
    case "provider":
      return "tiekėjo serveriai šiuo metu neatsako";
    case "network":
      return "nepavyko pasiekti tiekėjo arba ryšys nutrūko";
    case "aborted":
      return "nutraukta";
    default:
      return `API klaida ${status ?? ""}: ${message}`;
  }
}
