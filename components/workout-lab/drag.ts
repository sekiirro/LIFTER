/*
 * Moving exercises and days by hand. A small label travels with the finger, a gap opens where it will land, and what is
 * dropped goes on from the hand. Every move also has a key and a menu entry.
 */
import type { Id } from '../../lib/workout-lab/types';
import { moveTo, shiftDay } from './actions';
import { capture, from as from_, MOVE, reduced } from './motion';
import type { Lab } from './store';
import { exercises } from './words';

type Aim = { day: Id; at: number | null; node: HTMLElement } | null;

export function dragItems(
  start: React.PointerEvent<HTMLElement>,
  lab: Lab,
  ids: ReadonlySet<Id>,
  tapped?: () => void,
) {
  if (start.button) return;
  const grip = start.currentTarget;
  const root = grip.closest<HTMLElement>('.ec')!;
  const from = { x: start.clientX, y: start.clientY };
  let now = { ...from },
    frame = 0,
    aim: Aim = null,
    label: HTMLElement | null = null;
  const shifted: HTMLElement[] = [];
  const rows = () =>
    [...root.querySelectorAll<HTMLElement>('[data-row]')].filter((r) =>
      ids.has(r.dataset.row!),
    );
  const height = grip.closest<HTMLElement>('[data-row]')?.offsetHeight ?? 44;
  const settle = () => {
    for (const n of shifted.splice(0)) n.style.transform = '';
    root
      .querySelectorAll('[data-over]')
      .forEach((n) => n.removeAttribute('data-over'));
  };
  const lift = () => {
    label = document.createElement('div');
    label.className = 'ec-hand';
    label.setAttribute('aria-hidden', 'true');
    label.textContent =
      ids.size === 1
        ? lab.nameOf(lab.item([...ids][0]!)?.item.ex ?? '')
        : exercises(ids.size, lab.get().locale);
    root.append(label);
    for (const r of rows()) r.dataset.lifted = '';
    document.documentElement.dataset.ecDrag = 'item';
  };
  const look = () => {
    const stack = document
      .elementsFromPoint(now.x, now.y)
      .filter((n) => !label?.contains(n));
    const zone =
      stack
        .map((n) => n.closest<HTMLElement>('[data-drop-day]'))
        .find(Boolean) ?? null;
    const day =
      zone && lab.get().program.days.find((d) => d.id === zone.dataset.dropDay);
    if (!zone || !day || day.kind === 'rest') {
      settle();
      if (zone && day) zone.setAttribute('data-over', 'no');
      aim = null;
      return;
    }
    const list = [
      ...zone.querySelectorAll<HTMLElement>('[data-row], [data-line]'),
    ];
    let at: number | null =
      list.length || !zone.hasAttribute('data-drop-end') ? list.length : null;
    for (let i = 0; i < list.length; i++) {
      const r = list[i]!.getBoundingClientRect();
      const moved = shifted.includes(list[i]!) ? height : 0;
      if (now.y < r.top - moved + r.height / 2) {
        at = i;
        break;
      }
    }
    if (aim?.day === day.id && aim.at === at && aim.node === zone) return;
    settle();
    aim = { day: day.id, at, node: zone };
    zone.setAttribute('data-over', '');
    if (reduced() || !zone.hasAttribute('data-sheet')) {
      list[at ?? 0]?.setAttribute('data-over', 'before');
      return;
    }
    for (const n of list.slice(at ?? list.length)) {
      n.style.transform = `translateY(${height}px)`;
      shifted.push(n);
    }
  };
  const paint = () => {
    frame = 0;
    if (!label) return;
    const rtl = lab.get().locale === 'ar';
    label.style.transform = `translate(${now.x + (rtl ? -14 - label.offsetWidth : 14)}px, ${now.y + 10}px)`;
    const scroller = document
      .elementsFromPoint(now.x, now.y)
      .map((n) => n.closest<HTMLElement>('[data-scroll]'))
      .find(Boolean);
    if (scroller) {
      const r = scroller.getBoundingClientRect();
      const by =
        now.y < r.top + 56
          ? now.y - r.top - 56
          : now.y > r.bottom - 56
            ? now.y - r.bottom + 56
            : 0;
      if (by) {
        scroller.scrollTop += by / 5;
        frame = requestAnimationFrame(paint);
      }
    }
    look();
  };
  const move = (e: PointerEvent) => {
    now = { x: e.clientX, y: e.clientY };
    if (!label) {
      if (Math.hypot(now.x - from.x, now.y - from.y) < 5) return;
      lift();
    }
    e.preventDefault();
    frame ||= requestAnimationFrame(paint);
  };
  const end = (drop: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', stop);
    window.removeEventListener('keydown', key, true);
    cancelAnimationFrame(frame);
    const goal = drop ? aim : null;
    if (goal) capture();
    settle();
    for (const r of rows()) delete r.dataset.lifted;
    delete document.documentElement.dataset.ecDrag;
    const hand = label;
    label = null;
    if (!hand) {
      if (drop) tapped?.();
      return;
    }
    const day = goal && lab.get().program.days.find((d) => d.id === goal.day);
    const same = day?.items.some((i) => ids.has(i.id));
    if (day && moveTo(lab, ids, day, goal.at ?? undefined, same)) {
      if (ids.size === 1)
        from_(`i:${[...ids][0]}`, hand.getBoundingClientRect());
      return hand.remove();
    }
    if (reduced()) return hand.remove();
    hand
      .animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 160,
        easing: MOVE,
      })
      .finished.finally(() => hand.remove());
  };
  const up = () => end(true),
    stop = () => end(false);
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      end(false);
    }
  };
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', stop);
  window.addEventListener('keydown', key, true);
}

export function dragDay(
  start: React.PointerEvent<HTMLElement>,
  lab: Lab,
  id: Id,
  tapped: () => void,
) {
  if (start.button) return;
  const from = { x: start.clientX, y: start.clientY };
  const block = start.currentTarget.closest<HTMLElement>('[data-day]')!;
  /* Side by side the days stand in rows and columns; in the week they are one list. */
  const board = block.closest<HTMLElement>('.ec-board');
  const list = [
    ...(board?.querySelectorAll<HTMLElement>('[data-day]') ??
      block.parentElement?.querySelectorAll<HTMLElement>(
        ':scope > [data-day]',
      ) ??
      []),
  ];
  const me = list.indexOf(block);
  const boxes = list.map((n) => n.getBoundingClientRect());
  let lifted = false,
    to = me;
  const move = (e: PointerEvent) => {
    const dx = e.clientX - from.x,
      dy = e.clientY - from.y;
    if (!lifted) {
      if (Math.hypot(dx, dy) < 6) return;
      lifted = true;
      block.dataset.lifted = '';
      document.documentElement.dataset.ecDrag = 'day';
    }
    e.preventDefault();
    block.style.transform = `translate(${board ? dx : 0}px, ${dy}px)`;
    const far = (r: DOMRect) =>
      board
        ? Math.hypot(
            e.clientX - (r.left + r.width / 2),
            e.clientY - Math.min(r.bottom, Math.max(r.top, e.clientY)),
          )
        : Math.abs(e.clientY - (r.top + r.height / 2));
    to = boxes.reduce(
      (best, r, i) => (far(r) < far(boxes[best]!) ? i : best),
      me,
    );
    list.forEach((n, i) => {
      if (i !== me) n.toggleAttribute('data-before', i === to);
    });
  };
  const end = (drop: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', stop);
    delete document.documentElement.dataset.ecDrag;
    list.forEach((n) => n.removeAttribute('data-before'));
    if (!lifted) {
      if (drop) tapped();
      return;
    }
    if (drop && to !== me) {
      capture();
      block.style.transform = '';
      delete block.dataset.lifted;
      shiftDay(lab, id, to);
      return;
    }
    block.style.transform = '';
    delete block.dataset.lifted;
  };
  const up = () => end(true),
    stop = () => end(false);
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', stop);
}
