import assert from "node:assert/strict";
import test from "node:test";
import { candidateFilterConditions } from "./candidate-filters";

test("empty and all selections add no database filters", () => {
  assert.deepEqual(candidateFilterConditions({}), []);
  assert.deepEqual(candidateFilterConditions({ city: "Tümü", status: "Tümü", temperature: "Tümü" }), []);
});

test("city status and temperature are exact case-insensitive database conditions", () => {
  assert.deepEqual(candidateFilterConditions({ city: " İstanbul ", status: "Yeni Lead", temperature: "Soğuk" }), [
    { city: { equals: "İstanbul", mode: "insensitive" } },
    { status: { equals: "Yeni Lead", mode: "insensitive" } },
    { temperature: { equals: "Soğuk", mode: "insensitive" } },
  ]);
});

test("multiple concepts match either primary or linked concept with OR while other filters remain AND", () => {
  const conditions = candidateFilterConditions({ city: "Ankara", concept: ["Cafe", "Corner"] });
  assert.equal(conditions.length, 2);
  assert.equal((conditions[1].OR as unknown[]).length, 4);
  assert.deepEqual(candidateFilterConditions({ concept: "Cafe" }), candidateFilterConditions({ concept: ["Cafe"] }));
});
