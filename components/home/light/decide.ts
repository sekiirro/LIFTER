'use client';

/** Which decision is open, what was settled last and where it stood, and what that added to the month. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useDeckPage } from '../../po/deck/context';
import { pageKeyAllowed, tellPageKeys } from '../../po/deck/pageKeys';
import { useHome } from '../day/bits';
import type { Kept } from '../day/memory';
import type { Answer, Item } from '../day/model';
import { useDay } from '../day/store';
import { lightWords } from './words';

export const useIso =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Words and addresses for every part. The shell counts again after each decision; that is no reason to draw the page again. */
export function useWords() {
  const { locale, to } = useHome();
  const way = useRef(to);
  useIso(() => {
    way.current = to;
  });
  const first = to('');
  return useMemo(
    () => ({
      locale,
      t: lightWords(locale),
      /* The same address book until the preview itself moves. */
      to: (path: string) => (void first, way.current(path)),
    }),
    [locale, first],
  );
}
export const LightContext = createContext<ReturnType<typeof useWords> | null>(
  null,
);
export function useLight() {
  const light = useContext(LightContext);
  if (!light) throw new Error('A part of the first page outside its page');
  return light;
}
export type Light = ReturnType<typeof useLight>;

export type Group = 'regs' | 'pays' | 'works';
export const groupOf = (i: Item): Group =>
  i.kind === 'approval' ? 'regs' : i.kind === 'payment' ? 'pays' : 'works';
/** A decision that ended here. It keeps the place it had until something else is wanted. */
export type Slot = {
  item: Item;
  on: string;
  answer: Extract<Answer, 'done' | 'already'>;
  group: Group;
  at: number;
};
export type Settled = { item: Item; on: string; answer: Slot['answer'] };

/** How long a receipt stays, and how long it stands alone before the numbers around it follow. */
const REST = 7000;
const THEN = 420;

export function useDecide(root: RefObject<HTMLElement | null>) {
  const store = useDay();
  const { day, settle, after, again, old, kept, port } = store;
  /** The bell and the menu count again, so the frame never says another number than the page. */
  const { refresh } = useDeckPage();
  const frame = useRef(refresh);
  useIso(() => {
    frame.current = refresh;
  });
  const count = useCallback(() => {
    if (port.count) port.count();
    else void frame.current();
  }, [port]);
  const { t } = useLight();
  const items = useMemo(() => day.you?.items ?? [], [day.you]);
  const [open, setOpen] = useState<string | null>(null);
  /** On its way. Nothing else may be opened or closed until it is known. */
  const [sending, setSending] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [many, setMany] = useState<number | null>(null);
  /** Who comes after the one that was settled. The one filled button goes there, and so does the focus. */
  const [next, setNext] = useState<string | null>(null);
  /** Bumped when money came in from here, so the line can answer once. */
  const [paid, setPaid] = useState(0);
  /** Days chosen for somebody and not sent yet. They are still chosen after a visit elsewhere. */
  const [days, setDays] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(
      [...kept.notes]
        .filter(([k]) => k.startsWith('on:'))
        .map(([k, v]) => [k.slice(3), v]),
    ),
  );
  const choose = useCallback(
    (id: string, on: string) => {
      kept.notes.set(`on:${id}`, on);
      setDays((d) => ({ ...d, [id]: on }));
    },
    [kept],
  );
  /* Who should have the focus once the list is drawn again: a row, or the page's title when nobody is left. */
  const wanted = useRef<string | null | undefined>(undefined);
  const [asks, setAsks] = useState(0);
  /** The row above is still folding, and that may bring this one into view by itself. */
  const calm = useRef(false);
  const stand = useCallback((id: string | null, folding = false) => {
    wanted.current = id;
    calm.current = folding;
    setAsks((n) => n + 1);
  }, []);
  const back = useRef(false);
  useEffect(() => {
    if (!back.current) {
      back.current = true;
      if (kept.last) wanted.current = kept.last;
      kept.last = null;
    }
    if (wanted.current === undefined) return;
    const id = wanted.current;
    wanted.current = undefined;
    const find = (x: string | null | undefined) =>
      x &&
      root.current?.querySelector<HTMLElement>(
        `[data-stand='${CSS.escape(x)}']`,
      );
    const el =
      find(id) ||
      find(items[0]?.id) ||
      root.current?.querySelector<HTMLElement>('h1');
    el?.focus({ preventScroll: true });
    if (!calm.current) {
      el?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const x = setTimeout(() => {
      if (el !== document.activeElement) return;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({
        block: 'nearest',
        behavior: still ? 'auto' : 'smooth',
      });
    }, 460);
    return () => clearTimeout(x);
  }, [asks, items, root, kept]);

  const close = useCallback(
    (all: readonly Settled[]) => {
      const gone = new Set(all.map((x) => x.item.id));
      /* The one below the last that was settled, or the first that is left. */
      const at = items.findIndex((i) => i.id === all.at(-1)?.item.id);
      const to =
        items.slice(at + 1).find((i) => !gone.has(i.id)) ??
        items.find((i) => !gone.has(i.id)) ??
        null;
      for (const x of all) {
        kept.notes.delete(`on:${x.item.id}`);
        kept.unheard.delete(x.item.id);
      }
      setOpen(null);
      setNext(to?.id ?? null);
      settle(all.map((x) => x.item));
      return to?.id ?? null;
    },
    [items, kept, settle],
  );
  /* One thing after the other: the receipt, then what it changed, then the frame's counts. Each is its own frame's work. */
  const follow = useCallback(
    async (all: readonly Settled[]) => {
      await after(THEN);
      if (all.some((x) => x.answer === 'done')) setPaid((n) => n + 1);
      setTimeout(count, THEN);
    },
    [after, count],
  );
  const finish = useCallback(
    (one: Settled) => {
      const group = groupOf(one.item);
      setMany(null);
      setSlot({
        ...one,
        group,
        at: Math.max(
          0,
          items
            .filter((i) => groupOf(i) === group)
            .findIndex((i) => i.id === one.item.id),
        ),
      });
      stand(close([one]), true);
      void follow([one]);
    },
    [items, close, follow, stand],
  );
  const finishMany = useCallback(
    (all: readonly Settled[]) => {
      setSlot(null);
      setMany(all.length);
      stand(close(all));
      void follow(all);
    },
    [close, follow, stand],
  );
  /* The receipt has been read by then. */
  useEffect(() => {
    if (!slot && !many) return;
    const x = setTimeout(() => {
      setSlot(null);
      setMany(null);
    }, REST);
    return () => clearTimeout(x);
  }, [slot, many]);

  /* Back at the window after a while, the page asks again, unless somebody is in the middle of something. */
  const engaged = useRef(false);
  useEffect(() => {
    engaged.current = !!open || !!sending;
  }, [open, sending]);
  useEffect(() => {
    const on = () => {
      if (
        document.visibilityState === 'visible' &&
        !engaged.current &&
        !document.querySelector('[role=dialog]') &&
        old()
      )
        void again(true);
    };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('focus', on);
    return () => {
      document.removeEventListener('visibilitychange', on);
      window.removeEventListener('focus', on);
    };
  }, [again, old]);

  const out = useRef(sending);
  useIso(() => {
    out.current = sending;
  });
  const show = useCallback((id: string | null) => {
    if (out.current) return;
    setOpen(id);
    if (id) {
      setSlot(null);
      setMany(null);
    }
  }, []);
  useEffect(() => {
    const clear = tellPageKeys(t.keys, [
      [t.keyNext, ['J', 'K']],
      [t.keyDay, ['1', '2', '3']],
    ]);
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open && !e.defaultPrevented && !sending) {
        if (document.querySelector('[role=dialog],[role=menu]')) return;
        setOpen(null);
        stand(open);
        return;
      }
      if (e.shiftKey || !pageKeyAllowed(e)) return;
      const n = /^(?:Digit|Numpad)([123])$/.exec(e.code);
      if (n) {
        /* The day it came, and then you stand on the button that needs it. */
        const box = root.current?.querySelector('[data-deciding]');
        const chip =
          box?.querySelectorAll<HTMLElement>('[data-day]')[Number(n[1]) - 1];
        if (!chip) return;
        e.preventDefault();
        chip.click();
        requestAnimationFrame(() =>
          box
            ?.querySelector<HTMLElement>('.hd')
            ?.focus({ preventScroll: true }),
        );
        return;
      }
      if ((e.code !== 'KeyJ' && e.code !== 'KeyK') || !items.length || sending)
        return;
      e.preventDefault();
      const now =
        open ??
        (document.activeElement as HTMLElement | null)?.dataset.stand ??
        null;
      const i = items.findIndex((x) => x.id === now);
      const to =
        i < 0
          ? 0
          : (i + (e.code === 'KeyJ' ? 1 : -1) + items.length) % items.length;
      if (open) setOpen(null);
      stand(items[to]!.id);
    };
    document.addEventListener('keydown', on);
    return () => {
      clear();
      document.removeEventListener('keydown', on);
    };
  }, [t, items, open, sending, root, stand]);
  /** The row with the one filled button. */
  const lead = items.some((i) => i.id === next) ? next : (items[0]?.id ?? null);
  /* One object for as long as nothing in it changed: the frame around the page counts often, and that draws nothing here. */
  return useMemo(
    () => ({
      ...store,
      items,
      days,
      choose,
      open,
      show,
      sending,
      setSending,
      slot,
      many,
      lead,
      paid,
      finish,
      finishMany,
    }),
    [
      store,
      items,
      days,
      choose,
      open,
      show,
      sending,
      slot,
      many,
      lead,
      paid,
      finish,
      finishMany,
    ],
  );
}
export type Decide = ReturnType<typeof useDecide>;

/** A choice that belongs to one part of the page: only that part is drawn again, and it is still made after a visit elsewhere. */
export function useChoice(kept: Kept, name: string) {
  const [value, setValue] = useState(() => kept.notes.get(name));
  const choose = useCallback(
    (x: string) => {
      setValue(x);
      kept.notes.set(name, x);
    },
    [kept, name],
  );
  return [value, choose] as const;
}

/** Marks a part once it is really on the screen, so what is drawn is drawn in front of somebody. */
export function useSeen<T extends HTMLElement>(share = 0.35) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new IntersectionObserver(
      ([e]) => {
        if (!e!.isIntersecting) return;
        setSeen(true);
        o.disconnect();
      },
      { threshold: share },
    );
    o.observe(el);
    return () => o.disconnect();
  }, [share]);
  return [ref, seen] as const;
}

/** The width and height a drawing really has. */
export function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<readonly [number, number] | null>(null);
  useIso(() => {
    const el = ref.current;
    if (!el) return;
    const read = () =>
      setBox((b) =>
        b && b[0] === el.clientWidth && b[1] === el.clientHeight
          ? b
          : [el.clientWidth, el.clientHeight],
      );
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, box] as const;
}
