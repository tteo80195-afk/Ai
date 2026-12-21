// Records what each month has cost and enforces the monthly limit.
import path from "node:path";
import { createJsonStore } from "./store.js";

function monthKey(date) {
  return date.toISOString().slice(0, 7);
}

export function createLedger({ dataDir, limitUsd: initialLimit = null, now = () => new Date() }) {
  let limitUsd = initialLimit;
  const store = createJsonStore(path.join(dataDir, "ledger.json"), { months: {} });

  async function month() {
    const key = monthKey(now());
    const data = await store.read();
    const entry = data.months[key] ?? { usd: 0, requests: 0, unpricedCalls: 0 };
    return {
      month: key,
      spentUsd: entry.usd,
      requests: entry.requests,
      unpricedCalls: entry.unpricedCalls,
      limitUsd,
      remainingUsd: limitUsd === null ? null : Math.max(0, limitUsd - entry.usd),
      exhausted: limitUsd !== null && entry.usd >= limitUsd,
    };
  }

  // Adds the cost of one answered request. `unpricedCalls` counts model
  // calls whose price is unknown and therefore missing from `usd`.
  async function record({ usd, unpricedCalls = 0 }) {
    await store.update((data) => {
      const key = monthKey(now());
      const entry = (data.months[key] ??= { usd: 0, requests: 0, unpricedCalls: 0 });
      entry.usd += usd;
      entry.requests += 1;
      entry.unpricedCalls += unpricedCalls;
    });
    return month();
  }

  // Changes the monthly limit; null removes it.
  function setLimit(usd) {
    limitUsd = usd;
  }

  return { month, record, setLimit };
}
