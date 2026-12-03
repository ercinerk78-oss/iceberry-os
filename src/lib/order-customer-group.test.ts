import assert from "node:assert/strict";
import test from "node:test";
import { orderCustomerGroup } from "./order-customer-group";
import { draftRequest, draftValuesSchema, emptyDraftValues } from "./order-draft";
import { navigationGroups } from "./navigation";

test("shared order screen classifies retail, hotels and franchise branches without changing records", () => {
  assert.equal(orderCustomerGroup({ orderType: "EXTERNAL_SALE" }), "retail");
  assert.equal(orderCustomerGroup({ orderType: "FRANCHISE_SALE", branch: { branchName: "Test", conceptType: "HOTEL" } }), "hotel");
  assert.equal(orderCustomerGroup({ orderType: "FRANCHISE_SALE", branch: { branchName: "Ortaca" } }), "franchise");
  assert.equal(orderCustomerGroup({ orderType: "FRANCHISE_SALE", branch: { branchName: "Papillon Ayscha Hotel Şubesi" } }), "hotel");
});

test("retail draft recovery preserves customer, prices and base quantities", () => {
  const values = draftValuesSchema.parse({ ...emptyDraftValues(), orderType: "EXTERNAL_SALE", salesCustomerId: "customer", cart: { p: 12 }, unitPrices: { p: 9.5 } });
  const request = draftRequest(values, "30000000-0000-4000-8000-000000000001", 2, "w", "save");
  assert.equal(request.orderType, "EXTERNAL_SALE");
  assert.equal(request.salesCustomerId, "customer");
  assert.equal(request.items[0].quantity, 12);
  assert.equal(request.items[0].unitPrice, 9.5);
  assert.equal(draftRequest({ ...values, orderType: "FRANCHISE_SALE" }, request.id, 2, "w", "save").items[0].unitPrice, undefined);
});

test("customer orders use one navigation entry and legacy local drafts still parse", () => {
  const routes = navigationGroups.flatMap(group => group.children.map(item => item.href));
  assert.equal(routes.filter(route => route === "/orders").length, 1);
  assert.equal(routes.includes("/orders/external"), false);
  assert.equal(draftValuesSchema.safeParse(emptyDraftValues()).success, true);
});
