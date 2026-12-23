export type HealthRankingSnapshot = { branchId: string; evaluationMonth: string; score: number | null; coverage: number | null; status: string; revision: number; updatedAt: string };
export function rankBranchHealth(branches: { id: string; branchName: string }[], snapshots: HealthRankingSnapshot[], year: number, sort: "latest" | "annual") {
  const rows = branches.map(branch => {
    const periods = new Map<string, HealthRankingSnapshot>();
    for (const snapshot of snapshots) {
      if (snapshot.branchId !== branch.id || !snapshot.evaluationMonth.startsWith(`${year}-`) || !/^\d{4}-(01|03|05|07|09|11)$/.test(snapshot.evaluationMonth)) continue;
      if (year === 2026 ? snapshot.evaluationMonth !== "2026-11" || snapshot.status !== "TEST_DRAFT" : !["DRAFT", "APPROVED", "LOCKED", "FINALIZED"].includes(snapshot.status)) continue;
      const previous = periods.get(snapshot.evaluationMonth);
      if (!previous || snapshot.revision > previous.revision || snapshot.revision === previous.revision && snapshot.updatedAt > previous.updatedAt) periods.set(snapshot.evaluationMonth, snapshot);
    }
    const ordered = [...periods.values()].sort((a, b) => b.evaluationMonth.localeCompare(a.evaluationMonth));
    const valid = ordered.filter(row => row.score != null && Number.isFinite(row.score) && row.score >= 0 && row.score <= 100 && row.coverage != null && row.coverage >= 80);
    const latest = ordered[0] ?? null;
    const latestScore = latest && valid.includes(latest) ? latest.score : null;
    const annualScore = valid.length ? Number((valid.reduce((sum, row) => sum + row.score!, 0) / valid.length).toFixed(2)) : null;
    return { ...branch, latestMonth: latest?.evaluationMonth ?? null, latestScore, annualScore, periodCount: valid.length, updatedAt: latest?.updatedAt ?? null };
  });
  return rows.sort((a, b) => {
    const left = sort === "annual" ? a.annualScore : a.latestScore;
    const right = sort === "annual" ? b.annualScore : b.latestScore;
    return left == null && right != null ? 1 : right == null && left != null ? -1 : left != null && right != null && left !== right ? right - left : a.branchName.localeCompare(b.branchName, "tr");
  });
}
