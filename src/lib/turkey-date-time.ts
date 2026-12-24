export const TURKEY_TIME_ZONE = "Europe/Istanbul";

export function turkeyDateTime(value: Date | string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "-";
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: TURKEY_TIME_ZONE,
  }).format(date);
}
