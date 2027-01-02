// Apply only the choices changed locally. An unchanged checkbox belongs to the latest revision.
export function rebaseSelection(
  original: readonly string[],
  chosen: readonly string[],
  latest: readonly string[],
  available: readonly string[],
) {
  const before = new Set(original);
  const wanted = new Set(chosen);
  const valid = new Set(available);
  const result = new Set(latest);
  for (const id of before) if (!wanted.has(id)) result.delete(id);
  for (const id of wanted) if (!before.has(id)) result.add(id);
  return [...result].filter((id) => valid.has(id));
}
