// A mouse drags a row by its link. The browser owns that drag, so a row can also go into a message as a mention, but
// its own picture is a box with the whole address. Here the picture is empty: inside the sidebar the row itself is
// carried (row-slide.ts), and elsewhere a small label with the name follows the mouse.
const ROW = 'a[data-coding-row]';

export type LinkDrag = {
  /** The row the link moves, or nothing if it stays where it is. */
  pick: (link: HTMLElement) => HTMLElement | undefined;
  /** The mouse is over the sidebar. `grab` is how far below the top of the row it took hold. */
  over: (x: number, y: number, grab: number) => void;
  /** It left the sidebar, and may come back. */
  out: () => void;
  drop: (x: number, y: number, grab: number) => void;
  end: () => void;
};

const inside = (rail: HTMLElement, event: DragEvent) => event.target instanceof Node && rail.contains(event.target);
const linkOf = (rail: HTMLElement, event: DragEvent) =>
  inside(rail, event) && event.target instanceof Element ? (event.target.closest<HTMLElement>(ROW) ?? undefined) : undefined;

export function bindLinkDrag(rail: HTMLElement, drag: LinkDrag): () => void {
  const doc = rail.ownerDocument;
  let grab: number | undefined;
  const start = (event: DragEvent) => {
    grab = undefined;
    const link = event.defaultPrevented ? undefined : linkOf(rail, event);
    const row = link && drag.pick(link);
    if (!row || !event.dataTransfer) return;
    grab = event.clientY - row.getBoundingClientRect().top;
    event.dataTransfer.effectAllowed = 'copyMove';
  };
  const over = (event: DragEvent) => {
    if (grab === undefined) return;
    if (!inside(rail, event)) return drag.out();
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    drag.over(event.clientX, event.clientY, grab);
  };
  // Out of the window there is no other element to enter.
  const leave = (event: DragEvent) => {
    if (grab !== undefined && !event.relatedTarget) drag.out();
  };
  const drop = (event: DragEvent) => {
    if (grab === undefined || !inside(rail, event)) return;
    event.preventDefault();
    event.stopPropagation();
    const at = grab;
    grab = undefined;
    drag.drop(event.clientX, event.clientY, at);
  };
  const end = () => {
    if (grab === undefined) return;
    grab = undefined;
    drag.end();
  };
  // Pi marks the drag copy-only from above the sidebar, so this runs after it. The first move over another element
  // comes as an enter, with no over.
  window.addEventListener('dragstart', start);
  doc.addEventListener('dragenter', over, true);
  doc.addEventListener('dragover', over, true);
  doc.addEventListener('dragleave', leave, true);
  doc.addEventListener('drop', drop, true);
  doc.addEventListener('dragend', end, true);
  return () => {
    end();
    window.removeEventListener('dragstart', start);
    doc.removeEventListener('dragenter', over, true);
    doc.removeEventListener('dragover', over, true);
    doc.removeEventListener('dragleave', leave, true);
    doc.removeEventListener('drop', drop, true);
    doc.removeEventListener('dragend', end, true);
  };
}

/** The label beside the mouse for every link of the sidebar, also one that has no other place to go. */
export function bindDragLabel(rail: HTMLElement): () => void {
  const doc = rail.ownerDocument;
  // A browser only takes a picture that is there already.
  const empty = new Image();
  empty.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const label = doc.createElement('div');
  label.setAttribute('data-son-drag-label', '');
  label.ariaHidden = 'true';
  let dragging = false;
  let frame = 0;
  const end = () => {
    dragging = false;
    cancelAnimationFrame(frame);
    label.remove();
  };
  const start = (event: DragEvent) => {
    const link = event.defaultPrevented ? undefined : linkOf(rail, event);
    if (!link || !event.dataTransfer) return;
    event.dataTransfer.setDragImage(empty, 0, 0);
    label.textContent = (link.querySelector('[data-coding-row-name]') ?? link).textContent;
    dragging = true;
  };
  const over = (event: DragEvent) => {
    if (!dragging) return;
    const { clientX: x, clientY: y } = event, home = inside(rail, event);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (home && rail.querySelector('[data-son-lifted]')) return label.remove();
      if (!label.isConnected) doc.body.append(label);
      label.style.translate = `${x + 14}px ${y + 10}px`;
    });
  };
  const leave = (event: DragEvent) => {
    if (!dragging || event.relatedTarget) return;
    cancelAnimationFrame(frame);
    label.remove();
  };
  window.addEventListener('dragstart', start);
  doc.addEventListener('dragenter', over, true);
  doc.addEventListener('dragover', over, true);
  doc.addEventListener('dragleave', leave, true);
  doc.addEventListener('drop', end, true);
  doc.addEventListener('dragend', end, true);
  return () => {
    end();
    window.removeEventListener('dragstart', start);
    doc.removeEventListener('dragenter', over, true);
    doc.removeEventListener('dragover', over, true);
    doc.removeEventListener('dragleave', leave, true);
    doc.removeEventListener('drop', end, true);
    doc.removeEventListener('dragend', end, true);
  };
}
