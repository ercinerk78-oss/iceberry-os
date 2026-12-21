import type { Prisma } from "@prisma/client";

import { AppShell } from "@/components/app-shell";
import { CandidateList } from "@/components/candidates/candidate-list";
import { activeCandidateWhere } from "@/lib/active-records";
import { toCandidate } from "@/lib/candidates";
import { prisma } from "@/lib/prisma";
import { containsInsensitive, phoneDigits } from "@/lib/search";
import { candidateScoreDistribution } from "@/lib/candidate-score-distribution";
import { candidateFilterConditions } from "@/lib/candidate-filters";

export const dynamic = "force-dynamic";

const CANDIDATE_LIST_LIMIT = 250;
const LIST_INTERACTION_LIMIT = 1;
const LIST_TASK_LIMIT = 5;

type Params = {
  q?: string;
  status?: string;
  followUp?: string;
  view?: string;
  tag?: string | string[];
  city?: string;
  temperature?: string;
  concept?: string | string[];
  score?: string;
};

export default async function CandidatesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const referenceNow = new Date();
  const q = params.q?.trim();
  const digits = phoneDigits(q);
  const view = params.view === "passive" ? "passive" : "active";
  const selectedTags = (Array.isArray(params.tag) ? params.tag : [params.tag]).filter((tag): tag is string => !!tag?.trim());
  const filterConditions = candidateFilterConditions(params);
  const searchWhere: Prisma.FranchiseCandidateWhereInput | undefined = q
    ? {
        OR: [
          { fullName: containsInsensitive(q) },
          { phone: containsInsensitive(q) },
          ...(digits ? [{ phone: containsInsensitive(digits) }] : []),
          { email: containsInsensitive(q) },
          { city: containsInsensitive(q) },
          { district: containsInsensitive(q) },
          { investmentBudget: containsInsensitive(q) },
          { interestedConcept: containsInsensitive(q) },
          { generalNotes: containsInsensitive(q) },
          {
            interactions: {
              some: {
                OR: [
                  { title: containsInsensitive(q) },
                  { description: containsInsensitive(q) },
                  { nextAction: containsInsensitive(q) },
                ],
              },
            },
          },
          { concepts: { some: { concept: { name: containsInsensitive(q) } } } },
          { tags: { some: { tag: { name: containsInsensitive(q) } } } },
        ],
      }
    : undefined;
  const viewWhere: Prisma.FranchiseCandidateWhereInput =
    view === "passive"
      ? { AND: [{ archivedAt: { not: null } }, ...(searchWhere ? [searchWhere] : [])] }
      : activeCandidateWhere(searchWhere);
  const taggedWhere: Prisma.FranchiseCandidateWhereInput = selectedTags.length
    ? { AND: [viewWhere, { tags: { some: { tag: { OR: selectedTags.map((name) => ({ name: { equals: name, mode: "insensitive" as const } })) } } } }] }
    : viewWhere;
  const candidateWhere: Prisma.FranchiseCandidateWhereInput = { AND: [taggedWhere, ...filterConditions] };

  const [records, concepts, availableLocations, activeCount, passiveCount, scoreRecords, tags, filterRecords] = await Promise.all([
    prisma.franchiseCandidate.findMany({
      where: candidateWhere,
      include: {
        interactions: { orderBy: { interactionDate: "desc" }, take: LIST_INTERACTION_LIMIT },
        tasks: { orderBy: { dueDate: "asc" }, take: LIST_TASK_LIMIT },
        concepts: { include: { concept: true } },
        tags: { include: { tag: true } },
      },
      orderBy: [{ qualificationScore: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "asc" }],
      ...(q || selectedTags.length || filterConditions.length ? {} : { take: CANDIDATE_LIST_LIMIT }),
    }),
    prisma.concept.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.candidateLocation.findMany({
      where: { archivedAt: null },
      select: { id: true, name: true, city: true, district: true },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.franchiseCandidate.count({ where: activeCandidateWhere() }),
    prisma.franchiseCandidate.count({ where: { archivedAt: { not: null } } }),
    prisma.franchiseCandidate.findMany({
      where: view === "passive" ? { archivedAt: { not: null } } : activeCandidateWhere(),
      select: { qualificationScore: true },
    }),
    prisma.candidateTag.findMany({
      where: { candidates: { some: { candidate: view === "passive" ? { archivedAt: { not: null } } : activeCandidateWhere() } } },
      select: { name: true },
      orderBy: { name: "asc" },
    }),
    prisma.franchiseCandidate.findMany({
      where: view === "passive" ? { archivedAt: { not: null } } : activeCandidateWhere(),
      select: { city: true, status: true, temperature: true, interestedConcept: true },
    }),
  ]);

  return (
    <AppShell activeHref="/candidates" eyebrow="Franchise CRM" title={view === "passive" ? "Pasif Franchise Adayları" : "Franchise Adayları"}>
      <CandidateList
        candidates={records.map(toCandidate)}
        conceptOptions={[...concepts.map((concept) => concept.name), ...filterRecords.map((record) => record.interestedConcept)]}
        filterOptions={filterRecords}
        initialCity={params.city}
        initialScoreRange={params.score}
        initialTemperature={params.temperature}
        initialConcepts={Array.isArray(params.concept) ? params.concept : params.concept ? [params.concept] : []}
        tagOptions={tags.map((tag) => tag.name)}
        availableLocations={availableLocations}
        initialQuery={q ?? ""}
        initialTags={selectedTags}
        serverSearch
        totalScoreDistribution={candidateScoreDistribution(scoreRecords)}
        initialStatus={params.status}
        initialFollowUp={params.followUp}
        referenceNow={referenceNow.getTime()}
        view={view}
        activeCount={activeCount}
        passiveCount={passiveCount}
      />
    </AppShell>
  );
}
