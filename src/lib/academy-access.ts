import type { Prisma } from "@prisma/client";

export function academyProgramScope(userId: string, role: string, branchIds: readonly string[] | null): Prisma.TrainingProgramWhereInput {
  const branchScoped = role === "BRANCH_OWNER" || role === "BRANCH_MANAGER";
  return {
    archivedAt: null,
    ...(branchScoped ? {
      status: "PUBLISHED",
      assignments: { some: { OR: [{ userId }, ...(branchIds?.length ? [{ branchId: { in: [...branchIds] } }] : [])] } },
    } : {}),
  };
}
