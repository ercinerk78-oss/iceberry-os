import Link from "next/link";
import { HealthRanking } from "@/components/operations/health-ranking";
import { reportError } from "@/lib/error-reporting";
import { HealthManualForm } from "@/components/operations/health-v4-manual-form";
import { HealthPhysicalForm } from "@/components/operations/health-v4-physical-form";
import { HealthSupplyCalculator } from "@/components/operations/health-v4-supply-calculator";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { BranchHealthScoreService } from "@/lib/operations/health-score-service";
import { healthPreviewScope } from "@/lib/operations/health-v4-access";
import { HEALTH_CRITERIA, HEALTH_DATA_LABELS, HEALTH_V4_VERSION } from "@/lib/operations/health-v4";
import { evaluationBranchWhere, isEvaluationExcludedHotel } from "@/lib/branch-evaluation-eligibility";

export const dynamic = "force-dynamic";
type Params = { branchId?: string; month?: string; expectedRatio?: string; rankingFilter?: string };
const sourceKeys: Record<string, string> = {
  targetRevenue: "Hedef ciro", grossRevenue: "Gerçekleşen toplam ciro", currency: "Para birimi",
  dueCount: "Süresi dolan denetimler", approvedCount: "Onaylı denetimler", timelyCount: "Süresinde tamamlananlar", quality: "Ortalama kalite puanı", timelyRate: "Süresinde tamamlama oranı (%)",
  amountDue: "Vadesi gelen royalty", paid: "Tahsil edilen", onTime: "Vadesinde tahsil edilen", outstanding: "Kalan royalty", maxOverdueDays: "En uzun açık gecikme (gün)",
  netRevenue: "Dönem cirosu (KDV dahil)", netPurchases: "İadeler düşülmüş KDV dahil merkez alımı", expectedRatio: "Hedef merkez alım oranı (%)", activeDays: "Faaliyet günü", actualRatio: "Gerçekleşen alım oranı (%)", expectedAmount: "Beklenen alım", coverage: "Karşılama oranı (%)", shortfall: "Eksik alım tutarı", testScore: "Deneme kriter puanı", potentialRisk: "Potansiyel risk",
};

export default async function HealthPreviewPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requirePermission("operations");
  const assignments = user.role === "FRANCHISE_MANAGER" ? await prisma.branchUser.findMany({ where: { userId: user.id }, select: { branchId: true } }) : [];
  let scope: string[] | null;
  try { scope = healthPreviewScope(user.role, assignments.map(row => row.branchId)); } catch {
    return <AppShell activeHref="/operations" eyebrow="Şube yönetimi" title="Şube Sağlık Puanı"><p role="alert">Bu test ekranına erişim yetkiniz yok. Şube kullanıcılarına yayımlanmış değerlendirme görünümü henüz açılmadı.</p></AppShell>;
  }
  const params = await searchParams;
  const current = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit" }).format(new Date());
  const [currentYear, currentMonth] = current.split("-").map(Number);
  const month = params.month ?? (currentYear < 2027 ? "2026-11" : `${currentYear}-${String(currentMonth % 2 ? currentMonth : currentMonth - 1).padStart(2, "0")}`);
  const branches = (await prisma.branch.findMany({ where: evaluationBranchWhere({ archivedAt: null, ...(scope ? { id: { in: scope } } : {}) }), select: { id: true, branchName: true }, orderBy: { branchName: "asc" } })).filter(branch => !isEvaluationExcludedHotel(branch));
  const branchId = params.branchId ?? branches[0]?.id;
  const rankingSnapshots = branches.length ? await prisma.branchHealthScoreSnapshot.findMany({
    where: { branchId: { in: branches.map(branch => branch.id) }, evaluationMonth: { not: null }, status: { in: ["TEST_DRAFT", "DRAFT", "APPROVED", "LOCKED", "FINALIZED"] } },
    select: { branchId: true, evaluationMonth: true, score: true, coverage: true, status: true, revision: true, updatedAt: true },
  }) : [];
  const ratio = null;
  let error: string | null = branchId && !branches.some(branch => branch.id === branchId) ? "Seçilen şubeye erişiminiz yok." : null;
  let preview: Awaited<ReturnType<BranchHealthScoreService["monthlyDraftPreview"]>> | null = null;
  if (!error && branchId) {
    try { preview = await new BranchHealthScoreService().monthlyDraftPreview(branchId, month, ratio); } catch (cause) {
      reportError("HEALTH_V4_PREVIEW_FAILED", cause);
      error = cause instanceof Error && /^(İki aylık|Değerlendirme dönemi)/.test(cause.message) ? cause.message : "Önizleme hazırlanamadı. Dönemi ve veri bağlantısını kontrol edin; mevcut puanlar değiştirilmedi.";
    }
  }
  const canReadFinance = hasPermissionWithOverrides(user.role, "finance", user.permissions);
  return <AppShell activeHref="/operations" eyebrow="Şube yönetimi · Test modu" title="Şube Sağlık Puanı 4.0">
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3"><p className="text-sm text-amber-900">Test modu: mevcut puanlar, sıralamalar ve görevler değişmez. Tedarik cezası kapalı.</p><Button asChild variant="outline"><Link href="/operations">Operasyona Dön</Link></Button></div>
      <HealthRanking key={`${month}:${params.rankingFilter ?? ""}`} branches={branches} snapshots={rankingSnapshots.map(row => ({ ...row, evaluationMonth: row.evaluationMonth!, score: row.score?.toNumber() ?? null, coverage: row.coverage?.toNumber() ?? null, updatedAt: row.updatedAt.toISOString() }))} defaultYear={Number(month.slice(0, 4)) || currentYear} defaultFilter={["scored", "waiting"].includes(params.rankingFilter ?? "") ? params.rankingFilter : ""} />
      <form className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 text-sm">Şube<select name="branchId" defaultValue={branchId} className="mt-1 block h-10 w-full max-w-md rounded-lg border bg-white px-3">{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.branchName}</option>)}</select></label>
        <label className="text-sm">Değerlendirme dönemi<select name="month" defaultValue={month} className="mt-1 block h-10 rounded-lg border px-3"><option value="2026-11">Kasım 2026 · Aylık deneme</option>{Array.from({ length: Math.max(1, currentYear - 2027 + 2) }, (_, index) => 2027 + index).flatMap(year => ["Ocak–Şubat", "Mart–Nisan", "Mayıs–Haziran", "Temmuz–Ağustos", "Eylül–Ekim", "Kasım–Aralık"].map((label, index) => <option key={`${year}-${index}`} value={`${year}-${String(index * 2 + 1).padStart(2, "0")}`}>{label} {year}</option>))}</select></label>
        <p className="pb-2 text-sm font-semibold">Tedarik hedefi: KDV dahil cironun %27’si</p>
        <Button disabled={!branches.length}>Önizle</Button>
      </form>
      {!branches.length ? <p>Görüntüleyebileceğiniz atanmış şube bulunmuyor.</p> : null}
      {error ? <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
      {preview ? <>
        {preview.period.trial ? <p role="status" className="border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-950">{preview.period.historicalTrial ? "Kasım 2026 aylık denemesi · Mevcut ciro ve hedefler otomatik alınır; taslak cirolar da denemeye dahildir." : "Dönem öncesi deneme"} · Girişler ayrı deneme kaydı olarak saklanır. 2027’deki resmî dönem verilerine aktarılmaz.</p> : null}
        {preview.draft ? <p className="text-sm">{preview.draft.status === "TEST_DRAFT" ? "Deneme kaydı" : "Taslak"} · Son kayıt: {preview.draft.updatedAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</p> : null}
        <HealthSupplyCalculator />
        {preview.summary.risk ? <p role="status" className={preview.criticalFoodSafetyVerified ? "border-l-4 border-red-600 bg-red-50 p-3 font-semibold text-red-900" : "text-sm font-semibold"}>Risk durumu: {preview.summary.risk}{preview.criticalFoodSafetyVerified ? " · Onaylı açık gıda güvenliği ihlali" : ""}</p> : null}
        <HealthManualForm key={`${branchId}:${month}`} branchId={branchId!} month={month} initial={canReadFinance ? preview.inputs : { ...preview.inputs, finance: undefined }} canEditFinance={canReadFinance} version={preview.draft?.updatedAt.toISOString() ?? ""} locked={!!preview.draft && !["DRAFT", "TEST_DRAFT"].includes(preview.draft.status)} documents={preview.documents} />
        <HealthPhysicalForm key={branchId} branchId={branchId!} documents={preview.documents} audits={preview.audits} canApprove={["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(user.role)} historyOnly />
        <section className="grid gap-3 sm:grid-cols-3">
          <Card><CardContent className="p-4"><p className="text-sm">Geçici puan</p><p className="mt-2 text-2xl font-semibold">{preview.summary.rawScore == null ? "Veri Bekleniyor" : `${preview.summary.rawScore.toLocaleString("tr-TR")} / 100`}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm">Geçerli veri kapsamı</p><p className="mt-2 text-2xl font-semibold">%{preview.summary.coverage.toLocaleString("tr-TR")}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm">Kesinleştirme</p><p className="mt-2 font-semibold">Kapalı · Önizleme</p><p className="mt-1 text-xs text-muted-foreground">Kural sürümü: {HEALTH_V4_VERSION}</p></CardContent></Card>
        </section>
        <p className="text-sm text-muted-foreground">Tedarik dönemi: {preview.period.start.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })} – {new Date(preview.period.end.getTime() - 1).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })} · KDV dahil · {preview.currency ?? "Para birimi doğrulanmadı"}</p>
        <div className="grid gap-4 xl:grid-cols-2">{preview.results.map(result => <Card key={result.code} className="min-w-0 shadow-none">
          <CardHeader><CardTitle className="flex flex-wrap justify-between gap-2 text-base"><span>{HEALTH_CRITERIA[result.code][0]} · %{HEALTH_CRITERIA[result.code][1]}</span><Badge variant="outline">{HEALTH_DATA_LABELS[result.dataStatus]}</Badge></CardTitle></CardHeader>
          <CardContent className="space-y-3"><p className="text-xl font-semibold">{result.score == null ? "Puan üretilmedi" : `${result.score.toLocaleString("tr-TR")} / 100`}</p><p className="text-sm">{result.code === "FINANCE" && !canReadFinance ? "Finansal ayrıntılar için finans yetkisi gerekir." : result.message}</p>
            {(result.code !== "FINANCE" || canReadFinance) ? <dl className="space-y-1 text-sm">{Object.entries(result.rawInputSnapshot).filter(([key]) => sourceKeys[key]).map(([key, value]) => <div key={key} className="flex flex-wrap justify-between gap-2 border-b py-1"><dt className="text-muted-foreground">{sourceKeys[key]}</dt><dd className="break-all font-medium">{value == null ? "Veri yok" : typeof value === "number" ? value.toLocaleString("tr-TR") : String(value)}</dd></div>)}</dl> : <p className="text-xs text-muted-foreground">Finansal tutarlar için finans yetkisi gerekir.</p>}
            {Array.isArray(result.rawInputSnapshot.issues) ? <ul className="space-y-1 text-xs text-amber-900">{result.rawInputSnapshot.issues.map((issue, index) => <li key={index}>{String(issue)}</li>)}</ul> : null}
            <p className="text-xs text-muted-foreground">Kaynak: {result.rawInputSnapshot.source === "PARASUT_MANUAL_NOVEMBER_2026" ? "Paraşüt · Manuel Kasım 2026 alımı" : result.method === "4.2-finance-manual-accounting-70-30" ? "Muhasebe programı · Manuel" : ["REVENUE", "FINANCE", "PORTAL", "SUPPLY"].includes(result.code) ? "Otomatik" : result.dataStatus === "CALCULATED" ? "Manuel" : "Manuel veri bekleniyor"} · {result.sourceRecordIds.length} kaynak kaydı</p>
          </CardContent>
        </Card>)}</div>
      </> : null}
    </div>
  </AppShell>;
}
