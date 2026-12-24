import { ProductMarginPage, type MarginPageParams } from "./margin-page";
export const dynamic = "force-dynamic";
export default function ProfitabilityPage({ searchParams }: { searchParams: Promise<MarginPageParams> }) {
  return <ProductMarginPage searchParams={searchParams} basePath="/warehouse/profitability" permission="warehouse" defaultTab="sales" />;
}
