import { customized, type SectionView, type SectionViews } from './section-plan.ts';

// A stored view can only change how admitted rows are displayed, never their membership.
export function parseViews(value: unknown): SectionViews | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const entries = Object.entries(value);
  // Up to 256 private groups plus the empty ID for Recent Chat.
  if (entries.length > 257) return;
  const views: Record<string, SectionView> = {};
  for (const [id, view] of entries) {
    if (!/^[a-z0-9-]{0,40}$/i.test(id) || !view || typeof view !== 'object') return;
    const { sort, filter } = view;
    if (sort !== 'manual' && sort !== 'recent' && sort !== 'name') return;
    if (filter !== 'all' && filter !== 'unread') return;
    views[id] = { sort, filter };
  }
  return views;
}

export function updateView(
  views: SectionViews,
  groups: readonly { id: string }[],
  id: string,
  next: SectionView,
): SectionViews {
  const valid = new Set(['', ...groups.map((g) => g.id)]);
  const result = Object.fromEntries(Object.entries(views).filter(([key]) => valid.has(key) && key !== id));
  if (customized(next)) result[id] = next;
  return result;
}
