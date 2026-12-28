'use client';

/** Packages of one workspace: the range, one package, two of them compared, a new one. */
import {
  Check,
  Columns2,
  Keyboard,
  Layers,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSearchParams } from 'next/navigation';
import { flushSync } from 'react-dom';
import { useReportUnsaved } from '../../deck/useReportUnsaved';
import { Why } from './Fields';
import { useKeys } from './keys';
import { Levels } from './Levels';
import { Make, freePlace, type Fixed } from './Make';
import {
  KINDS,
  MARKETS,
  draftOf,
  groupKey,
  inGroup,
  lengths,
  nextEnd,
  now,
  of,
  periodOn,
  placeOf,
  renewing,
  same,
  samePrice,
  type Draft,
  type Kind,
  type Locale,
  type Market,
  type Pack,
  type Place,
  type Shop,
  type Terms,
  type Version,
} from './model';
import { morph } from './motion';
import { Open } from './Open';
import { Pair } from './Pair';
import { Mini, Range, Season, type Shows } from './Range';
import { settle, type New, type Port, type Reply } from './port';
import {
  Above,
  Btn,
  Field,
  Keys,
  Seg,
  Sheet,
  Tongue,
  Thumb,
  usePhone,
  useSay,
} from './ui';
import { money } from './words';
import './packages.css';

/** Away longer than this, and what is on the page may be old. */
const OLD = 60_000;
/** Where you are, kept in the address. */
type At = {
  p: string | null;
  do: 'edit' | 'new' | null;
  with: string | null;
  g: Place;
  days: number;
};
const read = (q: Pick<URLSearchParams, 'get'>, shop: Shop): At => {
  const [market, kind] = (q.get('g') ?? '').split('|') as [Market, Kind];
  const p = shop.packs.find((x) => x.id === q.get('p'));
  const g = p
    ? { market: p.market, kind: p.kind }
    : MARKETS.includes(market) && KINDS.includes(kind)
      ? { market, kind }
      : (shop.packs[0] ?? { market: 'Egypt', kind: 'Year-round' });
  const what = q.get('do');
  const b = shop.packs.find((x) => x.id === q.get('with'));
  return {
    p: p?.id ?? null,
    do: what === 'new' ? 'new' : what === 'edit' && p ? 'edit' : null,
    with: p && b && b !== p ? b.id : null,
    g: { market: g.market, kind: g.kind },
    days: Number(q.get('days')) || p?.days || bestDays(shop, g),
  };
};
/** The length with most to show. */
const bestDays = (shop: Shop, g: Place) => {
  const n = new Map<number, number>();
  for (const p of inGroup(shop.packs, g))
    n.set(p.days, (n.get(p.days) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 90;
};

export function Packages({
  locale,
  first,
  port,
}: {
  locale: Locale;
  first: Shop;
  port: Port;
}) {
  return (
    <Frame locale={locale}>
      <Page first={first} port={port} />
    </Frame>
  );
}
export function Frame({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <Tongue.Provider value={locale}>
      <main
        className="pk"
        lang={locale}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        data-packages-page=""
      >
        {children}
      </main>
    </Tongue.Provider>
  );
}
const EMPTY = (bp: number): Draft => ({
  en: '',
  ar: '',
  getsEn: '',
  getsAr: '',
  price: '',
  currency: 'EGP',
  share: String(bp / 100),
});

function Page({ first, port }: { first: Shop; port: Port }) {
  const { t, d } = useSay();
  const [shop, setShop] = useState(first);
  const query = useSearchParams();
  const [at, setAt] = useState<At>(() => read(query, shop));
  const pack = shop.packs.find((p) => p.id === at.p) ?? null;
  const other = shop.packs.find((p) => p.id === at.with) ?? null;
  const view =
    at.do === 'new'
      ? 'new'
      : pack && other
        ? 'pair'
        : pack
          ? at.do === 'edit'
            ? 'edit'
            : 'one'
          : 'range';

  const [draft, setDraft] = useState<Draft>(() =>
    pack ? draftOf(now(pack)) : EMPTY(shop.bp),
  );
  const [clean, setClean] = useState(draft);
  const [start, setStart] = useState<Fixed>(() => freePlace(shop, at.g));
  const [fixed, setFixed] = useState<Fixed>(start);
  const [busy, setBusy] = useState(false);
  /** What went wrong with the last try, in words. */
  const [failed, setFailed] = useState<string | null>(null);
  const [saleBusy, setSaleBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [lifted, setLifted] = useState<string[]>([]);
  const [find, setFind] = useState('');
  const [shows, setShows] = useState<Shows>('price');
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [stopping, setStopping] = useState(false);
  const [period, setPeriod] = useState<Market | null>(null);
  const [levels, setLevels] = useState(false);
  const [said, setSaid] = useState('');
  /** A package just saved but not on sale: the message can put it there. */
  const [offer, setOffer] = useState<string | null>(null);
  const [done, setDone] = useState<{
    id: string;
    was: Version;
    same: boolean;
  } | null>(null);
  /** The price that has just changed, and which way it came: a new one fills from below, an old one comes back from above. */
  const [poured, setPoured] = useState<{
    id: string;
    way: 'up' | 'down';
  } | null>(null);
  const [help, setHelp] = useState(false);
  /** The empty place a new package is being made in. */
  const [slot, setSlot] = useState<{
    level: Pack['level'];
    days: number;
  } | null>(null);
  const groups = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const phone = usePhone();
  const dirty =
    (view === 'edit' || view === 'new') &&
    (JSON.stringify(draft) !== JSON.stringify(clean) ||
      (view === 'new' && JSON.stringify(fixed) !== JSON.stringify(start)));
  useReportUnsaved(dirty);

  const live = useRef({ at, shop, dirty, busy });
  useLayoutEffect(() => {
    live.current = {
      at,
      shop,
      dirty: busy ? live.current.dirty : dirty,
      busy: busy || saleBusy,
    };
  });
  /* Back after a while: what others did meanwhile is read again, unless something is being written. */
  useEffect(() => {
    let left = 0;
    const seen = async () => {
      if (document.hidden) return void (left = Date.now());
      const idle = () =>
        !live.current.dirty &&
        !live.current.busy &&
        live.current.at.do === null;
      if (!left || Date.now() - left < OLD || !idle()) return;
      const next = await port.read().catch(() => null);
      if (next && idle()) setShop(next);
    };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [port]);
  const turn = useCallback((next: At, quiet?: boolean, also?: () => void) => {
    const old = live.current.at;
    const run = () => {
      also?.();
      setAt(next);
    };
    const same =
      old.p === next.p && old.with === next.with && old.do === next.do;
    if (quiet || same) return run();
    const ids = [old.p, old.with, next.p, next.with].filter(
      (x): x is string => !!x,
    );
    flushSync(() => setLifted(ids));
    morph(() => {
      run();
      if (!(old.do === null && next.do === 'edit')) window.scrollTo(0, 0);
    });
    /* Coming back to the range is coming back to the package that was open. */
    if (!next.p && !next.do && old.p)
      document
        .querySelector<HTMLElement>(`[data-id="${old.p}"] .pk-hit`)
        ?.focus({ preventScroll: true });
    setTimeout(() => {
      setLifted((x) => (x === ids ? [] : x));
      setSlot(null);
    }, 700);
  }, []);
  /** Moves to another view: the packages both views hold travel from one to the other. */
  const go = useCallback(
    (
      to: Partial<At>,
      o: { replace?: boolean; quiet?: boolean; also?: () => void } = {},
    ) => {
      const next = { ...live.current.at, ...to };
      const u = new URL(window.location.href);
      const put = (k: string, v: string | null) =>
        v === null ? u.searchParams.delete(k) : u.searchParams.set(k, v);
      put('p', next.p);
      put('do', next.do);
      put('with', next.with);
      put('g', groupKey(next.g));
      put('days', String(next.days));
      window.history[o.replace ? 'replaceState' : 'pushState'](
        window.history.state,
        '',
        u,
      );
      turn(next, o.quiet, o.also);
    },
    [turn],
  );
  useEffect(() => {
    const back = () =>
      turn(
        read(new URLSearchParams(window.location.search), live.current.shop),
      );
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [turn]);
  /* The browser's own Back while something is typed: stay, and ask. */
  useEffect(() => {
    type Step = Event & {
      navigationType: string;
      destination: { key: string };
    };
    const nav = (
      window as {
        navigation?: EventTarget & { traverseTo: (key: string) => void };
      }
    ).navigation;
    const step = (e: Event) => {
      const { navigationType, destination } = e as Step;
      if (navigationType !== 'traverse' || !e.cancelable || !live.current.dirty)
        return;
      e.preventDefault();
      setLeave(() => () => nav!.traverseTo(destination.key));
    };
    nav?.addEventListener('navigate', step);
    return () => nav?.removeEventListener('navigate', step);
  }, []);
  useEffect(() => {
    /* A message that asks something waits for its answer. */
    if (offer)
      document
        .querySelector<HTMLElement>('.pk-toast button')
        ?.focus({ preventScroll: true });
    if (!said || offer) return;
    const id = setTimeout(() => setSaid(''), 5000);
    return () => clearTimeout(id);
  }, [said, offer]);
  useEffect(() => {
    if (!picking) return;
    const stop = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPicking(false);
      setPicked(null);
    };
    window.addEventListener('keydown', stop);
    return () => window.removeEventListener('keydown', stop);
  }, [picking]);

  const q = find.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return null;
    return (p: Pack) => {
      const v = now(p);
      /* "9 months" is a length, not a price that starts with 9. */
      const long =
        /(\d+)\s*(months?|شهور|شهر|أشهر|days?|يوم|أيام)(?=\s|$)/.exec(q);
      if (
        long &&
        Number(long[1]) * (/^(m|ش|أش)/.test(long[2]!) ? 30 : 1) !== p.days
      )
        return false;
      const rest = long ? q.replace(long[0], ' ').trim() : q;
      const text = [
        v.en,
        v.ar,
        v.currency,
        shop.levels[p.level].en,
        shop.levels[p.level].ar,
        t.length(p.months, p.days),
        p.onSale ? t.on : t.off,
      ]
        .join(' ')
        .toLowerCase();
      const digits = String(v.minor / 100);
      return rest
        .split(/\s+/)
        .every((w) =>
          /^\d[\d,.]*$/.test(w)
            ? digits.startsWith(w.replace(/,/g, '')) ||
              w === String(p.months ?? p.days)
            : text.includes(w),
        );
    };
  }, [q, shop, t]);
  /* A search that finds nothing here moves to the first group that has it. */
  useEffect(() => {
    if (!matches) return;
    const here = inGroup(shop.packs, live.current.at.g).filter(matches);
    const hit =
      here.find((p) => p.days === live.current.at.days) ??
      here[0] ??
      shop.packs.find(matches);
    if (hit && (hit.days !== live.current.at.days || !here.length))
      go(
        { g: { market: hit.market, kind: hit.kind }, days: hit.days },
        { replace: true },
      );
  }, [matches, shop.packs, go]);

  const begin = (x: Draft) => {
    setDraft(x);
    setClean(x);
    setFailed(null);
  };
  const ask = (then: () => void) => (dirty ? setLeave(() => then) : then());
  const pick = (p: Pack) => {
    if (picked === p.id) return setPicked(null);
    if (!picked) return setPicked(p.id);
    const first = picked;
    go(
      { p: first, with: p.id, do: null },
      {
        also: () => {
          setPicking(false);
          setPicked(null);
        },
      },
    );
  };
  const say = (
    r: Extract<Reply, { ok: false }>,
    plain: string,
    id?: string,
  ) => {
    const there = r.shop?.packs.find((p) => p.id === id);
    return r.why === 'failed'
      ? plain
      : r.why === 'changed'
        ? t.trouble.changed(
            there ? money(now(there).minor, now(there).currency) : '',
          )
        : t.trouble[r.why];
  };
  const publish = async (terms: Terms, back = false) => {
    const old = now(pack!);
    const id = pack!.id;
    setBusy(true);
    setFailed(null);
    const r = await settle(
      port,
      () => port.publish(id, old.id, terms),
      (x) => {
        const p = x.packs.find((q) => q.id === id);
        return !!p && now(p).id !== old.id && same(now(p), terms);
      },
    );
    if (!r.ok) {
      setBusy(false);
      if (r.shop) setShop(r.shop);
      if (back)
        return setSaid(
          r.why === 'failed' ? t.saleFailed : say(r, t.saleFailed, id),
        );
      setFailed(say(r, t.failed, id));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    live.current.dirty = false;
    go(
      { do: null },
      {
        replace: true,
        quiet: true,
        also: () => {
          setShop(r.shop);
          setClean(draft);
          setBusy(false);
          setPoured(
            samePrice(old, terms) ? null : { id, way: back ? 'down' : 'up' },
          );
          setDone(back ? null : { id, was: old, same: samePrice(old, terms) });
        },
      },
    );
    if (back) {
      setSaid(t.restored(money(terms.minor, terms.currency)));
      document
        .querySelector<HTMLElement>('.pk-open h1')
        ?.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const sell = async (on: boolean, p = pack) => {
    if (!p || saleBusy) return;
    if (offer)
      document
        .querySelector<HTMLElement>(`[data-id="${offer}"] .pk-hit`)
        ?.focus();
    setOffer(null);
    setStopping(false);
    setSaleBusy(true);
    const r = await settle(
      port,
      () => port.sale(p.id, now(p).id, on),
      (x) => x.packs.find((q) => q.id === p.id)?.onSale === on,
    );
    setSaleBusy(false);
    if (r.shop) setShop(r.shop);
    if (!r.ok)
      return setSaid(
        r.why === 'changed'
          ? t.saleChanged
          : r.why === 'denied'
            ? t.trouble.denied
            : r.why === 'unsure'
              ? t.saleUnsure
              : t.saleFailed,
      );
    const days = shop.periods[p.market];
    setSaid(
      !on
        ? t.unsold
        : p.kind === 'Promotional' && !periodOn(days, shop.today)
          ? days.from && days.from > shop.today
            ? t.soldLater(d.full(days.from))
            : t.soldOver
          : t.sold,
    );
  };
  const add = async (base: New, terms: Terms) => {
    setBusy(true);
    setFailed(null);
    const here = (x: Shop) => x.packs.find((p) => placeOf(p) === placeOf(base));
    const r = await settle(
      port,
      () => port.create(base, terms),
      (x) => {
        const p = here(x);
        return p &&
          p.versions.length === 1 &&
          p.onSale === base.onSale &&
          same(now(p), terms)
          ? p.id
          : false;
      },
    );
    if (!r.ok) {
      setBusy(false);
      if (r.shop) setShop(r.shop);
      setFailed(say(r, t.saveFailed));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const id = r.offer ?? here(r.shop)?.id ?? null;
    live.current.dirty = false;
    flushSync(() => setSlot({ level: base.level, days: base.days }));
    go(
      {
        do: null,
        p: null,
        g: { market: base.market, kind: base.kind },
        days: base.days,
      },
      {
        replace: true,
        also: () => {
          setShop(r.shop);
          setBusy(false);
          setFresh(id);
          setFind('');
        },
      },
    );
    setSaid(base.onSale ? t.savedOn(terms.en) : t.saved(terms.en));
    setOffer(base.onSale ? null : id);
  };
  const make = (x?: Partial<Fixed>) => {
    setDone(null);
    begin({
      ...EMPTY(shop.bp),
      currency:
        at.g.market === 'Egypt'
          ? 'EGP'
          : (inGroup(shop.packs, at.g)[0]?.versions[0]?.currency ?? 'USD'),
    });
    const free = { ...freePlace(shop, at.g), ...x };
    setFixed(free);
    setStart(free);
    if (x?.picked)
      flushSync(() =>
        setSlot({
          level: free.level,
          days: free.months ? free.months * 30 : Number(free.days),
        }),
      );
    go({ do: 'new', p: null, with: null });
  };
  const again = (v: Version) => {
    setDone(null);
    setPoured(null);
    begin(draftOf(now(pack!)));
    setDraft(draftOf(v));
    go({ do: 'edit' }, { quiet: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const walk = (dx: number, dy: number) => {
    const on = document.activeElement?.closest<HTMLElement>('[data-spot]');
    const cols = lengths(inGroup(shop.packs, at.g)).map((c) => c.days);
    const [level, days] = on
      ? on.dataset.spot!.split('|').map(Number)
      : [dy < 0 ? 3 : 1, at.days];
    const i = Math.min(cols.length - 1, Math.max(0, cols.indexOf(days!) + dx));
    const to = [Math.min(3, Math.max(1, level! + (on ? dy : 0))), cols[i]!];
    if (to[1] !== at.days)
      flushSync(() => go({ days: to[1] }, { replace: true }));
    const el = document.querySelector<HTMLElement>(
      `[data-spot="${to[0]}|${to[1]}"]`,
    );
    (el?.querySelector<HTMLElement>('.pk-hit') ?? el)?.focus({
      preventScroll: true,
    });
  };
  const edit = () => {
    setDone(null);
    setPoured(null);
    begin(draftOf(now(pack!)));
    go({ do: 'edit' }, { quiet: true });
  };
  const compare = () =>
    go(
      { p: null, do: null, days: pack!.days },
      {
        also: () => {
          setPicking(true);
          setPicked(pack!.id);
        },
      },
    );
  const choose = () => {
    setPicking(!picking);
    setPicked(null);
  };
  useKeys((code, e, letters) => {
    if (code === 'mod+Enter' || code === 'mod+NumpadEnter') {
      const save = document.querySelector<HTMLButtonElement>(
        '.pk-acts [data-save], .pk-form-end [data-save]',
      );
      return save && !save.disabled ? (save.click(), true) : false;
    }
    if (code.startsWith('mod')) return false;
    if (code === 'Escape') {
      if (picking) return (choose(), true);
      const target = e.target instanceof Element ? e.target : null;
      if (
        target?.matches(
          'input:not([type=range]), textarea, [role="textbox"], [role="searchbox"], [role="spinbutton"]',
        ) ||
        (target instanceof HTMLElement && target.isContentEditable)
      )
        return (
          (target as HTMLElement).blur(),
          find && view === 'range' && setFind(''),
          true
        );
      if (view === 'edit')
        return (
          ask(() => go({ do: null }, { replace: true, quiet: true })),
          true
        );
      if (view === 'new')
        return (ask(() => go({ do: null }, { replace: true })), true);
      if (view !== 'range')
        return (go({ p: null, with: null, do: null, days: pack!.days }), true);
      return false;
    }
    if (!letters) return false;
    if (e.key === '?' || e.key === '؟') return (setHelp(true), true);
    if (e.shiftKey) return false;
    if (code === 'KeyH') return (setHelp(true), true);
    if (view === 'range' && shop.packs.length) {
      const flip = document.querySelector('.pk')!.matches(':dir(rtl)') ? -1 : 1;
      const step = {
        ArrowLeft: [-flip, 0],
        ArrowRight: [flip, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[code];
      if (
        step &&
        !(
          e.target instanceof Element &&
          e.target.matches(
            '[role=radio], [role=slider], [role=combobox], [type=range]',
          )
        )
      )
        return (walk(step[0]!, step[1]!), true);
      const g = /^(?:Digit|Numpad)([1-4])$/.exec(code);
      if (g)
        return (
          groups.current?.querySelectorAll('button')[Number(g[1]) - 1]?.click(),
          true
        );
      if (code === 'Slash') return (search.current?.focus(), true);
      if (code === 'KeyN') return (make(), true);
      if (code === 'KeyC' && shop.packs.length > 1) return (choose(), true);
      if (code === 'KeyL') return (setLevels(true), true);
      if (code === 'KeyV')
        return (
          setShows(
            shows === 'price' ? 'month' : shows === 'month' ? 'share' : 'price',
          ),
          true
        );
    }
    if (view === 'one') {
      if (code === 'KeyE') return (edit(), true);
      if (code === 'KeyC') return (compare(), true);
      if (code === 'KeyS') {
        const sw = document.querySelector<HTMLElement>('.pk-open .pk-switch');
        return sw ? (sw.focus(), true) : false;
      }
    }
    return false;
  });

  const here = inGroup(shop.packs, at.g);
  const one = picked ? shop.packs.find((p) => p.id === picked) : null;
  return (
    <>
      {view === 'range' ? (
        <div className="pk-home">
          <header className="pk-top">
            <h1 className="pk-title">{t.title}</h1>
            {shop.packs.length ? (
              <>
                <label className="pk-find">
                  <Search size={17} aria-hidden />
                  <input
                    ref={search}
                    type="search"
                    value={find}
                    placeholder={t.find}
                    aria-label={t.find}
                    onChange={(e) => setFind(e.target.value)}
                  />
                  {find ? (
                    <button
                      type="button"
                      aria-label={t.clear}
                      onClick={() => setFind('')}
                    >
                      <X size={16} aria-hidden />
                    </button>
                  ) : (
                    <Keys k="/" />
                  )}
                </label>
                <Seg
                  label={t.showing}
                  value={shows}
                  onChange={setShows}
                  options={(['price', 'month', 'share'] as const).map((k) => ({
                    key: k,
                    text: t.shows[k],
                  }))}
                />
                <div className="pk-end">
                  <Btn
                    quiet
                    aria-label={t.levels}
                    data-tip={t.levels}
                    data-tip-key="L"
                    onClick={() => setLevels(true)}
                  >
                    <Layers size={17} aria-hidden />
                    <span>{t.levels}</span>
                  </Btn>
                  <Btn
                    aria-label={t.compare}
                    aria-pressed={picking}
                    disabled={shop.packs.length < 2}
                    data-tip={t.keys.compare}
                    data-tip-key="C"
                    onClick={choose}
                  >
                    <Columns2 size={17} aria-hidden />
                    <span>{t.compare}</span>
                  </Btn>
                  <Btn
                    main
                    data-tip={t.add}
                    data-tip-key="N"
                    onClick={() => make()}
                  >
                    <Plus size={18} aria-hidden />
                    {t.add}
                  </Btn>
                </div>
              </>
            ) : null}
          </header>
          {shop.packs.length ? (
            <>
              <nav className="pk-groups" aria-label={t.newWhere} ref={groups}>
                <Thumb of="[aria-current]" value={groupKey(at.g)} />
                {MARKETS.flatMap((market) =>
                  KINDS.map((kind) => {
                    const g = { market, kind };
                    const list = inGroup(shop.packs, g);
                    const on = groupKey(g) === groupKey(at.g);
                    return (
                      <button
                        key={market + kind}
                        type="button"
                        aria-current={on || undefined}
                        data-dim={(matches && !list.some(matches)) || undefined}
                        onClick={() =>
                          go(
                            {
                              g,
                              days: matches
                                ? (list.find(matches)?.days ??
                                  bestDays(shop, g))
                                : bestDays(shop, g),
                            },
                            { replace: true },
                          )
                        }
                      >
                        <Mini packs={list} />
                        <span>
                          <span>
                            <b>{t.market[market]}</b> <b>{t.kind[kind]}</b>
                          </span>
                          <small>
                            {matches
                              ? t.found(list.filter(matches).length)
                              : list.length
                                ? [
                                    kind === 'Promotional' &&
                                    !periodOn(shop.periods[market], shop.today)
                                      ? t.waits(list.length)
                                      : t.counts(
                                          list.length,
                                          list.filter((p) => p.onSale).length,
                                        ),
                                    kind === 'Promotional'
                                      ? t.season(
                                          shop.periods[market].from,
                                          shop.periods[market].to,
                                          d.day,
                                          shop.today,
                                        )
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(t.comma)
                                : t.empty0}
                          </small>
                          <small data-short="">
                            {matches
                              ? t.found(list.filter(matches).length)
                              : !list.length
                                ? t.empty0
                                : kind === 'Promotional'
                                  ? t.season(
                                      shop.periods[market].from,
                                      shop.periods[market].to,
                                      d.day,
                                      shop.today,
                                    ) ||
                                    t.onShort(
                                      list.filter((p) => p.onSale).length,
                                    )
                                  : t.onShort(
                                      list.filter((p) => p.onSale).length,
                                    )}
                          </small>
                        </span>
                      </button>
                    );
                  }),
                )}
              </nav>
              {at.g.kind === 'Promotional' ? (
                <Season
                  shop={shop}
                  group={at.g}
                  onEdit={() => setPeriod(at.g.market)}
                />
              ) : null}
              {matches && !shop.packs.some(matches) ? (
                <p className="pk-nothing" role="status">
                  {t.nothingFound(find.trim())}
                </p>
              ) : null}
              <Range
                shop={shop}
                group={at.g}
                days={at.days}
                onDays={(days) => go({ days }, { replace: true })}
                onOpen={(p) => {
                  setDone(null);
                  go({ p: p.id, do: null, with: null });
                }}
                onAdd={(level, c) =>
                  make({
                    picked: true,
                    level,
                    months: c.months,
                    days: c.months ? '' : String(c.days),
                  })
                }
                onPick={pick}
                picking={picking}
                picked={picked}
                lifted={lifted}
                matches={matches}
                fresh={fresh}
                shows={shows}
                slot={slot}
              />
              <p className="pk-hint">
                <button type="button" onClick={() => setHelp(true)}>
                  <Keyboard size={16} aria-hidden />
                  {t.keysAll}
                  <Keys k="?" />
                </button>
              </p>
              {here.length ? null : <p className="pk-nothing">{t.empty0}</p>}
            </>
          ) : (
            <div className="pk-blank">
              <i data-lv={1} aria-hidden />
              <i data-lv={2} aria-hidden />
              <i data-lv={3} aria-hidden />
              <div>
                <h2>{t.emptyTitle}</h2>
                <p>{t.emptyBody}</p>
                <Btn main onClick={() => make()}>
                  <Plus size={18} aria-hidden />
                  {t.add}
                </Btn>
              </div>
            </div>
          )}
        </div>
      ) : view === 'new' ? (
        <Make
          shop={shop}
          fixed={fixed}
          setFixed={setFixed}
          draft={draft}
          setDraft={setDraft}
          onBack={() => ask(() => go({ do: null }, { replace: true }))}
          onOpen={(to) => ask(() => go({ do: null, p: to }, { replace: true }))}
          onSave={add}
          busy={busy}
          failed={failed}
        />
      ) : view === 'pair' ? (
        <Pair
          shop={shop}
          a={pack!}
          b={other!}
          onSwap={(side, id) =>
            go(side ? { with: id } : { p: id }, { replace: true, quiet: true })
          }
          onOpen={(id) => go({ p: id, with: null, do: null })}
          onBack={() =>
            go({
              p: null,
              with: null,
              days: pack!.days,
              g: { market: pack!.market, kind: pack!.kind },
            })
          }
        />
      ) : (
        <Open
          key={pack!.id}
          pack={pack!}
          shop={shop}
          editing={view === 'edit'}
          draft={draft}
          setDraft={setDraft}
          phone={phone}
          onBack={() => go({ p: null, do: null, days: pack!.days })}
          onCompare={compare}
          onEdit={edit}
          onAgain={again}
          poured={poured?.id === pack!.id ? poured.way : null}
          said={
            done && done.id === pack!.id ? (
              <div className="pk-done" role="status" tabIndex={-1}>
                <Check size={17} aria-hidden />
                <p>
                  {done.same
                    ? t.doneSame
                    : t.done(money(now(pack!).minor, now(pack!).currency))}
                </p>
                <button
                  type="button"
                  className="pk-link"
                  aria-busy={busy || undefined}
                  onClick={() =>
                    done.same
                      ? again(done.was)
                      : !busy && void publish(done.was, true)
                  }
                >
                  {done.same
                    ? t.again
                    : t.goBack(money(done.was.minor, done.was.currency))}
                </button>
                <button
                  type="button"
                  className="pk-icon"
                  aria-label={t.hide}
                  onClick={() => setDone(null)}
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
            ) : null
          }
          onCancel={() =>
            ask(() => go({ do: null }, { replace: true, quiet: true }))
          }
          onPublish={publish}
          onSale={(on) => (on ? void sell(true) : setStopping(true))}
          busy={busy}
          failed={failed}
          saleBusy={saleBusy}
          link={port.who}
        />
      )}
      <Above on={picking && view === 'range'} className="pk-tray">
        <div>
          <p role="status">{one ? t.pickNext(now(one).en) : t.pickFirst}</p>
          <button
            type="button"
            onClick={() => {
              setPicking(false);
              setPicked(null);
            }}
          >
            {t.cancel}
          </button>
        </div>
      </Above>
      <Above on={!!said} className="pk-toast" role="status">
        {said ? (
          <p>
            <Check size={17} aria-hidden />
            {said}
            {offer ? (
              <button
                type="button"
                onClick={() => {
                  const p = shop.packs.find((x) => x.id === offer);
                  void sell(true, p);
                }}
              >
                {t.putSale}
              </button>
            ) : null}
            {offer ? (
              <button
                type="button"
                className="pk-toast-x"
                aria-label={t.hide}
                onClick={() => {
                  setSaid('');
                  setOffer(null);
                  document
                    .querySelector<HTMLElement>(`[data-id="${offer}"] .pk-hit`)
                    ?.focus();
                }}
              >
                <X size={16} aria-hidden />
              </button>
            ) : null}
          </p>
        ) : null}
      </Above>
      <Sheet open={!!leave} title={t.leave} onClose={() => setLeave(null)}>
        <p className="pk-dbody">
          {at.do === 'new' ? t.leaveNewBody : t.leaveBody}
        </p>
        <footer className="pk-dend">
          <Btn
            onClick={() => {
              const f = leave!;
              setLeave(null);
              setClean(draft);
              live.current.dirty = false;
              f();
            }}
          >
            {t.go}
          </Btn>
          <Btn main data-first="" onClick={() => setLeave(null)}>
            {t.stay}
          </Btn>
        </footer>
      </Sheet>
      <Sheet
        open={stopping && !!pack}
        title={pack ? t.stopQ(now(pack).en) : ''}
        onClose={() => setStopping(false)}
      >
        {pack ? (
          <>
            <ul className="pk-dbody">
              <li>{t.stopA}</li>
              {of(pack, 'link').length ? (
                <li>{t.stopLinks(of(pack, 'link').length)}</li>
              ) : null}
              {of(pack, 'waiting').length ? (
                <li>{t.stopWait(of(pack, 'waiting').length)}</li>
              ) : null}
              <li>
                {renewing(pack).length
                  ? t.stopOn(
                      renewing(pack).length,
                      nextEnd(pack) && d.day(nextEnd(pack)!),
                    )
                  : t.stopNone}
              </li>
              <li>{t.stopBack}</li>
            </ul>
            <footer className="pk-dend">
              <Btn data-first="" onClick={() => setStopping(false)}>
                {t.stopNo}
              </Btn>
              <Btn main onClick={() => void sell(false)}>
                {t.stopYes}
              </Btn>
            </footer>
          </>
        ) : null}
      </Sheet>
      <PeriodSheet
        key={period ?? 'none'}
        market={period}
        shop={shop}
        onClose={() => setPeriod(null)}
        onSave={async (market, x) => {
          const r = await settle(
            port,
            () => port.days(market, x),
            (q) =>
              q.periods[market].from === x.from &&
              q.periods[market].to === x.to,
          );
          if (r.shop) setShop(r.shop);
          if (!r.ok) return say(r, t.saleFailed);
          setPeriod(null);
          setSaid(t.settled);
          return null;
        }}
      />
      <Levels
        key={`l${String(levels)}`}
        open={levels}
        shop={shop}
        onClose={() => setLevels(false)}
        onSave={async (names) => {
          const r = await settle(
            port,
            () => port.levels(names),
            (q) => names.every((n) => q.levels[n.tier][n.locale] === n.name),
          );
          if (r.shop) setShop(r.shop);
          if (!r.ok) return say(r, t.notKept);
          setLevels(false);
          setSaid(t.settled);
          return null;
        }}
      />
      <Sheet open={help} title={t.keysTitle} onClose={() => setHelp(false)}>
        <dl className="pk-help">
          {(
            [
              ['/', 'find'],
              ['N', 'make'],
              ['C', 'compare'],
              ['V', 'shows'],
              ['L', 'levels'],
              ['1 – 4', 'groups'],
              ['← ↑ ↓ →', 'move'],
              ['Enter', 'enter'],
              ['E', 'edit'],
              ['S', 'sale'],
              ['↑ ↓', 'step'],
              ['PgUp PgDn', 'step10'],
              ['mod Enter', 'save'],
              ['Esc', 'back'],
              ['? H', 'here'],
            ] as const
          ).map(([k, does]) => (
            <div key={does}>
              <dt>{t.keys[does]}</dt>
              <dd>
                <Keys k={k} />
              </dd>
            </div>
          ))}
        </dl>
      </Sheet>
    </>
  );
}

function PeriodSheet({
  market,
  shop,
  onClose,
  onSave,
}: {
  market: Market | null;
  shop: Shop;
  onClose: () => void;
  /** What went wrong, or null. */
  onSave: (m: Market, p: Shop['periods'][Market]) => Promise<string | null>;
}) {
  const { t, d } = useSay();
  const p = market ? shop.periods[market] : { from: null, to: null };
  const [from, setFrom] = useState(p.from ?? '');
  const [to, setTo] = useState(p.to ?? '');
  const wrong = !!from && !!to && to < from;
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <Sheet
      open={!!market}
      title={market ? t.periodQ(t.market[market]) : ''}
      onClose={onClose}
    >
      <p className="pk-dbody">{t.periodBody}</p>
      <div className="pk-pair">
        <Field
          name="from"
          type="date"
          label={t.from}
          value={from}
          onChange={setFrom}
          say={from ? d.full(from) : null}
          data-first=""
        />
        <Field
          name="to"
          type="date"
          label={t.to}
          value={to}
          onChange={setTo}
          say={to ? d.full(to) : null}
          wrong={tried && wrong ? t.periodWrong : false}
        />
      </div>
      <p className="pk-dbody pk-soft">{t.open1}</p>
      <Why text={failed} />
      <footer className="pk-dend">
        <Btn onClick={onClose}>{t.cancel}</Btn>
        <Btn
          main
          busy={busy}
          onClick={() => {
            setTried(true);
            if (wrong || busy) return;
            setBusy(true);
            setFailed(null);
            void onSave(market!, { from: from || null, to: to || null }).then(
              (x) => {
                setBusy(false);
                setFailed(x);
              },
            );
          }}
        >
          {busy ? t.saving : t.saveDays}
        </Btn>
      </footer>
    </Sheet>
  );
}

export function Bones() {
  const { t } = useSay();
  return (
    <div className="pk-home" aria-busy>
      <h1 className="pk-title">{t.title}</h1>
      <div className="pk-bones" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <span className="pk-sr" role="status">
        {t.title}…
      </span>
    </div>
  );
}

/** The packages could not be read. Nothing is guessed in their place. */
export function Unread() {
  const { t } = useSay();
  return (
    <>
      <h1 className="pk-title">{t.title}</h1>
      <div className="pk-unread" role="alert">
        <h2>{t.loadFailed}</h2>
        <p>{t.loadFailedBody}</p>
        <Btn main onClick={() => window.location.reload()}>
          {t.retry}
        </Btn>
      </div>
    </>
  );
}
