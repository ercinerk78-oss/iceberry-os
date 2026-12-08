export function compareMonthlyLeadCounts(counts: readonly number[]) {
  if (counts.some((count) => !Number.isSafeInteger(count) || count < 0)) {
    throw new Error("Monthly lead counts must be non-negative safe integers.");
  }

  // The report's final row is the ongoing month, not a completed observation.
  const completedCounts = counts.slice(0, -1);
  const averageCount = completedCounts.length
    ? completedCounts.reduce((sum, count) => sum + count, 0) / completedCounts.length
    : null;

  return {
    averageCount,
    completedMonthCount: completedCounts.length,
    changes: counts.map((count) => averageCount != null && averageCount > 0
      ? ((count - averageCount) / averageCount) * 100
      : null),
  };
}

const reportDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
});

export function leadReportDateParts(date: Date) {
  const parts = reportDateFormatter.formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  const year = read("year");
  const month = read("month");
  return { year, monthIndex: month - 1, day: read("day"), key: `${year}-${String(month).padStart(2, "0")}` };
}

export function compareCurrentLeadPeriod(dates: readonly Date[], completedMonthKeys: readonly string[], now: Date) {
  const current = leadReportDateParts(now);
  const baselineCounts = new Map<string, number>();
  for (const key of completedMonthKeys) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key) || key >= current.key || baselineCounts.has(key)) {
      throw new Error("Comparison months must be distinct completed months before the current month.");
    }
    baselineCounts.set(key, 0);
  }
  let currentCount = 0;
  for (const date of dates) {
    const period = leadReportDateParts(date);
    if (period.day > current.day) continue;
    if (period.key === current.key && date <= now) currentCount += 1;
    else if (baselineCounts.has(period.key)) baselineCounts.set(period.key, baselineCounts.get(period.key)! + 1);
  }
  const averageCount = baselineCounts.size
    ? [...baselineCounts.values()].reduce((sum, count) => sum + count, 0) / baselineCounts.size
    : null;
  return {
    elapsedDays: current.day,
    completedMonthCount: baselineCounts.size,
    currentCount,
    averageCount,
    change: averageCount != null && averageCount > 0 ? ((currentCount - averageCount) / averageCount) * 100 : null,
  };
}
