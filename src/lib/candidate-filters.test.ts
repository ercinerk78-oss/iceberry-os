import assert from "node:assert/strict";
import test from "node:test";
import { candidateFilterConditions } from "./candidate-filters";
import { candidateMatchesScoreRange } from "./candidate-score-distribution";
import { readFileSync } from "node:fs";

test("score buttons map each boundary to an inclusive server range", () => {
  for (const [range, min, max] of [["1-3", 1, 3], ["4-5", 4, 5], ["6-7", 6, 7], ["8-10", 8, 10]] as const) {
    assert.deepEqual(candidateFilterConditions({ score: range }), [{ qualificationScore: { gte: min, lte: max } }]);
    assert.equal(candidateMatchesScoreRange(min, range), true);
    assert.equal(candidateMatchesScoreRange(max, range), true);
    assert.equal(candidateMatchesScoreRange(min - 1, range), false);
    assert.equal(candidateMatchesScoreRange(max + 1, range), false);
    assert.equal(candidateMatchesScoreRange(null, range), false);
  }
  assert.deepEqual(candidateFilterConditions({ score: "invalid" }), []);
});

test("score filtering is not capped at 250 and combines with the other conditions", () => {
  const scores = [...Array<number>(300).fill(2), 8, 9, 10];
  assert.equal(scores.filter(score => candidateMatchesScoreRange(score, "1-3")).length, 300);
  assert.equal(candidateFilterConditions({ score: "8-10", city: "Ankara", status: "Yeni Lead", temperature: "Sıcak", concept: "Cafe" }).length, 5);
  const page = readFileSync("src/app/candidates/page.tsx", "utf8");
  const list = readFileSync("src/components/candidates/candidate-list.tsx", "utf8");
  assert.match(page, /filterConditions.length \? \{\} : \{ take: CANDIDATE_LIST_LIMIT \}/);
  assert.match(list, /params.set\("score", filters.score\)/);
  assert.match(list, /params.delete\("score"\)/);
  assert.match(list, /aria-pressed=\{selected === label\}/);
  assert.match(list, /current === range \? "" : range/);
  assert.match(list, /setScoreRange\(""\)/);
});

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
