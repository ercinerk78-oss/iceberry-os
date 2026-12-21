import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync("src/app/candidates/page.tsx", "utf8");
const list = readFileSync("src/components/candidates/candidate-list.tsx", "utf8");

test("candidate search applies database filters before an unbounded search result", () => {
  assert.match(page, /where: candidateWhere/);
  assert.match(page, /q \|\| selectedTags.length \? \{\} : \{ take: CANDIDATE_LIST_LIMIT \}/);
  for (const field of ["fullName", "phone", "email", "city", "district", "generalNotes"]) {
    assert.ok(page.includes(`${field}: containsInsensitive(q)`));
  }
  assert.match(page, /activeCandidateWhere\(searchWhere\)/);
  assert.match(page, /archivedAt: \{ not: null \}.*searchWhere/);
});

test("tag options cover linked candidates beyond the table limit and selection queries all matches", () => {
  assert.match(page, /prisma.candidateTag.findMany/);
  assert.match(page, /candidates: \{ some: \{ candidate: view === "passive"/);
  assert.match(page, /tags: \{ some: \{ tag: \{ OR: selectedTags.map/);
  assert.match(page, /tagOptions=\{tags.map/);
  assert.match(list, /params.append\("tag", tag\)/);
  assert.match(list, /params.delete\("tag"\)/);
  assert.match(list, /serverSearch \|\| !selectedTags.length/);
});

test("default bounded candidate selection sorts scores before limiting and puts missing scores last", () => {
  assert.match(page, /orderBy: \[\{ qualificationScore: \{ sort: "desc", nulls: "last" \} \}, \{ createdAt: "desc" \}, \{ id: "asc" \}\]/);
});

test("search navigates to the server and does not discard matches from older notes", () => {
  assert.match(page, /serverSearch/);
  assert.match(list, /params.set\("q", query.trim\(\)\)/);
  assert.match(list, /params.delete\("q"\)/);
  assert.match(list, /router.replace/);
  assert.match(list, /window.clearTimeout\(timer\)/);
  assert.match(list, /serverSearch \|\| !q \|\| text.includes\(q\)/);
});
