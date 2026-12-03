export function detailComponentChoices(
  drawings: readonly { name?: string }[],
  linked: readonly string[],
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();

  function add(name: string | undefined) {
    if (!name || name.trim() === "" || seen.has(name)) {
      return;
    }
    seen.add(name);
    names.push(name);
  }

  for (const drawing of drawings) {
    add(drawing.name);
  }
  for (const name of linked) {
    add(name);
  }
  return names;
}

export function detailCaption(
  components: readonly string[] | undefined,
  page: number,
): string {
  if (!components || components.length === 0) {
    return `Page ${page}`;
  }
  return `${components.join(", ")}, page ${page}`;
}
