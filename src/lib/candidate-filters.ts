import type { Prisma } from "@prisma/client";

export type CandidateFilters = { city?: string; status?: string; temperature?: string; concept?: string | string[] };

export function candidateFilterConditions(filters: CandidateFilters): Prisma.FranchiseCandidateWhereInput[] {
  const conditions: Prisma.FranchiseCandidateWhereInput[] = [];
  for (const field of ["city", "status", "temperature"] as const) {
    const value = filters[field]?.trim();
    if (value && value !== "Tümü") conditions.push({ [field]: { equals: value, mode: "insensitive" } });
  }
  const concepts = (Array.isArray(filters.concept) ? filters.concept : [filters.concept]).filter((name): name is string => !!name?.trim());
  if (concepts.length) conditions.push({ OR: concepts.flatMap((name) => [
    { interestedConcept: { equals: name, mode: "insensitive" as const } },
    { concepts: { some: { concept: { name: { equals: name, mode: "insensitive" as const } } } } },
  ]) });
  return conditions;
}
