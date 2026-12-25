import assert from "node:assert/strict";
import test from "node:test";
import { canApproveCentralOrders, canManageOrderShortages } from "./order-access";

test("only central managers with approval permission can mutate central orders", () => {
  for (const role of ["GENERAL_MANAGER", "OPERATIONS_MANAGER"]) {
    assert.equal(canApproveCentralOrders(role, ["order_admin"]), true);
    assert.equal(canApproveCentralOrders(role, []), false);
  }
  for (const role of ["WAREHOUSE_MANAGER", "MUHASEBE", "BRANCH_OWNER", "AI_DENETIM"]) {
    assert.equal(canApproveCentralOrders(role, ["order_admin", "order_shortages"]), false);
  }
});

test("warehouse can retain detail visibility without central mutation access", () => {
  assert.equal(canManageOrderShortages("WAREHOUSE_MANAGER", ["order_shortages"]), true);
  assert.equal(canApproveCentralOrders("WAREHOUSE_MANAGER", ["order_shortages"]), false);
});
