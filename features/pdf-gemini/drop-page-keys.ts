export function dropPageKeys<T>(
  record: Record<string, T>,
  sheetId: string,
  pageIndex: number,
): Record<string, T> {
  const prefix = `${sheetId}:`;
  const next: Record<string, T> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!key.startsWith(prefix)) {
      next[key] = value;
      continue;
    }
    const rest = key.slice(prefix.length);
    const colon = rest.indexOf(":");
    const index = colon < 0 ? Number.NaN : Number(rest.slice(0, colon));
    if (!Number.isInteger(index)) {
      next[key] = value;
      continue;
    }
    if (index === pageIndex) {
      continue;
    }
    if (index > pageIndex) {
      next[`${prefix}${index - 1}${rest.slice(colon)}`] = value;
      continue;
    }
    next[key] = value;
  }
  return next;
}

export function valuesOnPage<T>(
  record: Record<string, T>,
  sheetId: string,
  pageIndex: number,
): T[] {
  const prefix = `${sheetId}:${pageIndex}:`;
  const values: T[] = [];
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith(prefix)) {
      values.push(value);
    }
  }
  return values;
}
