import { Prisma } from "@prisma/client";

export const HEALTH_V4_VERSION = "4.3.0-latest-approved-physical";
export const HEALTH_SUPPLY_TARGET = 27;
export function healthPeriod(value: string, now = new Date(), allowTrial = false) {
  if (value === "2026-11" && allowTrial) {
    const start = new Date("2026-11-01T00:00:00+03:00");
    const end = new Date("2026-12-01T00:00:00+03:00");
    return { year: 2026, month: 11, start, end, asOf: new Date(now), activityEnd: new Date(Math.max(start.getTime(), Math.min(now.getTime(), end.getTime()))), complete: now >= end, trial: true, historicalTrial: true };
  }
  if (!/^20\d{2}-(01|03|05|07|09|11)$/.test(value)) throw new Error("İki aylık dönem için Ocak, Mart, Mayıs, Temmuz, Eylül veya Kasım seçin.");
  const [year, month] = value.split("-").map(Number);
  if (year < 2027) throw new Error("İki aylık değerlendirme Ocak 2027 itibarıyla başlar.");
  const start = new Date(Date.UTC(year, month - 1, 1, -3));
  const end = new Date(Date.UTC(year, month + 1, 1, -3));
  if (start > now && !allowTrial) throw new Error("Değerlendirme dönemi henüz başlamadı.");
  return { year, month, start, end, asOf: new Date(now), activityEnd: new Date(Math.max(start.getTime(), Math.min(now.getTime(), end.getTime()))), complete: now >= end, trial: start > now, historicalTrial: false };
}

export function bimonthlyRevenueHealth(rows: { id: string; month: number; grossRevenue: number; targetRevenue: number | null; currency: string }[], firstMonth: number) {
  const ids = rows.map(row => row.id);
  if (rows.length !== 2 || ![firstMonth, firstMonth + 1].every(month => rows.filter(row => row.month === month).length === 1)) return healthResult("REVENUE", "WAITING_DATA", "Dönemin iki ayı için ayrı ayrı onaylı ciro gerekiyor.", null, {}, ids);
  if (new Set(rows.map(row => row.currency)).size !== 1 || rows.some(row => !Number.isFinite(row.grossRevenue) || row.grossRevenue < 0)) return healthResult("REVENUE", "WAITING_VERIFICATION", "Dönem ciroları ve para birimleri doğrulanmalıdır.", null, {}, ids);
  if (rows.some(row => row.targetRevenue == null || !Number.isFinite(row.targetRevenue) || row.targetRevenue <= 0)) return healthResult("REVENUE", "WAITING_DATA", "Her iki ay için pozitif ciro hedefi gerekiyor.", null, {}, ids);
  const grossRevenue = rows.reduce((sum, row) => sum.plus(row.grossRevenue), new Prisma.Decimal(0));
  const targetRevenue = rows.reduce((sum, row) => sum.plus(row.targetRevenue!), new Prisma.Decimal(0));
  return healthResult("REVENUE", "CALCULATED", "İki ayın toplam gerçekleşen cirosu toplam hedefe bölündü.", ratioScore(grossRevenue, targetRevenue), { grossRevenue: grossRevenue.toString(), targetRevenue: targetRevenue.toString(), currency: rows[0].currency }, ids);
}
export const HEALTH_CRITERIA = {
  REVENUE: ["Hedef / Ciro", 15], FINANCE: ["Finansal Yükümlülükler", 15],
  PHYSICAL_AUDIT: ["Fiziki Denetim", 15], PORTAL: ["Portal Denetimi", 8],
  GOOGLE: ["Google Yorumları", 10], SUPPLY: ["Tedarik Uyumu", 8],
  DELIVERY: ["Paket Servis", 6], COMPLAINTS: ["Müşteri Şikâyetleri", 5],
  SOCIAL: ["Sosyal Medya", 12], INSTAGRAM: ["Instagram Takipçileri", 6],
} as const;
export type HealthCriterionCode = keyof typeof HEALTH_CRITERIA;
export type HealthDataStatus = "CALCULATED" | "WAITING_DATA" | "STALE" | "NOT_APPLICABLE" | "WAITING_VERIFICATION";
export const HEALTH_DATA_LABELS: Record<HealthDataStatus, string> = {
  CALCULATED: "Hesaplandı", WAITING_DATA: "Veri Bekleniyor", STALE: "Güncel Değil", NOT_APPLICABLE: "Uygulanamaz", WAITING_VERIFICATION: "Doğrulama Bekliyor",
};
export type HealthCriterionResult = {
  code: HealthCriterionCode; score: number | null; dataStatus: HealthDataStatus; message: string;
  method: string; sourceRecordIds: string[]; rawInputSnapshot: Record<string, unknown>; exclusionApproved?: boolean;
};
export const healthCodes = Object.keys(HEALTH_CRITERIA) as HealthCriterionCode[];
export const defaultHealthWeights = Object.fromEntries(healthCodes.map(code => [code, HEALTH_CRITERIA[code][1]])) as Record<HealthCriterionCode, number>;
export const DAY_MS = 86_400_000;
export function healthMonth(value: string, now = new Date()) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(value)) throw new Error("Geçerli bir değerlendirme ayı seçin.");
  const [year, month] = value.split("-").map(Number);
  if (year < 2017) throw new Error("Değerlendirme yılı 2017 veya sonrası olmalıdır.");
  const start = new Date(Date.UTC(year, month - 1, 1, -3));
  const end = new Date(Date.UTC(year, month, 1, -3));
  if (start > now) throw new Error("Gelecek ay için sağlık puanı hesaplanamaz.");
  const activityEnd = new Date(Math.min(now.getTime(), end.getTime()));
  return { year, month, start, end, asOf: new Date(now), activityEnd };
}
export function healthResult(code: HealthCriterionCode, dataStatus: HealthDataStatus, message: string, score: number | null = null, rawInputSnapshot: Record<string, unknown> = {}, sourceRecordIds: string[] = [], method = HEALTH_V4_VERSION): HealthCriterionResult {
  return { code, score, dataStatus, message, rawInputSnapshot, sourceRecordIds: [...new Set(sourceRecordIds)], method };
}
export const scoreNumber = (value: Prisma.Decimal) => Prisma.Decimal.min(100, Prisma.Decimal.max(0, value)).toDecimalPlaces(2).toNumber();
export const ratioScore = (actual: Prisma.Decimal.Value, target: Prisma.Decimal.Value) => scoreNumber(new Prisma.Decimal(actual).div(target).mul(100));

export function summarizeHealth(results: HealthCriterionResult[], weights = defaultHealthWeights, criticalFoodSafetyVerified = false) {
  if (healthCodes.some(code => !Number.isFinite(weights[code]) || weights[code] < 0) || !Object.values(weights).reduce((sum, weight) => sum.plus(weight), new Prisma.Decimal(0)).eq(100)) throw new Error("Kriter ağırlıklarının toplamı %100 olmalıdır.");
  if (new Set(results.map(result => result.code)).size !== results.length) throw new Error("Aynı kriter birden fazla kez hesaplanamaz.");
  let applicableWeight = new Prisma.Decimal(100), validWeight = new Prisma.Decimal(0), weighted = new Prisma.Decimal(0);
  const contributions: Partial<Record<HealthCriterionCode, number>> = {};
  for (const code of healthCodes) {
    const item = results.find(result => result.code === code);
    if (item?.dataStatus === "NOT_APPLICABLE" && item.exclusionApproved) { applicableWeight = applicableWeight.minus(weights[code]); continue; }
    if (item?.dataStatus !== "CALCULATED" || item.score == null) continue;
    if (!Number.isFinite(item.score) || item.score < 0 || item.score > 100) throw new Error("Kriter puanı 0–100 aralığında olmalıdır.");
    validWeight = validWeight.plus(weights[code]);
    weighted = weighted.plus(new Prisma.Decimal(item.score).mul(weights[code]));
  }
  const coverage = applicableWeight.gt(0) ? validWeight.div(applicableWeight).mul(100) : new Prisma.Decimal(0);
  const rawScore = coverage.gte(80) && validWeight.gt(0) ? weighted.div(validWeight).toDecimalPlaces(2).toNumber() : null;
  for (const result of results) if (result.dataStatus === "CALCULATED" && result.score != null && validWeight.gt(0)) contributions[result.code] = new Prisma.Decimal(result.score).mul(weights[result.code]).div(validWeight).toDecimalPlaces(2).toNumber();
  const risk = criticalFoodSafetyVerified ? "Kritik" : rawScore == null ? null : rawScore >= 90 ? "Mükemmel" : rawScore >= 75 ? "İyi" : rawScore >= 60 ? "Yakın Takip" : rawScore >= 40 ? "Yüksek Risk" : "Kritik";
  return { rawScore, risk, coverage: coverage.toDecimalPlaces(2).toNumber(), finalizable: applicableWeight.gt(0) && validWeight.eq(applicableWeight), contributions };
}

export function revenueHealth(records: { id: string; grossRevenue: number; targetRevenue: number | null; currency: string }[]) {
  if (!records.length) return healthResult("REVENUE", "WAITING_DATA", "Onaylı aylık ciro bulunamadı.");
  if (records.length !== 1) return healthResult("REVENUE", "WAITING_VERIFICATION", "Aynı ay için birden fazla aylık ciro kaydı var.", null, {}, records.map(record => record.id));
  const row = records[0];
  const raw = { targetRevenue: row.targetRevenue?.toString() ?? null, grossRevenue: row.grossRevenue.toString(), currency: row.currency };
  if (row.targetRevenue == null || !Number.isFinite(row.targetRevenue) || row.targetRevenue <= 0) return healthResult("REVENUE", "WAITING_DATA", "Hedef Tanımlanmamış", null, raw, [row.id]);
  if (!Number.isFinite(row.grossRevenue) || row.grossRevenue < 0) return healthResult("REVENUE", "WAITING_VERIFICATION", "Ciro tutarı doğrulanmalıdır.", null, raw, [row.id]);
  return healthResult("REVENUE", "CALCULATED", "Onaylı ciro ve aynı kayıttaki aylık hedef kullanıldı.", ratioScore(row.grossRevenue, row.targetRevenue), raw, [row.id]);
}

type PortalAssignment = { id: string; dueAt: Date; status: string; audit: { id: string; status: string; submittedAt: Date | null; reviewedAt: Date | null; completedAt: Date | null; maximumScore: Prisma.Decimal.Value; percentageScore: Prisma.Decimal.Value } | null };
export function portalHealth(assignments: PortalAssignment[], asOf: Date) {
  const due = assignments.filter(item => item.status !== "CANCELLED" && item.dueAt < asOf);
  if (!due.length) return healthResult("PORTAL", "WAITING_DATA", "Bu ay süresi dolan uzaktan denetim yok; otomatik puan verilmedi.");
  const approved = due.filter(item => item.audit && ["COMPLETED", "APPROVED"].includes(item.audit.status) && item.audit.reviewedAt && item.audit.reviewedAt < asOf && item.audit.completedAt && item.audit.completedAt < asOf);
  const timely = approved.filter(item => item.audit!.submittedAt && item.audit!.submittedAt <= item.dueAt).length;
  const timelyScore = new Prisma.Decimal(timely).div(due.length).mul(100);
  const measuredQuality = approved.length > 0 && approved.every(item => new Prisma.Decimal(item.audit!.maximumScore).gt(0));
  const quality = measuredQuality ? approved.reduce((sum, item) => sum.plus(item.audit!.percentageScore), new Prisma.Decimal(0)).div(approved.length) : null;
  const score = quality ? scoreNumber(quality.mul(.8).plus(timelyScore.mul(.2))) : scoreNumber(timelyScore);
  return healthResult("PORTAL", "CALCULATED", measuredQuality ? "Onaylı kalite ortalaması %80, süresinde tamamlama %20." : "Ölçülmüş kalite puanı yok; doğrulanmış süresinde tamamlama oranı kullanıldı.", score,
    { dueCount: due.length, approvedCount: approved.length, timelyCount: timely, quality: quality?.toString() ?? null, timelyRate: timelyScore.toString() }, due.flatMap(item => [item.id, ...(item.audit ? [item.audit.id] : [])]), measuredQuality ? "4.0-portal-quality-80-timely-20" : "4.0-portal-timely-only");
}

export type RoyaltyHealthInput = { id: string; branchId: string; dueDate: Date; totalAmount: Prisma.Decimal.Value; currency: string; status: string; approvedAt: Date | null;
  paymentAllocations: { id: string; allocatedAmount: Prisma.Decimal.Value; currency: string; allocationDate: Date; payment: { id: string; branchId: string; paymentDate: Date; approvedAt: Date | null; status: string; currency: string } }[] };
export const HEALTH_ROYALTY_STATUSES = ["APPROVED", "INVOICING_PENDING", "INVOICED", "PARTIALLY_PAID", "PAID", "OVERDUE"];
export function royaltyHealth(records: RoyaltyHealthInput[], asOf: Date) {
  const dues = records.filter(row => HEALTH_ROYALTY_STATUSES.includes(row.status) && row.approvedAt && row.approvedAt < asOf && row.dueDate < asOf);
  if (!dues.length) return healthResult("FINANCE", "WAITING_DATA", "Vadesi gelmiş onaylı royalty bulunamadı. Uygulanamaz kararı merkez onayı gerektirir.");
  if (new Set(dues.map(row => row.id)).size !== dues.length || new Set(dues.map(row => row.currency)).size > 1) return healthResult("FINANCE", "WAITING_VERIFICATION", "Mükerrer royalty veya farklı para birimleri doğrulanmalıdır.");
  let dueAmount = new Prisma.Decimal(0), paid = new Prisma.Decimal(0), onTime = new Prisma.Decimal(0);
  const sourceIds: string[] = [];
  let maxOverdueDays = 0;
  for (const row of dues) {
    const amount = new Prisma.Decimal(row.totalAmount);
    if (amount.lt(0)) return healthResult("FINANCE", "WAITING_VERIFICATION", "Royalty tutarı doğrulanmalıdır.");
    dueAmount = dueAmount.plus(amount); sourceIds.push(row.id);
    let rowPaid = new Prisma.Decimal(0), rowOnTime = new Prisma.Decimal(0);
    const allocations = new Set<string>();
    for (const allocation of row.paymentAllocations) {
      const payment = allocation.payment;
      if (allocations.has(allocation.id)) continue;
      allocations.add(allocation.id);
      if (!["APPROVED", "PARTIALLY_APPLIED", "FULLY_APPLIED"].includes(payment.status) || !payment.approvedAt || payment.approvedAt >= asOf || payment.paymentDate >= asOf || allocation.allocationDate >= asOf) continue;
      if (payment.branchId !== row.branchId || payment.currency !== row.currency || allocation.currency !== row.currency || new Prisma.Decimal(allocation.allocatedAmount).lt(0)) return healthResult("FINANCE", "WAITING_VERIFICATION", "Royalty tahsilat eşleştirmesi doğrulanmalıdır.");
      rowPaid = rowPaid.plus(allocation.allocatedAmount);
      if (payment.paymentDate <= row.dueDate) rowOnTime = rowOnTime.plus(allocation.allocatedAmount);
      sourceIds.push(allocation.id, payment.id);
    }
    paid = paid.plus(Prisma.Decimal.min(amount, rowPaid));
    onTime = onTime.plus(Prisma.Decimal.min(amount, rowOnTime));
    if (rowPaid.lt(amount)) maxOverdueDays = Math.max(maxOverdueDays, Math.floor((asOf.getTime() - row.dueDate.getTime()) / DAY_MS));
  }
  if (dueAmount.lte(0)) return healthResult("FINANCE", "WAITING_DATA", "Pozitif royalty yükümlülüğü yok; uygulanamaz kararı merkez onayı gerektirir.");
  const score = scoreNumber(onTime.div(dueAmount).mul(70).plus(paid.div(dueAmount).mul(30)));
  return healthResult("FINANCE", "CALCULATED", maxOverdueDays > 30 ? "Yüksek finansal risk: 30 günü aşan açık royalty borcu." : maxOverdueDays > 15 ? "Finansal uyarı: 15 günü aşan açık royalty borcu." : "Yalnızca onaylı royalty ve bu royaltyye dağıtılmış tahsilatlar kullanıldı.", score,
    { amountDue: dueAmount.toString(), paid: paid.toString(), onTime: onTime.toString(), outstanding: dueAmount.minus(paid).toString(), maxOverdueDays, currency: dues[0].currency }, sourceIds, "4.0-royalty-70-30");
}

export function supplyTestScore(coverage: Prisma.Decimal.Value) {
  const value = new Prisma.Decimal(coverage);
  return value.gte(100) ? 100 : value.gte(90) ? 85 : value.gte(80) ? 65 : value.gte(65) ? 35 : value.gte(45) ? 20 : 0;
}
export function supplyForHistoricalTrial(result: HealthCriterionResult, historicalTrial: boolean): HealthCriterionResult {
  const score = result.rawInputSnapshot.testScore;
  if (!historicalTrial || result.code !== "SUPPLY" || result.method !== "4.1-supply-bimonthly-gross-27-shadow" || result.dataStatus !== "WAITING_VERIFICATION" || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) return result;
  return { ...result, score, dataStatus: "CALCULATED", method: "4.2-supply-november-trial-weighted",
    message: "Kasım 2026 denemesi: doğrulanmış merkez alımı, KDV dahil cironun %27 hedefiyle karşılaştırıldı. Deneme toplamına %8 ağırlıkla katılır; resmî puanlar değişmez." };
}
export function supplyHealth(input: { netRevenue: Prisma.Decimal.Value | null; netPurchases: Prisma.Decimal.Value | null; expectedRatio: number | null; activeDays: number | null; sourceRecordIds: string[]; issues: string[] }) {
  const raw: Record<string, unknown> = { netRevenue: input.netRevenue?.toString() ?? null, netPurchases: input.netPurchases?.toString() ?? null, expectedRatio: input.expectedRatio, activeDays: input.activeDays, testMode: true, issues: input.issues };
  if (input.activeDays == null || input.activeDays < 30) return healthResult("SUPPLY", "WAITING_DATA", "En az 30 günlük doğrulanmış faaliyet bilgisi gerekiyor; ceza uygulanmadı.", null, raw, input.sourceRecordIds);
  if (input.netRevenue == null || input.netPurchases == null || input.issues.length) return healthResult("SUPPLY", "WAITING_VERIFICATION", "Tedarik veri akışı henüz doğrulanmadı; eksik veri ihlal sayılmadı.", null, raw, input.sourceRecordIds);
  const revenue = new Prisma.Decimal(input.netRevenue), purchases = new Prisma.Decimal(input.netPurchases);
  if (revenue.lte(0) || purchases.lt(0)) return healthResult("SUPPLY", "WAITING_VERIFICATION", "Net ciro ve iade/sevkiyat tutarları doğrulanmalıdır.", null, raw, input.sourceRecordIds);
  raw.actualRatio = purchases.div(revenue).mul(100).toDecimalPlaces(4).toString();
  if (input.expectedRatio == null || !Number.isFinite(input.expectedRatio) || input.expectedRatio <= 0 || input.expectedRatio > 100) return healthResult("SUPPLY", "WAITING_DATA", "Beklenen merkez alım oranı tanımlanmamış; varsayılan oran veya ceza uygulanmadı.", null, raw, input.sourceRecordIds);
  const expected = revenue.mul(input.expectedRatio).div(100);
  const coverage = purchases.div(expected).mul(100);
  Object.assign(raw, { expectedAmount: expected.toDecimalPlaces(2).toString(), coverage: coverage.toDecimalPlaces(4).toString(), shortfall: Prisma.Decimal.max(0, expected.minus(purchases)).toDecimalPlaces(2).toString(), testScore: supplyTestScore(coverage), potentialRisk: coverage.lt(60) ? "Kritik" : coverage.lt(80) ? "Yüksek" : coverage.lt(90) ? "Düşük" : "Yok" });
  return healthResult("SUPPLY", "WAITING_VERIFICATION", "Potansiyel Tedarik Uyumsuzluğu — test hesabı, canlı sağlık puanına etkisi yok.", null, raw, input.sourceRecordIds, "4.0-supply-shadow-90d");
}
