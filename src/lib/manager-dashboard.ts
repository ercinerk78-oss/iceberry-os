import { candidateScoreRanges } from "./candidate-score-distribution";
import type { Permission } from "./permissions";

export const managerDashboardLinks = [
  { id: "appointments", title: "Randevular", href: "/appointments/list", permission: "appointments" },
  { id: "candidates", title: "Franchise Adayları", href: "/candidates", permission: "candidates" },
  { id: "reports", title: "Lead Raporları", href: "/reports", permission: "reports" },
  { id: "machines", title: "Konsinye Makineler", href: "/warehouse/machines", permission: "machines.view" },
  { id: "health", title: "Şube Sağlık Puanları", href: "/operations/health", permission: "operations" },
  { id: "revenues", title: "Şube Ciroları", href: "/branch-revenues", permission: "branch_revenue" },
  { id: "purchases", title: "Satın Alma Siparişleri", href: "/procurement/orders", permission: "procurement" },
  { id: "stock", title: "Stok", href: "/warehouse/stock", permission: "warehouse" },
] as const satisfies readonly { id: string; title: string; href: string; permission: Permission }[];

export type CandidateScoreGroup = { qualificationScore: number | null; _count: { _all: number } };

export function managerCandidateScores(groups: CandidateScoreGroup[]) {
  return {
    total: groups.reduce((sum, group) => sum + group._count._all, 0),
    unscored: groups.filter(group => group.qualificationScore === null).reduce((sum, group) => sum + group._count._all, 0),
    ranges: Object.entries(candidateScoreRanges).map(([label, [min, max]]) => ({
      label, count: groups.filter(group => group.qualificationScore !== null && Number.isInteger(group.qualificationScore) && group.qualificationScore >= min && group.qualificationScore <= max).reduce((sum, group) => sum + group._count._all, 0),
      href: `/candidates?score=${label}`,
    })),
  };
}
