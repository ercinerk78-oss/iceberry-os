import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { OrderTable } from "../components/orders/order-table";

const order = {
  id: "layout-fixture", orderNumber: "IB-20261225-FIXTURE", status: "RESERVED", invoiceStatus: "PENDING_MATCH",
  customerName: "Test Şubesi", branch: { branchName: "Test Şubesi" }, franchisee: null,
  grandTotal: 1200, currency: "TRY", createdAt: new Date("2026-12-25T10:00:00Z"), items: [{ quantity: 12 }],
};
test("central order headers and cells follow the requested customer-first order", () => {
  const html = renderToStaticMarkup(createElement(OrderTable, { orders: [order], admin: true, canApprove: false }));
  const headers = [...html.matchAll(/<th\b[^>]*>(.*?)<\/th>/g)].map(match => match[1]);
  assert.deepEqual(headers, ["Şube / Müşteri", "Durum", "Kalem", "Sipariş", "Tutar", "Tarih", "İşlem"]);
  const fields = [...html.matchAll(/<td\b[^>]*data-label="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(fields, headers);
  assert.equal((html.match(/Test Şubesi/g) || []).length, 1);
  assert.match(html, /href="\/orders\/admin\/layout-fixture"/);
  assert.match(html, /grid grid-cols-2/);
  assert.match(html, /md:table-cell/);
  assert.ok(!html.includes("min-w-[850px]"));
});
test("warehouse order layout and details route remain unchanged", () => {
  const html = renderToStaticMarkup(createElement(OrderTable, { orders: [order] }));
  assert.match(html, /<th[^>]*>Sipariş<\/th>/);
  assert.match(html, /min-w-\[850px\]/);
  assert.match(html, /href="\/warehouse\/orders\/layout-fixture"/);
});
test("shortage details span both mobile columns without changing completion state", () => {
  const html = renderToStaticMarkup(createElement(OrderTable, { orders: [{ ...order, items: [{ quantity: 12, manualShortShipment: true, shortShipmentResolvedAt: new Date(), productName: "Test Ürün" }] }], admin: true, canApprove: false }));
  assert.match(html, /data-label="Kalem"[^>]*class="[^"]*col-span-2/);
  assert.match(html, /Eksik Sevk Tamamlandı/);
});
test("central order layout preserves approval and shortage action authorization", () => {
  const source = readFileSync("src/components/orders/order-table.tsx", "utf8");
  assert.match(source, /admin && canApprove && order.status === "SUBMITTED"/);
  assert.match(source, /<OrderApprovalButton orderId=\{order.id\}/);
  assert.match(source, /<CompleteOrderShortageButton orderId=\{order.id\} itemId=\{item.id\}/);
});
