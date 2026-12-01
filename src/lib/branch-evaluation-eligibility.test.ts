import test from "node:test";
import assert from "node:assert/strict";
import { evaluationBranchWhere, isEvaluationExcludedHotel } from "./branch-evaluation-eligibility";
import { royaltyExcludedHotelNames } from "./finance/royalty-eligibility";

test("evaluation excludes all confirmed hotels even if their concept is incorrect", () => {
  for (const name of royaltyExcludedHotelNames) {
    assert.equal(isEvaluationExcludedHotel({ branchName: `${name} Şubesi`, concept: "Cafe" }), true);
    assert.equal(isEvaluationExcludedHotel({ branchName: `  ${name.toLocaleUpperCase("tr-TR")} ŞUBESİ  ` }), true);
  }
  for (const concept of ["HOTEL", "otel", "Hotel", "HOTEL_KIOSK", "OTEL_KIOSK"]) assert.equal(isEvaluationExcludedHotel({ branchName: "Yeni şube", concept }), true);
  assert.equal(isEvaluationExcludedHotel({ branchName: "İCEBERRY MUĞLA ORTACA ŞUBESİ", concept: "Cafe" }), false);
});
test("hotel query preserves authorization scope and existing search conditions", () => {
  const where = evaluationBranchWhere({ id: { in: ["assigned"] }, archivedAt: null, AND: [{ city: "Antalya" }], OR: [{ branchName: { contains: "iceberry" } }] });
  assert.deepEqual(where.id, { in: ["assigned"] });
  assert.deepEqual(where.OR, [{ branchName: { contains: "iceberry" } }]);
  assert.equal(where.archivedAt, null);
  assert.deepEqual((where.AND as unknown[])[0], { city: "Antalya" });
  const filters = JSON.stringify(where.AND);
  assert.ok(filters.includes("HOTEL"));
  for (const name of royaltyExcludedHotelNames) assert.ok(filters.includes(name));
});
