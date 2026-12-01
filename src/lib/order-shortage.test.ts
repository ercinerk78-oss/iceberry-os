import assert from "node:assert/strict";
import test from "node:test";
import { plannedShipmentQuantity, shortageLineSchema } from "./order-shortage";
import { draftRequest, draftRequestSchema, draftValuesSchema, emptyDraftValues, priceDraftLine } from "./order-draft";

test("shortage quantities preserve ordered amounts and support fractional stock units", () => {
  assert.equal(plannedShipmentQuantity(50, 10), 40);
  assert.equal(plannedShipmentQuantity(50, 50), 0);
  assert.equal(plannedShipmentQuantity(10.5, 0.5), 10);
  assert.equal(plannedShipmentQuantity(50, null), null);
  const line = priceDraftLine({ id: "p", name: "P", sku: "001", unit: "Adet", salePrice: 10, vatRate: 20 }, { productId: "p", quantity: 50, manualShortShipment: true, manualMissingQuantity: 10 });
  assert.equal(line.quantity, 50);
  assert.equal(line.manualMissingQuantity, 10);
  assert.equal(line.lineTotal, 600);
  assert.equal(line.approvedQuantity, null);
});

test("invalid missing quantities cannot enter orders or saved drafts", () => {
  const line = { productId: "p", quantity: 50, manualShortShipment: true };
  for (const manualMissingQuantity of [-1, 0, 51, NaN, Infinity]) assert.equal(shortageLineSchema.safeParse({ ...line, manualMissingQuantity }).success, false);
  assert.equal(shortageLineSchema.safeParse({ ...line, manualShortShipment: false, manualMissingQuantity: 10 }).success, false);
  assert.equal(shortageLineSchema.safeParse(line).success, true);
});

test("draft recovery preserves missing quantities and removes them when unchecked", () => {
  const values = { ...emptyDraftValues(), cart: { p: 50 }, shortages: { p: true }, shortageQuantities: { p: 10 } };
  const recovered = draftValuesSchema.parse(JSON.parse(JSON.stringify(values)));
  const request = draftRequestSchema.parse(draftRequest(recovered, "d9cd2845-09dd-48bc-baf0-155f6c0b1d14", 1, "w", "save"));
  assert.equal(request.items[0].manualMissingQuantity, 10);
  values.shortages.p = false;
  assert.equal(draftRequest(values, request.id, 1, "w", "save").items[0].manualMissingQuantity, undefined);
});
