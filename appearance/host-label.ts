export function hostLabel(
  machine: string | undefined,
  local: string | undefined,
  rows: readonly { machine: string; name: string }[],
) {
  if (!machine || !local) return;
  const row = rows.find((item) => item.machine === machine);
  if (row) return machine === local ? 'Omarchy' : row.name;
}
