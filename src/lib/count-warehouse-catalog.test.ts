import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { countWarehouseOptions, hotelCountProductNames, HOTEL_COUNT_WAREHOUSE, isHotelCountProduct } from "./count-warehouse-catalog";
import { executeStockCountTransaction } from "./stock-count-service";

const central = { id: "central", name: "Iceberry Merkez Depo", code: "MERKEZ", type: "CENTRAL", city: "Antalya", isActive: true, archivedAt: null };
function form(command: string, values: Record<string, string>) { const data = new FormData(); data.set("command", command); for (const [key, value] of Object.entries(values)) data.set(key, value); return data; }

test("count catalog contains exactly the 26 requested hotel products without fuzzy matching", () => {
  assert.equal(hotelCountProductNames.length, 26);
  for (const name of hotelCountProductNames) assert.equal(isHotelCountProduct({ name }), true);
  assert.equal(isHotelCountProduct({ name: " BOBAJOY ÇİLEK  KOVA 4KG " }), true);
  assert.equal(isHotelCountProduct({ name: "BOBAJOY ÇİLEK KOVA 3.4 KG" }), false);
  assert.equal(isHotelCountProduct({ name: "FROZEN YOGURT KARIŞIMI KOLİ 10*750GR" }), false);
});
test("central ID is preserved and hotel is offered without creating stock or duplicate warehouses", () => {
  const hotel = { ...central, id: "hotel", name: "Otel Depo", code: "OTEL-DEPO", type: "HOTEL" };
  assert.deepEqual(countWarehouseOptions([central]).options, [{ id: "central", name: "Merkez Depo" }, { id: HOTEL_COUNT_WAREHOUSE, name: "Otel Depo" }]);
  assert.equal(countWarehouseOptions([central, hotel]).options[1].id, "hotel");
  assert.equal(countWarehouseOptions([{ ...central, archivedAt: new Date() }]).central, null);
  assert.equal(countWarehouseOptions([{ ...central, id: "a", name: "A" }, { ...central, id: "b", name: "B" }]).central, null);
});
test("new count requires explicit warehouse and lazily creates only the hotel warehouse", async () => {
  let created = 0;
  let countWarehouse = "";
  const tx = {
    warehouse: { findMany: async () => [central], upsert: async () => { created++; return { ...central, id: "hotel", name: "Otel Depo", code: "OTEL-DEPO" }; } },
    stockCount: { create: async ({ data }: { data: { warehouseId: string } }) => { countWarehouse = data.warehouseId; return { id: "count" }; } },
  } as unknown as Prisma.TransactionClient;
  await assert.rejects(executeStockCountTransaction(tx, form("create", { date: "2026-12-24" }), "user"), /depo seçmelisiniz/);
  await executeStockCountTransaction(tx, form("create", { date: "2026-12-24", warehouseId: central.id }), "user");
  assert.equal(created, 0); assert.equal(countWarehouse, "central");
  await executeStockCountTransaction(tx, form("create", { date: "2026-12-24", warehouseId: HOTEL_COUNT_WAREHOUSE }), "user");
  assert.equal(created, 1); assert.equal(countWarehouse, "hotel");
});
test("hotel product restrictions are enforced server-side and never mutate stock", async () => {
  const tx = {
    $queryRaw: async () => [],
    stockCount: { findUnique: async () => ({ id: "count", status: "DRAFT", warehouseId: "hotel", warehouse: { name: "Otel Depo", code: "OTEL-DEPO" } }) },
    product: { findUnique: async () => ({ id: "product", name: "WAFFLE KUTUSU" }) },
  } as unknown as Prisma.TransactionClient;
  await assert.rejects(executeStockCountTransaction(tx, form("item", { id: "count", productId: "product", quantity: "10" }), "user"), /Otel Depo sayım listesinde değil/);
  const service = readFileSync("src/lib/stock-count-service.ts", "utf8");
  assert.doesNotMatch(service, /tx\.(warehouseStock|stockMovement)\.(update|create|upsert)/);
  const workspace = readFileSync("src/app/warehouse/counts/workspace.tsx", "utf8");
  assert.match(workspace, /name="warehouseId" required defaultValue=""/);
});
