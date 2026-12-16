import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { candidateScoreDistribution } from "./candidate-score-distribution";

const scored = (scores: (number | null)[]) => scores.map(qualificationScore => ({ qualificationScore }));

test("all candidates contribute beyond the displayed 250 rows", () => {
  const candidates = scored([...Array<number>(250).fill(8), ...Array<number>(135).fill(2)]);
  assert.deepEqual(candidateScoreDistribution(candidates), {
    score1To3: 135, score4To5: 0, score6To7: 0, score8To10: 250,
  });
});

test("page counts scores independently of search and row limit, scoped to active or passive view", () => {
  const page = readFileSync("src/app/candidates/page.tsx", "utf8");
  const list = readFileSync("src/components/candidates/candidate-list.tsx", "utf8");
  assert.match(page, /where: view === "passive" \? \{ archivedAt: \{ not: null \} \} : activeCandidateWhere\(\),\s+select: \{ qualificationScore: true \},\s+\}\)/);
  assert.match(page, /totalScoreDistribution=\{candidateScoreDistribution\(scoreRecords\)\}/);
  assert.match(list, /scoreDistribution = totalScoreDistribution \?\? candidateScoreDistribution/);
});

test("score ranges include each boundary exactly once and ignore missing or invalid scores", () => {
  assert.deepEqual(candidateScoreDistribution(scored([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, null, 0, 11, 8.5, NaN])), {
    score1To3: 3, score4To5: 2, score6To7: 2, score8To10: 3,
  });
});

test("counts follow the displayed selection and reflect changed scores without retaining old totals", () => {
  const candidates = scored([8, 8, 9, 10, 9, 10]);
  assert.equal(candidateScoreDistribution(candidates).score8To10, 6);
  assert.equal(candidateScoreDistribution(candidates.slice(0, 4)).score8To10, 4);
  candidates[4].qualificationScore = 6;
  candidates[5].qualificationScore = null;
  assert.equal(candidateScoreDistribution(candidates).score8To10, 4);
  assert.deepEqual(candidateScoreDistribution([]), { score1To3: 0, score4To5: 0, score6To7: 0, score8To10: 0 });
});
