import { slide, type Part } from './row-slide.ts';

export type Drop =
  | { kind: 'section'; from: string; to: string }
  | { kind: 'row'; chat: string; group: string; before: string | null };
export const zoneSelector = '[data-chat-zone],[data-chat-header]';
export type Carried = {
  /** The finger is at `y`: the list makes room, and this is what letting go would do. */
  follow: (y: number) => Drop | undefined;
  end: (change?: () => void) => void;
};

/** A chat or a whole section in the hand, and what its place in the list means. */
export function carry(from: HTMLElement, y: number, grab?: number): Carried {
  const section = from.dataset.chatGroup;
  const zone = (node: HTMLElement) => node.dataset.chatZone ?? '';
  const all = () =>
    [...from.parentElement!.children].filter(
      (node): node is HTMLElement =>
        node instanceof HTMLElement &&
        node.matches(zoneSelector) &&
        node.dataset.chatBand === from.dataset.chatBand &&
        !node.hasAttribute('data-chat-hidden') &&
        node.offsetHeight > 0,
    );
  const held = slide(section ? all().filter((node) => zone(node) === section) : [from], y, grab);
  let lit: HTMLElement | undefined;
  const light = (heading?: HTMLElement) => {
    if (lit === heading) return;
    lit?.removeAttribute('data-son-into');
    heading?.setAttribute('data-son-into', '');
    lit = heading;
  };
  const stay = () => { light(); held.open(); return undefined; };

  function sections(): Drop | undefined {
    const parts = new Map<string, HTMLElement[]>();
    for (const node of all()) {
      const id = zone(node);
      if (id && id !== section) parts.set(id, [...(parts.get(id) ?? []), node]);
    }
    const ids = [...parts.keys()], list: Part[] = [...parts.values()];
    const { now, first } = held.slot(list);
    if (now === first) return stay();
    held.open(list, now);
    return { kind: 'section', from: section!, to: ids[now < first ? now : now - 1] };
  }

  function row(): Drop | undefined {
    const others = all().filter((node) => node !== from);
    const isRow = (node: HTMLElement) => !!node.dataset.codingItem;
    const headings = others.filter((node) => !isRow(node));
    const chat = from.dataset.codingItem, parts = others.map((node) => [node]);
    if (!chat || !others.length) return stay();
    const at = held.slot(parts), now = Math.max(1, at.now);
    const ordered = (heading: HTMLElement) => from.dataset.chatDrag === 'position' && heading.dataset.chatDrag === 'position';
    // A section that is empty, folded or sorted by itself has no place to open. It lights up as a whole.
    const whole = (heading: HTMLElement) =>
      zone(heading) !== zone(from) && (!ordered(heading) || !others.some((node) => isRow(node) && zone(node) === zone(heading)));
    const near = headings.find((heading) => held.over(heading) && whole(heading)) ?? headings.find((heading) => zone(heading) === zone(others[now - 1]));
    if (!near?.dataset.chatDrag) return stay();
    const group = zone(near);
    if (whole(near)) {
      held.open();
      light(near);
      return { kind: 'row', chat, group, before: null };
    }
    if (!ordered(near) || now === at.first) return stay();
    light();
    held.open(parts, now);
    const next = others[now];
    return { kind: 'row', chat, group, before: next && isRow(next) && zone(next) === group ? next.dataset.codingItem! : null };
  }

  return {
    follow(at) {
      if (!from.isConnected) return;
      held.follow(at);
      return section ? sections() : row();
    },
    end(change) {
      light();
      held.end(change);
    },
  };
}
