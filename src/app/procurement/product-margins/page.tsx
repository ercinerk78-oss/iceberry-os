import { ProductMarginPage, type MarginPageParams } from "@/app/warehouse/profitability/margin-page";
export const dynamic = "force-dynamic";
export default function ProcurementProductMargins({ searchParams }: { searchParams: Promise<MarginPageParams> }) {
  return <ProductMarginPage searchParams={searchParams} basePath="/procurement/product-margins" permission="procurement" />;
}
