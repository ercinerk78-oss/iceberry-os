import type { Prisma } from "@prisma/client";
import { withNonHotelMainBranchWhere } from "./branch-visibility";
import { isRoyaltyExcludedHotel, royaltyExcludedHotelNames } from "./finance/royalty-eligibility";

// Reuse the existing hotel classification and confirmed hotel names, without changing branch records.
export const isEvaluationExcludedHotel = isRoyaltyExcludedHotel;

export function evaluationBranchWhere(base: Prisma.BranchWhereInput = {}): Prisma.BranchWhereInput {
  return withNonHotelMainBranchWhere(base, [{ NOT: { OR: royaltyExcludedHotelNames.flatMap(name => [
    { branchName: { equals: name, mode: "insensitive" as const } },
    { branchName: { equals: `${name} Şubesi`, mode: "insensitive" as const } },
  ]) } }]);
}
