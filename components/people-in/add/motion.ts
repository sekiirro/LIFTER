/** How the modal moves. Three meanings, three directions: methods change up and down, steps along the line of reading, the
    sheet grows outwards. What is the same before and after a change travels; everything is measured once, before and after. */
import { flushSync } from 'react-dom';
import { calm } from '../../po/links/logic';
import { ghostOf, play, stop } from '../../po/links/motion';

export const GLIDE = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

export type Spot = { x: number; y: number; size: number };
const rtlOf = (el: Element) => getComputedStyle(el).direction === 'rtl';
/** Where words stand: their first edge in the direction of the page, the middle of their line, and their size. */
export function spotOf(el: HTMLElement): Spot {
  const r = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  const rtl = rtlOf(el.closest('.ad') ?? document.documentElement);
  const pad = parseFloat(rtl ? s.paddingRight : s.paddingLeft) || 0;
  return {
    x: rtl ? r.right - pad : r.left + pad,
    y: r.top + r.height / 2,
    size: parseFloat(s.fontSize),
  };
}
const said = (el: HTMLElement) =>
  el instanceof HTMLInputElement ? el.value : (el.textContent ?? '');

let live: (() => void)[] = [];
/** Whatever is still on its way is already there. */
export const land = () => live.splice(0).forEach((end) => end());

/** The same words in another place. */
export function carry(from: Spot, to: HTMLElement | null, ms = 460) {
  const home = to?.closest<HTMLElement>('.ad');
  if (!to || !home || calm() || !said(to)) return;
  /* Where it will stand once everything around it has finished moving. */
  const held: [Animation, CSSNumberish | null][] = [];
  for (let el = to.parentElement; el; el = el.parentElement) {
    for (const a of el.getAnimations()) {
      const end = a.effect?.getComputedTiming().endTime;
      if (typeof end !== 'number' || !Number.isFinite(end)) continue;
      held.push([a, a.currentTime]);
      a.currentTime = Math.max(0, end - 0.01);
    }
    if (el === home) break;
  }
  const at = spotOf(to);
  for (const [a, time] of held) a.currentTime = time;
  if (Math.abs(at.x - from.x) + Math.abs(at.y - from.y) < 4) return;
  const rtl = rtlOf(home);
  const input = to instanceof HTMLInputElement;
  const s = getComputedStyle(to);
  const copy = input ? document.createElement('span') : to.cloneNode(true);
  if (!(copy instanceof HTMLElement)) return;
  if (input) copy.textContent = to.value;
  copy.removeAttribute('data-carry');
  copy.classList.add('ad-fly');
  copy.ariaHidden = 'true';
  copy.dir = s.direction;
  Object.assign(copy.style, {
    font: s.font,
    color: s.color,
    top: '0',
    left: '0',
    transformOrigin: rtl ? '100% 50%' : '0 50%',
  });
  const hide = input ? 'color' : 'opacity';
  to.style[hide] = input ? 'transparent' : '0';
  home.append(copy);
  const r = copy.getBoundingClientRect();
  const x = at.x - (rtl ? r.right : r.left),
    y = at.y - r.top - r.height / 2;
  const run = copy.animate(
    [
      {
        transform: `translate(${x + from.x - at.x}px, ${y + from.y - at.y}px) scale(${from.size / at.size})`,
      },
      { transform: `translate(${x}px, ${y}px)` },
    ],
    { duration: ms, easing: GLIDE, fill: 'both' },
  );
  const end = () => {
    to.style[hide] = '';
    copy.remove();
    run.cancel();
  };
  live.push(end);
  run.onfinish = () => {
    live = live.filter((x) => x !== end);
    end();
  };
}
/** Not scrolled out of sight: what nobody saw doesn't fly. */
const seenNow = (el: HTMLElement) => {
  const box = el.closest('.ad-scroll')?.getBoundingClientRect(),
    r = el.getBoundingClientRect();
  return !box || (r.top >= box.top - 4 && r.bottom <= box.bottom + 4);
};
const carried = (home: HTMLElement) =>
  new Map(
    [...home.querySelectorAll<HTMLElement>('[data-carry]')]
      .filter((el) => el.offsetParent && !el.closest('.lrs-ghost') && said(el))
      .map((el) => [el.dataset.carry!, el]),
  );

/** One change of what the modal holds. `x`: along the line of reading, 1 on, -1 back. `y`: another method. */
export function turn(
  home: HTMLElement | null,
  change: () => void,
  {
    x = 0,
    y = 0,
    wide = false,
  }: { x?: number; y?: number; wide?: boolean } = {},
) {
  if (!home || calm()) {
    flushSync(change);
    home?.querySelector('.ad-scroll')?.scrollTo(0, 0);
    return;
  }
  land();
  const pane = () => home.querySelector<HTMLElement>('.ad-now');
  const old = pane();
  const from = new Map(
    [...carried(home)]
      .filter(([, el]) => seenNow(el))
      .map(([key, el]) => [key, spotOf(el)] as const),
  );
  stop(home, old);
  const h0 = home.offsetHeight,
    w0 = home.offsetWidth,
    y0 = home.offsetTop;
  /* Between methods the steps go and come with what they lead through. */
  const rail = () =>
    y
      ? home.querySelector<HTMLElement>('.ad-method:not([hidden]) > .ad-rail')
      : null;
  const gone = [ghostOf(old, home), ghostOf(rail(), home)];
  flushSync(change);
  const now = pane();
  if (now) now.closest('.ad-scroll')?.scrollTo(0, 0);
  const h1 = home.offsetHeight,
    w1 = home.offsetWidth,
    y1 = home.offsetTop;
  const next = carried(home);
  const rtl = rtlOf(home) ? -1 : 1;
  const ms = wide || w0 !== w1 ? 460 : y ? 280 : 350;
  for (const [key, spot] of from)
    carry(spot, next.get(key) ?? null, wide ? ms : ms + 90);
  if (h0 !== h1 || w0 !== w1) {
    home.dataset.moving = '';
    if (w0 !== w1) home.style.setProperty('--hold', `${w1}px`);
    const a = play(
      home,
      [
        { top: `${y0}px`, blockSize: `${h0}px`, inlineSize: `${w0}px` },
        { top: `${y1}px`, blockSize: `${h1}px`, inlineSize: `${w1}px` },
      ],
      { duration: ms, easing: GLIDE },
    );
    a.onfinish = a.oncancel = () => {
      delete home.dataset.moving;
      home.style.removeProperty('--hold');
    };
  }
  const away = `translate(${-x * rtl * 30}px, ${-y * 10}px)`,
    near = `translate(${x * rtl * 38}px, ${y * 14}px)`;
  for (const leave of gone)
    leave?.(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: away },
      ],
      { duration: 100, easing: 'ease-out' },
    );
  /* What travels is not also seen leaving. */
  for (const x of home.querySelectorAll<HTMLElement>('.lrs-ghost [data-carry]'))
    if (next.has(x.dataset.carry!)) x.style.visibility = 'hidden';
  /* The last line of a page that is only just arriving waits with it. */
  if (wide)
    for (const el of home.querySelectorAll(
      '.ad-method:not([hidden]) > .ad-foot > *',
    ))
      play(el, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], {
        duration: ms,
        easing: 'ease-out',
      });
  /* Two pages of words are never read through each other: one is nearly gone before the other is seen. */
  for (const part of [now, rail()])
    if (part) {
      play(part, [{ transform: near }, { transform: 'none' }], {
        duration: ms,
        easing: GLIDE,
      });
      play(
        part,
        [{ opacity: 0 }, { opacity: 0, offset: 0.36 }, { opacity: 1 }],
        {
          duration: 60 + ms * 0.5,
          easing: 'ease-out',
        },
      );
    }
}

/* ------------------------------------------------------------ in and out */

let going: Animation | null = null;
/** The button's own plate becomes the surface, and the surface the button's plate. */
export function unfold(
  home: HTMLElement,
  button: HTMLElement | null,
  way: 'in' | 'out',
  /** Somebody who opens this all day, or with a key, gets it sooner. */
  soon: boolean,
  done?: () => void,
) {
  land();
  if (going) going.onfinish = null;
  going = null;
  home.querySelectorAll('.ad-plate').forEach((x) => x.remove());
  stop(home, button);
  const seen = button?.isConnected ? button.getBoundingClientRect() : null;
  const full = home.getBoundingClientRect();
  if (calm() || !seen?.width) {
    if (way === 'out' && !calm())
      home.animate([{ opacity: 1 }, { opacity: 0 }], 140).onfinish = () =>
        done?.();
    else done?.();
    return;
  }
  const ms = way === 'out' ? 300 : soon ? 280 : 420;
  const plate = document.createElement('i');
  plate.className = 'ad-plate';
  const lit = document.createElement('i');
  plate.append(lit);
  home.append(plate);
  home.dataset.coming = way;
  const radius = getComputedStyle(home).borderStartStartRadius;
  const small = {
      left: `${seen.left}px`,
      top: `${seen.top}px`,
      width: `${seen.width}px`,
      height: `${seen.height}px`,
      borderRadius: getComputedStyle(button!).borderStartStartRadius,
    },
    large = {
      left: `${full.left}px`,
      top: `${full.top}px`,
      width: `${full.width}px`,
      height: `${full.height}px`,
      borderRadius: radius,
    };
  const into = way === 'in';
  const words = button!.querySelector<HTMLElement>('[data-words]');
  if (into && words) {
    const s = getComputedStyle(words),
      r = words.getBoundingClientRect(),
      rtl = rtlOf(home);
    carry(
      {
        x: rtl ? r.right : r.left,
        y: r.top + r.height / 2,
        size: parseFloat(s.fontSize),
      },
      /* A phone shows the short word. */
      [
        ...home.querySelectorAll<HTMLElement>(
          '.ad-tabs [aria-selected="true"] > span',
        ),
      ].find((x) => x.offsetWidth) ?? null,
      ms + 60,
    );
  }
  button!.style.opacity = '0';
  play(
    lit,
    into ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }],
    {
      /* The colour belongs to the button: it is gone before the surface is large, and back only when it is small again. */
      duration: ms * (into ? 0.34 : 0.45),
      delay: into ? 0 : 50 + ms * 0.3,
      easing: into ? 'ease-out' : 'ease-in',
      fill: 'both',
    },
  );
  const parts = home.querySelectorAll<HTMLElement>(
    ':scope > :is(.ad-head, .ad-body, .ad-light)',
  );
  /* What is inside is there early, and goes as the surface closes over it. */
  for (const part of parts) {
    /* It is seen only through the surface that is opening, so nothing stands in the air beside it. */
    const p = part.getBoundingClientRect();
    const through = (x: DOMRect, round: string) =>
      `inset(${x.top - p.top}px ${p.right - x.right}px ${p.bottom - x.bottom}px ${x.left - p.left}px round ${round})`;
    const shut = through(seen, small.borderRadius),
      wide = through(full, radius);
    play(
      part,
      into
        ? [{ clipPath: shut }, { clipPath: wide }]
        : [{ clipPath: wide }, { clipPath: shut }],
      { duration: ms, delay: into ? 0 : 50, easing: GLIDE, fill: 'both' },
    );
    play(
      part,
      into
        ? [
            { opacity: 0 },
            { opacity: 0, offset: 0.14 },
            { opacity: 1, offset: 0.6 },
            { opacity: 1 },
          ]
        : [{ opacity: 1 }, { opacity: 0 }],
      {
        duration: into ? ms : 50 + ms * 0.45,
        fill: 'both',
        easing: 'ease-out',
      },
    );
  }
  const run = play(plate, into ? [small, large] : [large, small], {
    duration: ms,
    delay: into ? 0 : 50,
    easing: GLIDE,
    fill: 'both',
  });
  /* On the last stretch the button is itself again, words and all, and the plate lets go of it. */
  if (!into) {
    const last = {
      delay: ms * 0.7 + 50,
      duration: ms * 0.3,
      fill: 'both',
    } as const;
    play(plate, [{ opacity: 1 }, { opacity: 0 }], last);
    play(button!, [{ opacity: 0 }, { opacity: 1 }], last);
  }
  const end = () => {
    delete home.dataset.coming;
    stop(...parts);
    plate.remove();
    if (!into) {
      stop(button);
      button!.style.opacity = '';
    }
    done?.();
  };
  going = run;
  run.onfinish = end;
}
