/** Movement between places. Everything is measured once, written once, and then only transforms run. */
import { flushSync } from 'react-dom';
import { calm } from './logic';
import { ghostOf, play, stop } from './motion';

export const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
export const GLIDE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const box = (el: Element) => el.getBoundingClientRect();

/** One dialog, several contents. Its size, what stays and what is new move together, from one read and one write. */
export function morph(
  dialog: HTMLElement | null,
  change: () => void,
  /** A new step: the old content leaves, instead of single rows coming and going. */
  step: 'on' | 'back' | null = null,
) {
  if (!dialog || calm()) {
    flushSync(change);
    dialog?.querySelector('.rx-body')?.scrollTo(0, 0);
    return;
  }
  const flips = () => [...dialog.querySelectorAll<HTMLElement>('[data-flip]')];
  const old = flips();
  const was = new Map(old.map((el) => [el.dataset.flip!, box(el)]));
  const h0 = dialog.offsetHeight;
  const w0 = dialog.offsetWidth;
  const room = dialog.querySelector<HTMLElement>('.rx-room')!;
  const gone = step
    ? ghostOf(dialog.querySelector<HTMLElement>('.rx-step'), room)
    : null;
  /* A row on its way out is drawn from a picture; which one it is shows only after the change. */
  const rows = step
    ? []
    : old.map((el) => [el.dataset.flip!, ghostOf(el, room)] as const);
  stop(dialog, ...old);
  const a0 = box(dialog);
  flushSync(change);
  if (step) dialog.querySelector('.rx-body')!.scrollTop = 0;
  const h1 = dialog.offsetHeight;
  const w1 = dialog.offsetWidth;
  /* The dialog stays centred, so it grows both ways: places are compared inside it. */
  const a1 = box(dialog);
  const now = flips();
  const rects = now.map(box);
  const wide = w0 !== w1;
  const timing = {
    duration: step ? 420 : 280,
    easing: step ? GLIDE : OUT,
  };
  if (h0 !== h1 || wide) {
    dialog.dataset.moving = '';
    /* Its content is laid out at the final width from the start: words never re-wrap on the way. */
    if (wide) dialog.style.setProperty('--hold', `${w1}px`);
    const a = play(
      dialog,
      [
        { blockSize: `${h0}px`, inlineSize: `${w0}px` },
        { blockSize: `${h1}px`, inlineSize: `${w1}px` },
      ],
      timing,
    );
    a.onfinish = a.oncancel = () => {
      delete dialog.dataset.moving;
      dialog.style.removeProperty('--hold');
    };
  }
  now.forEach((el, i) => {
    const a = was.get(el.dataset.flip!);
    const b = rects[i]!;
    if (!a) {
      if (!step)
        play(
          el,
          [
            { opacity: 0, transform: 'translateY(-10px)' },
            /* What it pushes away has left its place by then. */
            { opacity: 0, transform: 'translateY(-7px)', offset: 0.22 },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 340, easing: OUT },
        );
      return;
    }
    const dx = a.left - a0.left - (b.left - a1.left);
    const dy = a.top - a0.top - (b.top - a1.top);
    if (!dx && !dy && a.height === b.height) return;
    const cut = Math.max(0, b.height - a.height);
    play(
      el,
      [
        {
          transform: `translate(${dx}px, ${dy}px)`,
          clipPath: `inset(-3px -3px ${cut - 3}px round 16px)`,
        },
        { transform: 'none', clipPath: 'inset(-3px -3px -3px round 16px)' },
      ],
      timing,
    );
  });
  const left = new Set(now.map((el) => el.dataset.flip));
  for (const [key, ghost] of rows)
    if (!left.has(key))
      ghost?.(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(-6px)' },
        ],
        { duration: 150, easing: 'ease-out' },
      );
  if (!step) return;
  /* The old step gives way in the direction the work is going; the new one follows from the other side. */
  const rtl = getComputedStyle(dialog).direction === 'rtl' ? -1 : 1;
  const way = (step === 'on' ? -1 : 1) * rtl;
  gone?.(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: `translateX(${way * 14}px)` },
    ],
    { duration: 170, easing: OUT },
  );
  let n = 0;
  for (const el of dialog.querySelectorAll<HTMLElement>('.rx-step > *')) {
    if (el.dataset.flip && was.has(el.dataset.flip)) continue;
    play(
      el,
      [
        { opacity: 0, transform: `translateX(${way * -18}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 380, delay: 40 + n++ * 35, easing: OUT, fill: 'backwards' },
    );
  }
}

/** The same thing in two places: it travels from one to the other instead of appearing twice. */
export function fly(
  from: Element | DOMRect | null | undefined,
  to: HTMLElement | null | undefined,
  {
    still,
    duration = 460,
    delay = 0,
    into,
  }: {
    /** The two places are coloured differently: which one it ends in. */
    into?: 'solid' | 'light';
    /** What is itself on its way in, so its place is read as it will be. */
    still?: { moving: Element; home: Element };
    duration?: number;
    delay?: number;
  } = {},
) {
  if (!from || !to || calm()) return;
  const a = from instanceof Element ? box(from) : from;
  let b = box(to);
  if (still) {
    const m = box(still.moving);
    const h = box(still.home);
    b = new DOMRect(b.x - (m.x - h.x), b.y - (m.y - h.y), b.width, b.height);
  }
  const copy = to.cloneNode(true) as HTMLElement;
  copy.classList.add('rx-fly');
  copy.popover = 'manual';
  if (into) copy.dataset.to = into;
  /* Every side is let go first. A popover is held at all four, and where text runs from the right the browser then
     listens to `right` and ignores `left`: the copy would land at the edge of the window. */
  Object.assign(copy.style, {
    inset: 'auto',
    left: `${b.x}px`,
    top: `${b.y}px`,
    width: `${b.width}px`,
    height: `${b.height}px`,
  });
  (document.querySelector('.rx') ?? document.body).append(copy);
  copy.showPopover();
  const timing = { duration, delay, easing: GLIDE, fill: 'both' } as const;
  to.style.visibility = 'hidden';
  const run = copy.animate(
    [
      {
        transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${a.width / b.width}, ${a.height / b.height})`,
      },
      { transform: 'none' },
    ],
    timing,
  );
  run.onfinish = run.oncancel = () => {
    to.style.visibility = '';
    copy.remove();
  };
}

/** What was copied is lit in its own place for a moment, the way a selection looks, and lets go. */
export function lit(el: Element | null) {
  if (!el || calm()) return;
  const rtl = getComputedStyle(el).direction === 'rtl';
  const a = document.createElement('span');
  a.className = 'rx-lit-copy';
  a.ariaHidden = 'true';
  el.append(a);
  const from = rtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
  const run = a.animate(
    [
      { clipPath: from, opacity: 1, easing: OUT },
      { clipPath: 'inset(0)', opacity: 1, offset: 0.42 },
      { clipPath: 'inset(0)', opacity: 1, offset: 0.55, easing: 'ease-out' },
      { clipPath: 'inset(0)', opacity: 0 },
    ],
    { duration: 780 },
  );
  run.onfinish = run.oncancel = () => a.remove();
}
