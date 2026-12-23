export function rankMainHealth<T extends { id: string; branchId: string; score: unknown; calculatedAt: Date; branch: { branchName: string } }>(snapshots: T[], year: number, sort: "latest" | "annual") {
  const ordered = [...snapshots].sort((a, b) => b.calculatedAt.getTime() - a.calculatedAt.getTime() || b.id.localeCompare(a.id));
  const latest = new Map<string, T>();
  const monthly = new Map<string, Map<string, number>>();
  const periodFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit" });
  for (const row of ordered) {
    if (!latest.has(row.branchId)) latest.set(row.branchId, row);
    const period = periodFormat.format(row.calculatedAt);
    const value = row.score == null ? NaN : Number(row.score);
    if (!period.startsWith(`${year}-`) || !Number.isFinite(value) || value < 0 || value > 100) continue;
    const months = monthly.get(row.branchId) ?? new Map<string, number>();
    if (!months.has(period)) months.set(period, value);
    monthly.set(row.branchId, months);
  }
  return [...latest.values()].map(row => {
    const scores = [...(monthly.get(row.branchId)?.values() ?? [])];
    return { ...row, annualScore: scores.length ? Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(2)) : null, annualPeriodCount: scores.length };
  }).sort((a, b) => {
    const left = sort === "annual" ? a.annualScore : a.score == null ? null : Number(a.score);
    const right = sort === "annual" ? b.annualScore : b.score == null ? null : Number(b.score);
    return left == null && right != null ? 1 : right == null && left != null ? -1 : left != null && right != null && left !== right ? right - left : a.branch.branchName.localeCompare(b.branch.branchName, "tr");
  });
}
