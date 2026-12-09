import { test } from "node:test";
import assert from "node:assert/strict";
import { REQUESTED_TEST_ORDERS, testOrderCleanupBlock } from "./test-order-cleanup-policy";
const safe = { orderNumber: REQUESTED_TEST_ORDERS[0], status: "CANCELLED", invoiceStatus: "PENDING_MATCH",
  parasutInvoiceId: null, parasutInvoiceNumber: null, invoicedAt: null, shippedAt: null, deliveredAt: null,
  shipment: null, relatedCount: 0, stockMovementCount: 0,
  items: [{reservedQuantity:0,pickedQuantity:0,packedQuantity:0,shippedQuantity:0,deliveredQuantity:0,
    returnedQuantity:0,invoicedQuantity:0,relatedCount:0}] };
test("only the four requested cancelled/rejected orders may be removed", () => {
  for (const orderNumber of REQUESTED_TEST_ORDERS) for (const status of ["CANCELLED", "REJECTED"])
    assert.equal(testOrderCleanupBlock({...safe, orderNumber, status}), null);
  assert.ok(testOrderCleanupBlock({...safe,orderNumber:"OTHER"}));
  assert.ok(testOrderCleanupBlock({...safe,status:"SUBMITTED"}));
});
test("any invoice, shipment, operation or stock link blocks deletion", () => {
  for (const override of [{parasutInvoiceId:"invoice"},{parasutInvoiceNumber:"001"},{invoicedAt:new Date()},
    {shippedAt:new Date()},{deliveredAt:new Date()},{shipment:{}},{relatedCount:1},{stockMovementCount:1},
    {invoiceStatus:"INVOICED"}]) assert.ok(testOrderCleanupBlock({...safe,...override}));
  for (const key of Object.keys(safe.items[0])) assert.ok(testOrderCleanupBlock({...safe,
    items:[{...safe.items[0],[key]:1}]}));
});
