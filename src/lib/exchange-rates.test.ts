import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadExchangeRates, parseTcmbRates, TCMB_RATES_URL } from "./exchange-rates";

const now = new Date("2026-12-25T09:00:00Z");
const xml = `<Tarih_Date Tarih="24.12.2026"><Currency CurrencyCode="USD"><Unit>1</Unit><ForexBuying>51.4146</ForexBuying><ForexSelling>51.5072</ForexSelling></Currency><Currency CurrencyCode="EUR"><Unit>1</Unit><ForexBuying>54.9335</ForexBuying><ForexSelling>55.0325</ForexSelling></Currency></Tarih_Date>`;

test("TCMB rates keep the actual bulletin date and normalize currency units", () => {
  const result = parseTcmbRates(xml, now);
  assert.equal(result.date, "2026-12-24");
  assert.deepEqual(result.rates.map(rate => rate.code), ["USD", "EUR"]);
  assert.equal(result.rates[0].selling, 51.5072);
  assert.equal(parseTcmbRates(xml.replace("<Unit>1</Unit>", "<Unit>100</Unit>"), now).rates[0].buying, 0.514146);
});

test("missing, duplicate, invalid or unsafe XML never yields invented zero rates", () => {
  for (const bad of [xml.replace('CurrencyCode="EUR"', 'CurrencyCode="USD"'), xml.replace("51.4146", "0"), xml.replace("51.4146", "NaN"), xml.replace("24.12.2026", "26.12.2026"), xml.replace("24.12.2026", "31.02.2026"), "<broken>", `<!DOCTYPE x>${xml}`, `<!ENTITY x "a">${xml}`, "x".repeat(64_001)]) assert.throws(() => parseTcmbRates(bad, now));
});

test("exchange fetch is fixed-host, bounded and cached; failure does not break the dashboard", async () => {
  let requested = "";
  let options: RequestInit & { next?: { revalidate?: number | false } } = {};
  const fetcher = (async (url, init) => { requested = String(url); options = init ?? {}; return new Response(xml); }) as typeof fetch;
  assert.equal((await loadExchangeRates(fetcher, now))?.rates.length, 2);
  assert.equal(requested, TCMB_RATES_URL);
  assert.equal(options.next?.revalidate, 900);
  assert.equal(options.redirect, "error");
  assert.ok(options.signal);
  assert.equal(await loadExchangeRates((async () => new Response("unavailable", { status: 503 })) as typeof fetch, now), null);
});

test("completed meetings leave the dashboard without deleting history and still refresh the home routes", () => {
  const service = readFileSync("src/lib/manager-dashboard-service.ts", "utf8");
  assert.match(service, /status: "SCHEDULED", lead: activeLeadWhere\(\)/);
  assert.doesNotMatch(service, /status: "COMPLETED"/);
  const actions = readFileSync("src/app/appointments/actions.ts", "utf8");
  assert.match(actions, /status: "COMPLETED"/);
  assert.match(actions, /revalidatePath\("\/dashboard"\)/);
  assert.match(actions, /revalidatePath\("\/"\)/);
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.match(page, /<Suspense[\s\S]*<DashboardExchangeRates/);
});
