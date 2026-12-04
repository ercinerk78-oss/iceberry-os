import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("central review selects saved order notes and renders them between shortages and products", () => {
  const page = readFileSync(new URL("../app/orders/admin/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /notes: true/);
  assert.match(page, /order\.notes\?\.trim\(\)/);
  assert.ok(page.indexOf("Eksik Sevk / Borçlu Ürünler") < page.indexOf('id="order-notes-title"'));
  assert.ok(page.indexOf('id="order-notes-title"') < page.indexOf("<CardTitle>Ürünler</CardTitle>"));
  assert.match(page, /whitespace-pre-wrap/);
  assert.match(page, /\{order.notes\}/);
  assert.doesNotMatch(page, /dangerouslySetInnerHTML/);
});
