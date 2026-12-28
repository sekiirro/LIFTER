/* What the runner and the studio both need to know about an element on a page. */
import { EDGE, type Rect } from '../../lib/tours/engine';

/** The first visible element that carries a tour name. */
export function findPlace(doc: Document, anchor: string): HTMLElement | null {
  for (const el of doc.querySelectorAll<HTMLElement>(
    `[data-tour="${CSS.escape(anchor)}"]`,
  )) {
    const r = el.getBoundingClientRect();
    if (
      r.width > 0 &&
      r.height > 0 &&
      doc.defaultView?.getComputedStyle(el).visibility !== 'hidden'
    )
      return el;
  }
  return null;
}

export const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
};

/** Everything that can cut an element off, nearest first, up to the page itself. */
export function clippers(el: HTMLElement): HTMLElement[] {
  const list: HTMLElement[] = [];
  const view = el.ownerDocument.defaultView;
  for (
    let p = el.parentElement;
    p && p !== el.ownerDocument.body;
    p = p.parentElement
  ) {
    const s = view?.getComputedStyle(p);
    if (s && /(auto|scroll|hidden|clip)/.test(`${s.overflowX} ${s.overflowY}`))
      list.push(p);
  }
  return list;
}

/**
 * Scrolls a place into its own page, box by box. Never `scrollIntoView`: from inside a preview frame that would scroll
 * the window around it as well.
 */
export function bringIn(
  el: HTMLElement,
  {
    smooth,
    room = 0.6,
    at = 0.5,
  }: { smooth: boolean; room?: number; at?: number },
) {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  if (!view) return;
  const behavior: ScrollBehavior = smooth ? 'smooth' : 'auto';
  let moved = 0;
  for (const box of clippers(el)) {
    const s = view.getComputedStyle(box);
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (
      /(auto|scroll)/.test(s.overflowY) &&
      box.scrollHeight > box.clientHeight + 1 &&
      (r.top < b.top || r.bottom > b.bottom)
    ) {
      const by = r.top - b.top - Math.max(EDGE, (b.height - r.height) / 2);
      const was = box.scrollTop;
      box.scrollBy?.({ top: by, behavior });
      moved += Math.max(
        -was,
        Math.min(by, box.scrollHeight - box.clientHeight - was),
      );
    }
    if (
      /(auto|scroll)/.test(s.overflowX) &&
      box.scrollWidth > box.clientWidth + 1 &&
      (r.left < b.left || r.right > b.right)
    )
      box.scrollBy?.({
        left: r.left - b.left - Math.max(EDGE, (b.width - r.width) / 2),
        behavior,
      });
  }
  const r = el.getBoundingClientRect();
  const height = view.innerHeight;
  const tall = r.height > height * room;
  const by =
    r.top - moved - (tall ? height * 0.12 : height * at - r.height / 2);
  if (Math.abs(by) > 1) view.scrollBy?.({ top: by, behavior });
}

/** A bar that stays on top of the page may cover the place after scrolling: move the page out from under it. */
export function uncover(el: HTMLElement, height: number) {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  const r = el.getBoundingClientRect();
  if (!view || typeof doc.elementFromPoint !== 'function') return;
  const x = r.x + Math.min(r.width / 2, 160);
  for (const [y, sign] of [
    [Math.max(r.top, 0) + 3, -1],
    [Math.min(r.bottom, height) - 3, 1],
  ] as const) {
    const top = doc.elementFromPoint(x, y);
    if (!top || el.contains(top) || top.contains(el)) continue;
    let bar: Element | null = top;
    while (bar && !/(fixed|sticky)/.test(view.getComputedStyle(bar).position))
      bar = bar.parentElement;
    if (!bar || bar.contains(el)) continue;
    const b = bar.getBoundingClientRect();
    if (sign < 0 && r.height < height)
      view.scrollBy({ top: r.top - b.bottom - EDGE });
    if (sign > 0 && r.height < height - b.height - EDGE * 2)
      view.scrollBy({ top: r.bottom - b.top + EDGE });
    return;
  }
}
