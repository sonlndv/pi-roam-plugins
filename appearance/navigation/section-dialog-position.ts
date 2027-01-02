/** A trigger must be live, nonempty, and intersect the visible rail and viewport. */
export function visibleSectionOrigin(anchor: HTMLElement | null | undefined) {
  const viewport = anchor?.ownerDocument.defaultView;
  if (!anchor?.isConnected || !viewport || anchor.checkVisibility?.({ visibilityProperty: true }) === false) return;
  const b = anchor.getBoundingClientRect();
  if (!(b.width > 0 && b.height > 0)) return;
  const rail = anchor.closest('[data-coding-rail-scroll]')?.getBoundingClientRect();
  const left = Math.max(0, b.left, rail?.left ?? 0);
  const top = Math.max(0, b.top, rail?.top ?? 0);
  const right = Math.min(viewport.innerWidth, b.right, rail?.right ?? viewport.innerWidth);
  const bottom = Math.min(viewport.innerHeight, b.bottom, rail?.bottom ?? viewport.innerHeight);
  if (right > left && bottom > top) return { left, top, right, bottom };
}

export function sectionDialogPosition(
  b: ReturnType<typeof visibleSectionOrigin>,
  viewport: Pick<Window, 'innerWidth' | 'innerHeight'>,
  size: { width: number; height: number },
  rtl: boolean,
) {
  const { innerWidth: width, innerHeight: height } = viewport;
  const { width: w, height: h } = size;
  const margin = 8, gap = 4;
  const clamp = (value: number, view: number, extent: number) => Math.max(margin, Math.min(view - extent - margin, value));
  return {
    left: clamp(b ? (rtl ? b.left : b.right - w) : (width - w) / 2, width, w),
    top: clamp(b ? (b.bottom + gap + h + margin <= height ? b.bottom + gap : b.top - h - gap) : (height - h) / 2, height, h),
  };
}
