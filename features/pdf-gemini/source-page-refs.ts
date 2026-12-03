export type PageRef = {
  sourceIndex: number;
  page: number;
};

export function sourcePageRefs(pageCounts: readonly number[]): PageRef[] {
  const refs: PageRef[] = [];
  pageCounts.forEach((count, sourceIndex) => {
    for (let page = 1; page <= count; page += 1) {
      refs.push({ sourceIndex, page });
    }
  });
  return refs;
}
