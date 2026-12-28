'use client';

/*
 * The page itself, live. It has three states:
 *   awake  the whole page in colour; every place that can be explained answers to a pointer, a finger or the list
 *   close  the page fades and the camera comes to the lit place at true size, where the card is written
 *   play   the real runner over the real page, at the size people have
 * The page is the portal's sample: made-up data, no saving. Its links are translated before the browser follows them,
 * and nothing in it can send a form.
 *
 * One frame lives for as long as the tour is open. It is never moved in the document, because moving a frame reloads it.
 */
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { ArrowUpRight, Hand, ShieldAlert } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Portal } from '../../../lib/platform-owner/releases';
import { pageFor } from '../../../lib/platform-owner/tour-pages';
import {
  covered,
  samePath,
  veilPath,
  type Rect,
  type Size,
} from '../../../lib/tours/engine';
import type { Census, Device } from '../../../lib/tours/health';
import {
  canPress,
  changesData,
  placeName,
  pressLeadsTo,
} from '../../../lib/tours/places';
import { pageAt, samplePathFor } from '../../../lib/tours/sample';
import { inMenu } from '../../../lib/tours/find';
import { Drain } from '../../tours/Drain';
import { bringIn, findPlace } from '../../tours/dom';
import type { TourHost } from '../../tours/TourRunner';
import {
  FRAME,
  heightOf,
  partsOf,
  pictureOf,
  viewOf,
  type Look,
  type Mode,
} from './known';
import { Btn, useWords, WALK } from './ui';

/** What the pointer, the finger or the list is on. */
export type Aim = {
  anchor: string;
  name: string;
  /** Words of a control under the pointer that would change real data. */
  danger: string | null;
};
export type Seen = {
  path: string;
  device: Device;
  census: Census;
  order: {
    anchor: string;
    name: string;
    /** The next bigger place around it. */
    wider: string | null;
    /** A button inside it that would change data, by its words. */
    risk: string | null;
  }[];
};

export type StageApi = {
  host: TourHost;
  /** The element behind a name on the open page. */
  find: (anchor: string) => HTMLElement | null;
  reload: () => void;
  show: (anchor: string) => void;
};
export type Geometry = {
  /** The lit place where it comes to rest, in stage pixels. Null when nothing is lit. */
  lit: Rect | null;
  size: Size;
};

type Box = { anchor: string; name: string; rect: Rect };
const NONE: Box[] = [];
const HIDE = `[data-preview-bar],.tp-preview-banner{display:none!important}
html{scrollbar-width:none}::-webkit-scrollbar{display:none}
html[data-tg-awake],html[data-tg-awake] *{cursor:crosshair!important}`;
const PAD = 6;

const written = (el: Element | null | undefined) => {
  if (!el) return null;
  const label = el.getAttribute('aria-label');
  if (label) return label;
  const heading = el.querySelector('h1,h2,h3,[role="heading"]')?.textContent;
  return heading || el.textContent;
};
const wordsOn = (el: Element) => {
  const control = el.closest('button, a, [role="button"]') ?? el;
  const text = (control.getAttribute('aria-label') || control.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 28 ? `${text.slice(0, 26)}…` : text;
};

const widerThan = (el: HTMLElement, name: string): string | null => {
  let up = el.parentElement?.closest<HTMLElement>('[data-tour]');
  while (up && (!up.dataset.tour || up.dataset.tour === name))
    up = up.parentElement?.closest<HTMLElement>('[data-tour]');
  return up?.dataset.tour ?? null;
};
const riskIn = (el: HTMLElement): string | null => {
  const controls = 'button, a, [role="button"]';
  const hit = [el, ...el.querySelectorAll(controls)].find(
    (b) => b.matches(controls) && changesData(b),
  );
  return hit ? wordsOn(hit) || null : null;
};

export const Stage = forwardRef<
  StageApi,
  {
    portal: Portal;
    path: string;
    device: Device;
    look: Look;
    brand?: string | null;
    mode: Mode;
    /** The step's place while writing. */
    anchor: string | null;
    light: boolean;
    /** Numbers of the steps already on this page. */
    marks: { anchor: string; n: number }[];
    aim: Aim | null;
    onAim: (aim: Aim | null) => void;
    onPick: (aim: Aim) => void;
    onOpenPage: (path: string) => void;
    onSeen: (seen: Seen) => void;
    onWake: () => void;
    onRefuse: () => void;
    /** Real-life renames and removals, for showing what a redesign does. */
    redesign?: {
      gone: Readonly<Record<string, readonly string[]>>;
      adds: Readonly<Record<string, Readonly<Record<string, string>>>>;
    } | null;
    /** The window belongs to a small screen: the card is written below, not on the page. */
    docked: boolean;
    /** Runs over the page itself, in its own pixels. */
    over?: ReactNode;
    children?: (geometry: Geometry) => ReactNode;
  }
>(function Stage(
  {
    portal,
    path,
    device,
    look,
    brand,
    mode,
    anchor,
    light,
    marks,
    aim,
    onAim,
    onPick,
    onOpenPage,
    onSeen,
    onWake,
    onRefuse,
    redesign,
    docked,
    over,
    children,
  },
  ref,
) {
  const { c, locale } = useWords();
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [turn, setTurn] = useState(0);
  const src = samplePathFor(portal, path, { ...look, brand });
  /* Every visit is its own, also when it comes back to an address it just left. */
  const [visit, setVisit] = useState({ src, n: 0 });
  if (visit.src !== src) setVisit({ src, n: visit.n + 1 });
  const want = `${src}#${turn}#${visit.n}`;
  /*
   * The page a fresh frame opens on. Later pages replace it in place: a new `src` would add a step to the browser's
   * history, and Back would then move the sample instead of the studio.
   */
  const [opening, setOpening] = useState({ src, turn });
  if (opening.turn !== turn || (opening.src === null) !== (src === null))
    setOpening({ src, turn });
  const shows = useRef(opening);
  useEffect(() => {
    if (shows.current.turn !== opening.turn || !frame.current)
      shows.current = opening;
    if (!src || shows.current.src === src) return;
    shows.current = { src, turn: opening.turn };
    frame.current?.contentWindow?.location.replace(src);
  }, [src, opening]);
  const [ready, setReady] = useState<{ want: string; doc: Document } | null>(
    null,
  );
  const [failed, setFailed] = useState<string | null>(null);
  const doc = ready?.want === want ? ready.doc : null;
  const [measured, setMeasured] = useState<{ want: string; list: Box[] }>({
    want: '',
    list: [],
  });
  // What was measured on the last page or in the other language says nothing about this one.
  const there = doc !== null && measured.want === want;
  const boxes = there ? measured.list : NONE;
  /* What the photograph shows of this page, for as long as the page itself has not settled. */
  const photo = useMemo(
    () => partsOf(portal, path, device, look.locale),
    [portal, path, device, look.locale],
  );
  const expects = photo.some((p) => !inMenu(p.anchor));

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () =>
      setSize({ width: el.clientWidth, height: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* How big the page is, and how it sits when all of it is in view. */
  const view = useMemo(() => viewOf(size, device, mode), [size, device, mode]);

  /* The page ----------------------------------------------------------------------------------- */

  const live = useRef({
    mode,
    portal,
    path,
    aim,
    onAim,
    onPick,
    onOpenPage,
    onRefuse,
    onWake,
    locale,
  });
  useLayoutEffect(() => {
    live.current = {
      mode,
      portal,
      path,
      aim,
      onAim,
      onPick,
      onOpenPage,
      onRefuse,
      onWake,
      locale,
    };
  });

  const aimAt = useCallback((target: Element | null): Aim | null => {
    const el = target?.closest<HTMLElement>('[data-tour]');
    if (!el || !target) return null;
    const name = el.dataset.tour ?? '';
    const risky = changesData(target) && !canPress(name);
    return {
      anchor: name,
      name: placeName(name, live.current.locale, written(el)),
      danger: risky ? wordsOn(target) : null,
    };
  }, []);

  /** The redesign scene: names the open page has lost, taken away again whenever it renders. */
  const changing = useRef<(() => void) | null>(null);
  const asked = useRef({ want: '', n: 0 });
  const onLoad = () => {
    let d: Document | null = null;
    try {
      d = frame.current?.contentDocument ?? null;
    } catch {
      d = null;
    }
    const here = frame.current?.contentWindow?.location.pathname ?? '';
    if (!d || here === 'blank') return;
    const page = pageAt(portal, here);
    if (!page || !samePath(page.path, path)) {
      if (!here || !src) return;
      /*
       * Another page than the one asked for. Safari drops a request that comes while the page before it is just
       * arriving, so it is asked for again before anyone is told that it did not open.
       */
      const { n } = asked.current.want === want ? asked.current : { n: 0 };
      asked.current = { want, n: n + 1 };
      if (n < 2) frame.current?.contentWindow?.location.replace(src);
      else setFailed(want);
      return;
    }
    const opened = d;
    const style = opened.createElement('style');
    style.textContent = HIDE;
    opened.head.appendChild(style);
    const change = () => {
      for (const name of redesign?.gone[path] ?? [])
        opened
          .querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)
          .forEach((el) => {
            const now = redesign?.adds[path]?.[name];
            if (now) el.dataset.tour = now;
            else el.removeAttribute('data-tour');
          });
    };
    change();
    changing.current = change;

    const stop = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    opened.addEventListener('submit', stop, true);
    // Asked of the press, not of the click: Safari's click does not say that it came from a finger.
    let finger = false;
    for (const kind of [
      'pointerdown',
      'mousedown',
      'mouseup',
      'touchend',
      'auxclick',
      'dblclick',
      'contextmenu',
    ] as const)
      opened.addEventListener(
        kind,
        (e) => {
          if (kind === 'pointerdown')
            finger = (e as PointerEvent).pointerType === 'touch';
          if (live.current.mode !== 'awake') return;
          // Scrolling with a finger still works; pressing never reaches the page.
          if (kind === 'touchend') e.stopPropagation();
          else if (kind === 'pointerdown') e.stopPropagation();
          else stop(e);
        },
        { capture: true, passive: false },
      );
    opened.addEventListener(
      'pointermove',
      (e) => {
        if (live.current.mode !== 'awake' || e.pointerType === 'touch') return;
        const next = aimAt(e.target as Element | null);
        const now = live.current.aim;
        if (next?.anchor !== now?.anchor || next?.danger !== now?.danger)
          live.current.onAim(next);
      },
      true,
    );
    opened.addEventListener(
      'click',
      (e) => {
        const at = live.current;
        const target = e.target as Element | null;
        if (at.mode === 'awake') {
          stop(e);
          const next = aimAt(target);
          if (!next) return at.onRefuse();
          // A finger has no hover: the first tap shows the place, the button under it decides.
          if (finger) at.onAim(next);
          else at.onPick(next);
          return;
        }
        const link = target?.closest<HTMLAnchorElement>('a[href]');
        if (!link) return;
        e.preventDefault();
        if (at.mode !== 'play') return;
        const to = pageAt(
          at.portal,
          new URL(link.href, opened.baseURI).pathname,
        );
        if (to && !samePath(to.path, at.path)) at.onOpenPage(to.path);
      },
      true,
    );
    opened.addEventListener('keydown', (e) => {
      if (live.current.mode === 'play') return;
      // Keys pressed while the page has focus belong to the studio.
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          cancelable: true,
        }),
      );
    });
    setFailed(null);
    setReady({ want, doc: opened });
  };

  // A page that never answers is a page that failed.
  useEffect(() => {
    if (doc || !src) return;
    const t = window.setTimeout(() => setFailed(want), 20_000);
    return () => window.clearTimeout(t);
  }, [doc, src, want]);
  useEffect(() => {
    doc?.documentElement.toggleAttribute('data-tg-awake', mode === 'awake');
  }, [doc, mode]);

  /* What is on it, read again as it renders, scrolls and changes size. */
  const said = useRef('');
  const seenRef = useRef(onSeen);
  useEffect(() => {
    seenRef.current = onSeen;
  }, [onSeen]);
  const drawn = useRef(false);
  const since = useRef(0);
  const measure = useCallback(() => {
    if (!doc) return;
    changing.current?.();
    const width = doc.documentElement.clientWidth;
    const count: Record<string, number> = {};
    const order: { anchor: string; name: string }[] = [];
    const list: { anchor: string; name: string; rect: Rect }[] = [];
    doc.querySelectorAll<HTMLElement>('[data-tour]').forEach((el) => {
      const name = el.dataset.tour;
      if (!name) return;
      const r = el.getBoundingClientRect();
      const shown =
        r.width > 0 &&
        r.height > 0 &&
        r.right > 0 &&
        r.left < width &&
        doc.defaultView?.getComputedStyle(el).visibility !== 'hidden';
      count[name] = (count[name] ?? 0) + (shown ? 1 : 0);
      if (!order.some((o) => o.anchor === name))
        order.push({
          anchor: name,
          name: placeName(name, live.current.locale, written(el)),
        });
      if (shown && !list.some((b) => b.anchor === name))
        list.push({
          anchor: name,
          name: placeName(name, live.current.locale, written(el)),
          rect: {
            x: r.x,
            y: r.y,
            width: Math.min(r.width, width - Math.max(r.x, 0)),
            height: r.height,
          },
        });
    });
    /*
     * A page may still be drawing itself after the browser calls it loaded. Its photograph stays until its own parts
     * are there, so nobody sees it half made and nothing in the list moves.
     */
    if (
      !drawn.current &&
      performance.now() - since.current < 1800 &&
      ((expects && !order.some((o) => !inMenu(o.anchor))) ||
        doc.querySelector('[aria-busy="true"]'))
    )
      return;
    drawn.current = true;
    setMeasured((was) =>
      was.want === want && JSON.stringify(was.list) === JSON.stringify(list)
        ? was
        : { want, list },
    );
    const key = `${path}|${device}|${JSON.stringify(count)}`;
    if (key !== said.current) {
      said.current = key;
      seenRef.current({
        path,
        device,
        census: count,
        order: order.map((o) => {
          const el = findPlace(doc, o.anchor);
          return {
            ...o,
            wider: el ? widerThan(el, o.anchor) : null,
            risk: el ? riskIn(el) : null,
          };
        }),
      });
    }
  }, [doc, path, device, want, expects]);
  useEffect(() => {
    if (!doc) return;
    said.current = '';
    drawn.current = false;
    since.current = performance.now();
    let wait = 0;
    (function soonest() {
      measure();
      if (!drawn.current) wait = window.setTimeout(soonest, 50);
    })();
    const win = doc.defaultView;
    let raf = 0;
    const soon = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    win?.addEventListener('scroll', soon, true);
    win?.addEventListener('resize', soon);
    const poll = window.setInterval(measure, 450);
    return () => {
      window.clearTimeout(wait);
      cancelAnimationFrame(raf);
      win?.removeEventListener('scroll', soon, true);
      win?.removeEventListener('resize', soon);
      window.clearInterval(poll);
    };
  }, [doc, measure]);

  /* Bring the step's place into the page's own view. */
  const shownFor = useRef('');
  useEffect(() => {
    if (!doc || mode !== 'close' || !anchor) return;
    const key = `${want}|${anchor}`;
    const el = findPlace(doc, anchor);
    if (!el) return;
    const first = !shownFor.current.startsWith(`${want}|`);
    if (shownFor.current === key) return;
    shownFor.current = key;
    const r = el.getBoundingClientRect();
    const h = doc.documentElement.clientHeight;
    const room = docked ? 0.2 : 0.12;
    if (r.top < h * room || r.bottom > h * (docked ? 0.62 : 0.7))
      bringIn(el, { smooth: !(first || reduced), at: docked ? 0.42 : 0.4 });
  }, [doc, mode, anchor, want, docked, reduced, boxes.length]);

  /* The light does not wait for the page: the photograph already shows where the place is. */
  const early = useMemo(() => {
    const part = photo.find((p) => p.anchor === anchor)?.rect;
    if (!part) return null;
    const by = view.W / FRAME[device].width;
    return part.y * by + 60 > view.H
      ? null
      : {
          x: part.x * by,
          y: part.y * by,
          width: part.width * by,
          height: part.height * by,
        };
  }, [photo, anchor, view, device]);
  const target =
    mode === 'close' && anchor
      ? there
        ? (boxes.find((b) => b.anchor === anchor)?.rect ?? null)
        : early
      : null;

  /* The camera ---------------------------------------------------------------------------------- */

  const camera = useMemo(() => {
    const { W, H, whole } = view;
    const still = { s: whole, x: view.x, y: view.y };
    if (mode !== 'close' || !size.width) return still;
    const w = size.width;
    const h = size.height;
    if (!target) return still;
    const s =
      device === 'phone'
        ? whole
        : Math.min(
            1,
            Math.max(
              whole,
              Math.min(
                (w * 0.9) / (target.width + 24),
                (h * 0.5) / (Math.min(target.height, H) + 24),
              ),
            ),
          );
    if (W * s <= w + 1 && H * s <= h + 1) return still;
    const cx = (target.x + target.width / 2) * s;
    const top = target.y * s;
    const tall = Math.min(target.height * s, h * 0.6);
    const keep = (v: number, room: number, full: number) =>
      full <= room ? (room - full) / 2 : Math.min(0, Math.max(room - full, v));
    return {
      s,
      x: keep(w / 2 - cx, w, W * s),
      y: keep(h * (docked ? 0.5 : 0.3) - top - tall / 2, h, H * s),
    };
  }, [view, mode, size, target, device, docked]);

  const s = useMotionValue(1);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const rw = useMotionValue(0);
  const rh = useMotionValue(0);
  const rr = useMotionValue(16);
  const fade = useMotionValue(mode === 'close' ? 1 : 0);
  const settled = useRef(false);
  const framed = useRef(size);
  const stageSize = useRef(size);
  useLayoutEffect(() => {
    stageSize.current = size;
  }, [size]);

  useLayoutEffect(() => {
    if (!size.width) return;
    // Another window size is not a move of the camera: everything is simply there.
    const resized =
      framed.current.width !== size.width ||
      framed.current.height !== size.height;
    framed.current = size;
    const jump = !settled.current || resized || reduced;
    settled.current = true;
    for (const [value, to] of [
      [s, camera.s],
      [x, camera.x],
      [y, camera.y],
    ] as const) {
      // `jump` also ends a movement that is still under way.
      if (jump) value.jump(to);
      else if (value.get() !== to) animate(value, to, WALK);
    }
  }, [camera, size, reduced, s, x, y]);

  useLayoutEffect(() => {
    animate(
      fade,
      mode === 'close' ? 1 : 0,
      reduced ? { duration: 0 } : { duration: 0.32, ease: [0.23, 1, 0.32, 1] },
    );
  }, [mode, fade, reduced]);

  const was = useRef<string | null>(null);
  const begun = useRef(false);
  useLayoutEffect(() => {
    if (mode !== 'close') {
      begun.current = true;
      was.current = null;
      return;
    }
    const to =
      target && light
        ? {
            x: target.x - PAD,
            y: target.y - PAD,
            width: target.width + PAD * 2,
            height: Math.min(target.height + PAD * 2, view.H * 1.5),
          }
        : null;
    const from = {
      x: rx.get(),
      y: ry.get(),
      width: rw.get(),
      height: rh.get(),
    };
    const el = anchor && doc ? findPlace(doc, anchor) : null;
    const corner = el ? parseFloat(getComputedStyle(el).borderRadius) || 0 : 0;
    const radius = to
      ? Math.min(Math.max(corner + PAD, 12), 28, to.height / 2)
      : 16;
    const next = to ?? {
      x: from.x + from.width / 2,
      y: from.y + from.height / 2,
      width: 0,
      height: 0,
    };
    if (!begun.current && to && size.width) {
      // A tour that opens on a step: its picture arrives with the light on, so the light is already there.
      begun.current = true;
      was.current = anchor;
      rx.jump(to.x);
      ry.jump(to.y);
      rw.jump(to.width);
      rh.jump(to.height);
      rr.jump(radius);
      return;
    }
    const opening = was.current === null || from.width < 2;
    if (opening && to) {
      // The light opens from the middle of its place.
      rx.set(to.x + to.width / 2);
      ry.set(to.y + to.height / 2);
      rw.set(0);
      rh.set(0);
    }
    const follow = was.current === anchor && !opening;
    was.current = to ? anchor : was.current;
    for (const [value, v] of [
      [rx, next.x],
      [ry, next.y],
      [rw, next.width],
      [rh, next.height],
      [rr, radius],
    ] as const) {
      if (reduced) value.set(v);
      else if (follow && !value.isAnimating()) value.set(v);
      else animate(value, v, WALK);
    }
  }, [
    mode,
    target,
    light,
    anchor,
    doc,
    reduced,
    rx,
    ry,
    rw,
    rh,
    rr,
    view.H,
    size.width,
  ]);

  const clip = useTransform([rx, ry, rw, rh, rr, s, x, y], (v: number[]) => {
    const [a, b, w2, h2, r, k, tx, ty] = v as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    return `path(evenodd, "${veilPath(stageSize.current, { x: a * k + tx, y: b * k + ty, width: w2 * k, height: h2 * k }, r * k)}")`;
  });
  const hx = useTransform([rx, s, x], (v: number[]) => v[0]! * v[1]! + v[2]!);
  const hy = useTransform([ry, s, y], (v: number[]) => v[0]! * v[1]! + v[2]!);
  const hw = useTransform([rw, s], (v: number[]) => v[0]! * v[1]!);
  const hh = useTransform([rh, s], (v: number[]) => v[0]! * v[1]!);
  const hr = useTransform([rr, s], (v: number[]) => v[0]! * v[1]!);
  const glow = useTransform([fade, rw], (v: number[]) =>
    v[1]! > 2 ? v[0]! : 0,
  );
  const thin = useTransform(s, (k) => `${1 / Math.max(k, 0.2)}`);

  // Where the light will be when everything has come to rest: the card goes straight there.
  const lit = useMemo<Rect | null>(
    () =>
      target && mode === 'close'
        ? {
            x: (target.x - PAD) * camera.s + camera.x,
            y: (target.y - PAD) * camera.s + camera.y,
            width: (target.width + PAD * 2) * camera.s,
            height: (target.height + PAD * 2) * camera.s,
          }
        : null,
    [target, camera, mode],
  );

  /* For the studio ------------------------------------------------------------------------------ */

  const wantPath = useRef(path);
  useLayoutEffect(() => {
    wantPath.current = path;
  }, [path]);
  const docRef = useRef<Document | null>(null);
  useLayoutEffect(() => {
    docRef.current = doc;
  }, [doc]);
  const viewRef = useRef(view);
  useLayoutEffect(() => {
    viewRef.current = view;
  }, [view]);
  useImperativeHandle(
    ref,
    (): StageApi => ({
      host: {
        document: () => docRef.current,
        viewport: () => ({
          width: viewRef.current.W,
          height: viewRef.current.H,
        }),
        path: () => (docRef.current ? wantPath.current : ''),
        navigate: (to) => live.current.onOpenPage(to),
      },
      find: (name) => (docRef.current ? findPlace(docRef.current, name) : null),
      reload: () => setTurn((n) => n + 1),
      show: (name) =>
        docRef.current && showPlace(docRef.current, name, !reduced),
    }),
    [reduced],
  );

  const page = pageFor(portal, path);
  const aimed = aim ? boxes.find((b) => b.anchor === aim.anchor) : null;
  const leads = aim ? pressLeadsTo(aim.anchor) : null;
  const leadsPage =
    leads && !samePath(leads, path) ? pageFor(portal, leads) : null;
  const says =
    aim && aimed
      ? labelAt(
          aimed.rect,
          boxes.filter((b) => b !== aimed).map((b) => b.rect),
          view,
          size,
          // Close enough to choose a side: the words themselves are never cut.
          {
            width: Math.min(
              290,
              aim.danger
                ? 290
                : 30 +
                    aim.name.length * 8.4 +
                    (canPress(aim.anchor) ? 23 : 0) +
                    (leadsPage
                      ? c.openPage(leadsPage.name[locale]).length * 8 + 52
                      : 0),
            ),
            height: aim.danger ? 132 : 38,
          },
        )
      : null;
  const poster = heightOf(portal, path, device, look.locale);

  return (
    <div
      ref={box}
      className="tg-stage"
      data-mode={mode}
      data-device={device}
      data-ready={there ? '' : undefined}
    >
      <motion.div
        className="tg-world"
        style={{
          x,
          y,
          scale: s,
          width: view.W,
          height: view.H,
          ['--thin' as string]: thin,
        }}
      >
        <div className="tg-frame" data-scope-theme={look.theme}>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- the page's own photograph, until the page is there
            <img
              className="tg-poster"
              src={pictureOf(portal, path, device, look) ?? undefined}
              alt=""
              decoding="sync"
              style={{
                width: view.W,
                height: (poster * view.W) / FRAME[device].width,
              }}
            />
          ) : null}
          {/* Only once the studio listens: a page sent with the server's answer may finish loading before that. */}
          {src && size.width > 0 ? (
            <iframe
              key={turn}
              ref={frame}
              src={opening.src ?? undefined}
              title={page?.name[locale] ?? ''}
              tabIndex={-1}
              onLoad={onLoad}
              data-on={there ? '' : undefined}
              style={{ width: view.W, height: view.H }}
            />
          ) : null}
        </div>
        {mode === 'awake' && there ? (
          <div className="tg-places" aria-hidden>
            {boxes.map((b) => (
              <i
                key={b.anchor}
                data-on={aim?.anchor === b.anchor || undefined}
                style={{
                  left: b.rect.x - 3,
                  top: b.rect.y - 3,
                  width: b.rect.width + 6,
                  height: b.rect.height + 6,
                }}
              />
            ))}
            {marks.map((m) => {
              const at = boxes.find((b) => b.anchor === m.anchor);
              return at ? (
                <b
                  key={`${m.anchor}-${m.n}`}
                  style={{
                    // Half over the corner, but never past the edge of the page.
                    left: `clamp(calc(12px * var(--thin)), ${
                      look.locale === 'ar'
                        ? at.rect.x + at.rect.width
                        : at.rect.x
                    }px, calc(100% - 12px * var(--thin)))`,
                    top: `max(calc(12px * var(--thin)), ${at.rect.y}px)`,
                  }}
                >
                  {m.n}
                </b>
              ) : null;
            })}
          </div>
        ) : null}
        {over}
      </motion.div>

      {mode === 'close' ? (
        <button
          type="button"
          className="tg-wake"
          tabIndex={-1}
          aria-hidden
          onClick={onWake}
        />
      ) : null}
      <Drain x={hx} y={hy} width={hw} height={hh} opacity={fade} />
      <motion.div
        className="tg-veil"
        style={{ clipPath: clip, WebkitClipPath: clip, opacity: fade }}
        aria-hidden
      />
      <motion.div
        className="tg-glow"
        aria-hidden
        style={{
          x: hx,
          y: hy,
          width: hw,
          height: hh,
          borderRadius: hr,
          opacity: glow,
        }}
      />

      <AnimatePresence>
        {mode === 'awake' && aim && says && !docked ? (
          <motion.div
            key={aim.anchor}
            className="tg-says"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
            transition={{ duration: 0.12 }}
            data-danger={aim.danger ? '' : undefined}
            data-side={says.side}
            data-open={leadsPage ? '' : undefined}
            style={says.style}
          >
            <span className="tg-says-name">{aim.name}</span>
            {canPress(aim.anchor) ? (
              <Hand size={15} aria-label={c.canPress} />
            ) : null}
            {leadsPage ? (
              <button type="button" onClick={() => onOpenPage(leadsPage.path)}>
                {c.openPage(leadsPage.name[locale])}
                <ArrowUpRight
                  size={14}
                  strokeWidth={2.4}
                  className="tg-flip"
                  aria-hidden
                />
              </button>
            ) : null}
            {aim.danger ? (
              <span className="tg-says-why">
                <ShieldAlert size={16} aria-hidden />
                <span>
                  {c.danger(aim.danger)} {c.dangerLight(aim.name)}
                </span>
              </span>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {children?.({ lit, size })}

      {failed === want ? (
        <div className="tg-stage-note" role="alert">
          <p>{c.pageFailed}</p>
          <Btn
            onClick={() => {
              setFailed(null);
              setTurn((n) => n + 1);
            }}
          >
            {c.tryAgain}
          </Btn>
        </div>
      ) : (
        <p className="tg-only" role="status">
          {doc ? '' : c.pageLoading}
        </p>
      )}
    </div>
  );
});

function showPlace(doc: Document, name: string, smooth: boolean) {
  const el = findPlace(doc, name);
  const height = doc.defaultView?.innerHeight ?? 0;
  const r = el?.getBoundingClientRect();
  if (el && r && (r.top < 0 || r.bottom > height)) bringIn(el, { smooth });
}

/** A place's name sits on its edge, inside the stage, on whichever side has room. */
/**
 * Where a place says its name: on the side where it hides least of the other places, so the next one along can always
 * be pointed at.
 */
export function labelAt(
  r: Rect,
  others: Rect[],
  view: { whole: number; x: number; y: number },
  size: Size,
  label: Size,
): {
  side: 'above' | 'below' | 'left' | 'right';
  style: { left: number; top: number; translate?: string };
} {
  const onStage = (b: Rect): Rect => ({
    x: b.x * view.whole + view.x,
    y: b.y * view.whole + view.y,
    width: b.width * view.whole,
    height: b.height * view.whole,
  });
  const at = onStage(r);
  const around = (b: Rect) =>
    b.x <= at.x + 1 &&
    b.y <= at.y + 1 &&
    b.x + b.width >= at.x + at.width - 1 &&
    b.y + b.height >= at.y + at.height - 1;
  const rest = others.map(onStage).filter((b) => !around(b));
  const x = Math.max(8, Math.min(at.x, size.width - label.width - 8));
  const y = Math.max(
    8,
    Math.min(
      at.y + at.height / 2 - label.height / 2,
      size.height - label.height - 8,
    ),
  );
  const options = [
    { side: 'above' as const, left: x, top: at.y - label.height - 8 },
    { side: 'right' as const, left: at.x + at.width + 8, top: y },
    { side: 'left' as const, left: at.x - label.width - 8, top: y },
    { side: 'below' as const, left: x, top: at.y + at.height + 8 },
  ].filter(
    (o) =>
      o.left >= 4 &&
      o.top >= 4 &&
      o.left + label.width <= size.width - 4 &&
      o.top + label.height <= size.height - 4,
  );
  const hides = (o: { left: number; top: number }) =>
    rest.reduce(
      (sum, b) =>
        sum +
        covered(b, { x: o.left, y: o.top }, label) /
          Math.max(1, b.width * b.height),
      0,
    );
  // A place as big as the page has no outside: its name stands inside it, at the top.
  if (!options.length)
    return { side: 'below', style: { left: x, top: Math.max(at.y, 0) + 12 } };
  const { side, left, top } = options.reduce((best, o) =>
    hides(o) < hides(best) - 0.01 ? o : best,
  );
  // Held by the edge next to the place, whatever size the words turn out to be.
  const middle = top + label.height / 2;
  return {
    side,
    style:
      side === 'above'
        ? { left, top: at.y - 8, translate: '0 -100%' }
        : side === 'left'
          ? { left: at.x - 8, top: middle, translate: '-100% -50%' }
          : side === 'right'
            ? { left, top: middle, translate: '0 -50%' }
            : { left, top },
  };
}
