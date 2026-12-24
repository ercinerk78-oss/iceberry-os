import { Prisma } from "@prisma/client";
import { requirePermission } from "./auth";
import { prisma } from "./prisma";
import { loadMarginStocks } from "./product-margin-service";
import { filterMarginRows } from "./product-margin";
import { productMarginExcel } from "./product-margin-excel";

export function marginExportHandler(permission: "warehouse" | "procurement") {
  return async function GET(request: Request) {
    await requirePermission(permission);
    const params = new URL(request.url).searchParams;
    const rows = await prisma.$transaction(tx => loadMarginStocks(tx), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 });
    const output = await productMarginExcel(filterMarginRows(rows, params.get("warehouse") ?? "", params.get("q") ?? ""), params.get("basis") === "average" ? "average" : "catalog", params.get("tax") === "included");
    return new Response(output, { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Iceberry-Stok-Marj-${Date.now()}.xlsx"`,
      "Cache-Control": "private, no-store",
    } });
  };
}
