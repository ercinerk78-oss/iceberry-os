import { prisma } from "./prisma";
import { monthlyProductMargin, salesMonthRange, type MonthlyProductInput } from "./monthly-product-margin";

export async function loadMonthlyProductMargins(month: string, warehouseId: string, query: string) {
  const { from, to } = salesMonthRange(month);
  const rows = await prisma.$queryRaw<MonthlyProductInput[]>`
    WITH sales AS (
      SELECT "productId", "valuationCurrency" AS currency,
        sum(quantity)::float8 AS quantity, COALESCE(sum("netSalesAmount"), 0)::float8 AS sales,
        COALESCE(sum("totalCost"), 0)::float8 AS "actualCost",
        count(*) FILTER (WHERE "netSalesAmount" IS NULL)::int AS "missingSales",
        count(*) FILTER (WHERE "totalCost" IS NULL)::int AS "missingActualCost"
      FROM "StockMovement"
      WHERE "occurredAt" >= ${from} AND "occurredAt" < ${to}
        AND ("netSalesAmount" IS NOT NULL OR ("movementType" = 'SHIPMENT_OUT' AND "valuationCurrency" IS NULL))
        AND (${warehouseId} = '' OR "warehouseId" = ${warehouseId})
      GROUP BY "productId", "valuationCurrency"
    ), purchases AS (
      SELECT "productId", "valuationCurrency" AS currency, sum(quantity)::float8 AS quantity,
        COALESCE(sum("totalCost"), 0)::float8 AS cost,
        count(*) FILTER (WHERE "totalCost" IS NULL)::int AS missing
      FROM "StockMovement"
      WHERE "occurredAt" >= ${from} AND "occurredAt" < ${to}
        AND "movementType" = 'PURCHASE_RECEIPT' AND direction = 'IN'
        AND (${warehouseId} = '' OR "warehouseId" = ${warehouseId})
      GROUP BY "productId", "valuationCurrency"
    )
    SELECT s.*, p.name, p.unit, COALESCE(b.quantity, 0)::float8 AS "purchaseQuantity",
      COALESCE(b.cost, 0)::float8 AS "purchaseCost", COALESCE(b.missing, 0)::int AS "missingPurchaseCost"
    FROM sales s JOIN "Product" p ON p.id = s."productId"
    LEFT JOIN purchases b ON b."productId" = s."productId" AND b.currency = s.currency
    ORDER BY p.name, s.currency`;
  const term = query.trim().toLocaleLowerCase("tr-TR");
  return rows.filter(row => !term || row.name.toLocaleLowerCase("tr-TR").includes(term)).map(monthlyProductMargin);
}
