type Kind = 'loading' | 'failed' | 'unavailable' | 'ready';
/** Why no computer is shown. A failed list is not an empty one. */
export function noComputer(...lists: readonly Kind[]) {
  if (lists.includes('failed')) return 'Couldn’t load your computers. Close this and try again.';
  if (lists.includes('unavailable')) return 'You can’t see the computers here.';
  return lists.includes('loading') ? 'Finding computers…' : 'No computer to show.';
}

// Machine IDs, not connection state or the user's names, identify the tabs.
export function deviceLabels<T extends { machine: string; name: string }>(
  rows: readonly T[],
  local: string | undefined,
) {
  const sorted = [...rows].sort(
    (a, b) =>
      Number(b.machine === local) - Number(a.machine === local) ||
      a.name.localeCompare(b.name) ||
      a.machine.localeCompare(b.machine),
  );
  function distinct(format: (name: string) => string) {
    const used = new Set(['This Pi']);
    return (row: T) => {
      if (row.machine === local) return 'This Pi';
      const base = format(row.name.trim() || 'Computer');
      let label = base;
      for (let n = 2; used.has(label); n++) label = `${base} · ${n}`;
      used.add(label);
      return label;
    };
  }
  const label = distinct((name) => name);
  const tab = distinct((name) => (name === 'MacBookPro' ? 'Mac' : name));
  return sorted.map((row) => ({ ...row, label: label(row), tab: tab(row) }));
}
