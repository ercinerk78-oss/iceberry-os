import { Prisma } from "@prisma/client";

export type MachineCostRecord = {
  id: string; kind: string; status: string; repairCost: { toString(): string } | string | null;
  currency: string; repairedAt: Date | null; closedAt: Date | null;
};

export function serviceCostYear(record: MachineCostRecord) {
  const date = record.repairedAt ?? record.closedAt;
  return date ? Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Europe/Istanbul" }).format(date)) : null;
}

export function annualMachineCosts(records: MachineCostRecord[], year: number) {
  const totals = new Map<string, { repair: Prisma.Decimal; maintenance: Prisma.Decimal }>();
  const seen = new Set<string>();
  let missing = 0, completed = 0;
  for (const record of records) {
    if (seen.has(record.id)) continue;
    seen.add(record.id);
    if (!["REPAIRED", "CLOSED"].includes(record.status) || serviceCostYear(record) !== year) continue;
    completed++;
    if (record.repairCost === null) { missing++; continue; }
    const amount = new Prisma.Decimal(record.repairCost.toString());
    const row = totals.get(record.currency) ?? { repair: new Prisma.Decimal(0), maintenance: new Prisma.Decimal(0) };
    if (record.kind === "MAINTENANCE") row.maintenance = row.maintenance.plus(amount);
    else row.repair = row.repair.plus(amount);
    totals.set(record.currency, row);
  }
  return { completed, missing, totals: [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, value]) => ({
    currency, repair: value.repair.toFixed(2), maintenance: value.maintenance.toFixed(2), total: value.repair.plus(value.maintenance).toFixed(2),
  })) };
}
