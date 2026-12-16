import ExcelJS from 'exceljs';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

// One-time migration fixture generation. The workbook itself is never modified.
const book = new ExcelJS.Workbook();
await book.xlsx.readFile(process.argv[2]);
assert.equal(book.worksheets.length, 2);
const [agenda, monthly] = book.worksheets;
assert.equal(agenda.rowCount, 36);
assert.equal(monthly.rowCount, 13);
const priorities = { 'Düşük': 'LOW', 'Orta': 'MEDIUM', 'Yüksek': 'HIGH', 'Çok yüksek': 'CRITICAL' };
const records = [];
const text = cell => {
  assert.equal(typeof cell.value, 'string');
  return cell.value;
};
for (let r = 2; r <= 36; r++) {
  const row = agenda.getRow(r);
  const date = row.getCell(1).value;
  assert.ok(date instanceof Date);
  assert.equal(date.getUTCFullYear(), 2027);
  const priority = priorities[text(row.getCell(8))];
  assert.ok(priority);
  records.push({ id: `marketing-2027-event-${r}`, year: 2027, month: date.getUTCMonth() + 1, kind: 'EVENT', date: date.toISOString().slice(0, 10), title: text(row.getCell(3)), category: text(row.getCell(4)), featuredProduct: text(row.getCell(5)), campaignIdea: text(row.getCell(6)), notes: text(row.getCell(7)), priority, season: '', sourceKey: `iceberry-marketing-2027:event:${r}` });
}
for (let r = 2; r <= 13; r++) {
  const row = monthly.getRow(r);
  records.push({ id: `marketing-2027-month-${r-1}`, year: 2027, month: r - 1, kind: 'MONTHLY', date: null, title: text(row.getCell(1)), category: '', featuredProduct: text(row.getCell(3)), campaignIdea: text(row.getCell(4)), notes: text(row.getCell(5)), priority: 'MEDIUM', season: text(row.getCell(2)), sourceKey: `iceberry-marketing-2027:monthly:${r-1}` });
}
const quote = value => value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${value.replaceAll("'", "''")}'`;
const columns = Object.keys(records[0]);
const sql = `CREATE TABLE "MarketingPlanEntry" (
  "id" TEXT NOT NULL, "year" INTEGER NOT NULL, "month" INTEGER NOT NULL,
  "kind" TEXT NOT NULL, "date" DATE, "title" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT '', "featuredProduct" TEXT NOT NULL DEFAULT '',
  "campaignIdea" TEXT NOT NULL DEFAULT '', "notes" TEXT NOT NULL DEFAULT '',
  "priority" TEXT NOT NULL DEFAULT 'MEDIUM', "season" TEXT NOT NULL DEFAULT '',
  "sourceKey" TEXT, "version" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketingPlanEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketingPlanEntry_month_check" CHECK ("month" BETWEEN 1 AND 12),
  CONSTRAINT "MarketingPlanEntry_kind_check" CHECK ("kind" IN ('EVENT','MONTHLY')),
  CONSTRAINT "MarketingPlanEntry_date_check" CHECK (("kind" = 'EVENT' AND "date" IS NOT NULL AND EXTRACT(YEAR FROM "date") = "year" AND EXTRACT(MONTH FROM "date") = "month") OR ("kind" = 'MONTHLY' AND "date" IS NULL))
);
CREATE UNIQUE INDEX "MarketingPlanEntry_sourceKey_key" ON "MarketingPlanEntry"("sourceKey");
CREATE INDEX "MarketingPlanEntry_year_month_kind_idx" ON "MarketingPlanEntry"("year", "month", "kind");
INSERT INTO "MarketingPlanEntry" (${columns.map(c=>`"${c}"`).join(',')}) VALUES
${records.map(row=>'('+columns.map(c=>quote(row[c])).join(',')+')').join(',\n')};
`;
await fs.writeFile('prisma/migrations/20261216150000_marketing_plan/migration.sql', sql);
console.log(JSON.stringify({ sheets: book.worksheets.map(s=>s.name), events: records.filter(r=>r.kind==='EVENT').length, monthly: records.filter(r=>r.kind==='MONTHLY').length, formulas: book.worksheets.flatMap(s=>s.getSheetValues().flat(2)).filter(v=>v?.formula).length }));
