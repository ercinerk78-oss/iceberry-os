import { AppShell } from "@/components/app-shell";
import { AnnualPlanner } from "@/components/marketing-plan/annual-planner";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canEditMarketingPlan, type MarketingEntryView } from "@/lib/marketing-plan/domain";

export const dynamic = "force-dynamic";
export default async function MarketingPlanPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requirePermission("operations");
  const params = await searchParams;
  const year = /^\d{4}$/.test(params.year ?? "") && Number(params.year) >= 2020 && Number(params.year) <= 2100 ? Number(params.year) : 2027;
  const rows = await prisma.marketingPlanEntry.findMany({ where: { year }, orderBy: [{ month: "asc" }, { date: "asc" }, { createdAt: "asc" }, { id: "asc" }] });
  const entries: MarketingEntryView[] = rows.map(row => ({ id: row.id, version: row.version, year: row.year, month: row.month,
    kind: row.kind as MarketingEntryView["kind"], date: row.date?.toISOString().slice(0, 10) ?? "", title: row.title, category: row.category,
    featuredProduct: row.featuredProduct, campaignIdea: row.campaignIdea, notes: row.notes, priority: row.priority as MarketingEntryView["priority"], season: row.season }));
  return <AppShell activeHref="/marketing-plan" title="Pazarlama Planı" eyebrow="Şube yönetimi · Yıllık ajanda"><AnnualPlanner key={year} entries={entries} year={year} editable={canEditMarketingPlan(user.role)} /></AppShell>;
}
