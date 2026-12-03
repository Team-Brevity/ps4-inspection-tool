export function withSourceName(
  label: string,
  sourceName: string | undefined,
  sourceCount: number,
): string {
  if (sourceCount < 2 || !sourceName) {
    return label;
  }
  return `${label}, ${sourceName}`;
}
