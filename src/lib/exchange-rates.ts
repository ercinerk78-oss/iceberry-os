import { XMLParser, XMLValidator } from "fast-xml-parser";
import { z } from "zod";
import { reportError } from "./error-reporting";
import { todayInAppointmentTimeZone } from "./appointments";

export const TCMB_RATES_URL = "https://www.tcmb.gov.tr/kurlar/today.xml";
const currencySchema = z.object({ "@_CurrencyCode": z.string(), Unit: z.string(), ForexBuying: z.string(), ForexSelling: z.string() });
const bulletinSchema = z.object({ Tarih_Date: z.object({ "@_Tarih": z.string(), Currency: z.array(currencySchema) }) });
export type ExchangeRates = { date: string; rates: { code: "USD" | "EUR"; buying: number; selling: number }[] };

export function parseTcmbRates(xml: string, now = new Date()): ExchangeRates {
  if (xml.length > 64_000 || /<!\s*(DOCTYPE|ENTITY)\b/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error("Invalid TCMB XML");
  const parsed: unknown = new XMLParser({ ignoreAttributes: false, parseTagValue: false, processEntities: false, isArray: name => name === "Currency" }).parse(xml);
  const bulletin = bulletinSchema.parse(parsed).Tarih_Date;
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(bulletin["@_Tarih"]);
  if (!match) throw new Error("Invalid TCMB date");
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  const validatedDate = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(validatedDate.getTime()) || validatedDate.toISOString().slice(0, 10) !== date || date > todayInAppointmentTimeZone(now)) throw new Error("Invalid TCMB bulletin date");
  const rates = (["USD", "EUR"] as const).map(code => {
    const rows = bulletin.Currency.filter(row => row["@_CurrencyCode"] === code);
    if (rows.length !== 1) throw new Error("Missing or duplicate TCMB currency");
    const row = rows[0];
    const unit = Number(row.Unit);
    const buying = Number(row.ForexBuying) / unit;
    const selling = Number(row.ForexSelling) / unit;
    if (![unit, buying, selling].every(value => Number.isFinite(value) && value > 0)) throw new Error("Invalid TCMB rate");
    return { code, buying, selling };
  });
  return { date, rates };
}

export async function loadExchangeRates(fetcher: typeof fetch = fetch, now = new Date()): Promise<ExchangeRates | null> {
  try {
    const response = await fetcher(TCMB_RATES_URL, { next: { revalidate: 900 }, signal: AbortSignal.timeout(2500), redirect: "error" });
    if (!response.ok) throw new Error(`TCMB HTTP ${response.status}`);
    return parseTcmbRates(await response.text(), now);
  } catch (error) {
    reportError("DASHBOARD_EXCHANGE_RATES_UNAVAILABLE", error);
    return null;
  }
}
