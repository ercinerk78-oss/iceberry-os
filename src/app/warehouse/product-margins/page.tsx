import { ProductMarginPage, type MarginPageParams } from "@/app/warehouse/profitability/margin-page";
export const dynamic = "force-dynamic";
export default function WarehouseProductMargins({ searchParams }: { searchParams: Promise<MarginPageParams> }) {
  return <ProductMarginPage searchParams={searchParams} basePath="/warehouse/product-margins" permission="warehouse" />;
}
