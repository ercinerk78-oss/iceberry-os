export function sessionVersionMatches(value: unknown, current: number) {
  const version = value === undefined ? 0 : value;
  return Number.isSafeInteger(version) && Number.isSafeInteger(current)
    && current >= 0 && version === current;
}
