'use client';

/** Adding people, over the list that asked for it. The list stays as it is behind; what was begun stays until it is finished,
    given up, or the page is left. */
import { Link2, Sheet as SheetIcon, UserPlus, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import type { Locale } from '../../../lib/design/preferences';
import type { LinkOffer } from '../../../lib/registration-links/list-model';
import { useReportUnsaved } from '../../po/deck/useReportUnsaved';
import type { Country, Port } from '../store';
import { wordsFor } from '../words';
import { AskContext, METHODS, type Ask, type Method } from './ask';
import { LinkTab, type Hold } from './LinkTab';
import { Manual, type Draft } from './Manual';
import { turn, unfold } from './motion';
import { SheetTab, type Many, type Many2 } from './SheetTab';
import '../../po/links/base.css';
import '../../po/links/links.css';
import '../../po/links/dialog.css';
import './add.css';

const ICONS = { client: UserPlus, link: Link2, sheet: SheetIcon };
const FREE: Hold = { some: false, ask: () => true, back: null };
/** Rows of a sheet, not a message somebody wrote: every line has the same columns. */
const tabular = (text: string) => {
  const lines = text.trim().split(/\r?\n/);
  const count = (mark: string) =>
    new Set(lines.map((x) => x.split(mark).length - 1));
  return (
    lines.length > 1 &&
    ['\t', ','].some((mark) => {
      const n = count(mark);
      return n.size === 1 && [...n][0]! >= 2;
    })
  );
};
const ours = () => !!(history.state as { ad?: boolean } | null)?.ad;
/** The address says that this is open. The browser's own method: the router would ask the server for the list again. */
const address = (method: Method | null) => {
  const u = new URL(location.href);
  if (method) u.searchParams.set('add', method);
  else u.searchParams.delete('add');
  return u.href;
};

export function AddPeople({
  offers,
  countries,
  port,
  many,
  links,
  l,
  sample,
  onOpen,
  children,
}: {
  offers: LinkOffer[] | null;
  countries: Country[];
  port: Port;
  many: Many;
  /** Puts what the registration links know around their tab. */
  links: (tab: ReactNode) => ReactNode;
  l: Locale;
  sample?: () => File;
  /** What is on sale is asked for when somebody comes near. */
  onOpen?: () => void;
  children: ReactNode;
}) {
  const t = wordsFor(l);
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<Method>('client');
  const [seen, setSeen] = useState<ReadonlySet<Method>>(new Set());
  const [round, setRound] = useState({ client: 0, sheet: 0 });
  const [person, setPerson] = useState<Draft>({ name: null, back: null });
  const [link, setLink] = useState<Hold>(FREE);
  const [sheet, setSheet] = useState<Many2>({
    ...FREE,
    wide: false,
  });
  const [given, setGiven] = useState<{
    file?: File;
    text?: string;
    n: number;
  } | null>(null);
  const [over, setOver] = useState(false);
  const button = useRef<HTMLElement | null>(null);
  const times = useRef(0);
  const byKey = useRef(false);
  const leaving = useRef(false);
  /** It should be standing: anything else that closes it, the browser itself included, is wrong. */
  const stands = useRef(false);
  /** Steps back this modal asked for itself, still on their way. */
  const own = useRef(0);
  /** This has a step of its own in the browser's history. */
  const step = useRef(false);
  const now = useRef({ open, method, person, link, sheet });
  useEffect(() => {
    now.current = { open, method, person, link, sheet };
  });
  const some = {
    client: person.name !== null,
    link: link.some,
    sheet: sheet.some,
  };
  /* Going back and forth between the list and this loses nothing: only leaving the page does. The shell asks in the middle
     of the browser's step, when the address has moved and this has not yet. */
  useReportUnsaved(
    () =>
      (now.current.person.name !== null || now.current.sheet.some) &&
      !own.current &&
      ours() === step.current,
  );

  const show = useCallback(
    (to: Method = 'client', from: HTMLElement | null = null, key = false) => {
      const el = ref.current;
      if (!el || (el.open && !leaving.current)) return;
      leaving.current = false;
      onOpen?.();
      button.current = from;
      byKey.current = key;
      flushSync(() => {
        setMethod(to);
        setSeen((s) => new Set(s).add(to));
        setOpen(true);
      });
      stands.current = true;
      if (!el.open) el.showModal();
      el.removeAttribute('data-leaving');
      if (!ours())
        History.prototype[from ? 'pushState' : 'replaceState'].call(
          history,
          { ...history.state, ...(from ? { ad: true } : {}) },
          '',
          address(to),
        );
      step.current = ours();
      unfold(el, from, 'in', key || times.current++ > 0);
      const first = el.querySelector<HTMLElement>(
        '.ad-method:not([hidden]) [data-start]',
      );
      /* A finger did not ask for a keyboard. */
      if (matchMedia('(pointer: fine)').matches)
        first?.focus({ preventScroll: true });
      else el.focus({ preventScroll: true });
    },
    [onOpen],
  );
  /** Away, without a word: what was begun is kept, and the button says so. */
  const away = useCallback(
    (popped = false) => {
      const el = ref.current;
      if (!el?.open || leaving.current) return;
      leaving.current = true;
      if (!popped) {
        if (own.current) {
          /* The step back asked for a moment ago is this one too. */
        } else if (ours()) {
          own.current++;
          history.back();
        } else
          History.prototype.replaceState.call(
            history,
            history.state,
            '',
            address(null),
          );
      }
      el.dataset.leaving = '';
      const from = button.current;
      unfold(el, from, 'out', byKey.current, () => {
        if (!leaving.current) return;
        leaving.current = false;
        stands.current = false;
        el.close();
        el.removeAttribute('data-leaving');
        const { person: p, sheet: s } = now.current;
        setOpen(false);
        /* What is finished isn't there the next time. */
        if (p.over) setRound((r) => ({ ...r, client: r.client + 1 }));
        if (s.over) {
          setGiven(null);
          setSheet({ ...FREE, wide: false });
          setRound((r) => ({ ...r, sheet: r.sheet + 1 }));
        }
        from?.focus({ preventScroll: true });
      });
    },
    [setGiven, setRound, setSheet],
  );
  const ask = useCallback(
    (popped = false) => {
      const { method: m, link: k, sheet: s } = now.current;
      const may = m === 'link' ? k.ask() : m === 'sheet' ? s.ask() : true;
      if (may) away(popped);
      return may;
    },
    [away],
  );
  /** One listener for as long as the page stands: one that is replaced while the browser tells its listeners is not told. */
  const does = useRef({ show, ask });
  useEffect(() => {
    does.current = { show, ask };
  });
  /* The browser's Back: a step back, then out. */
  useEffect(() => {
    /* A moment later: a step added while the browser is still going back is taken back with it. */
    const push = () =>
      setTimeout(() => {
        if (!stands.current || leaving.current || ours()) return;
        History.prototype.pushState.call(
          history,
          { ...history.state, ad: true },
          '',
          address(now.current.method),
        );
        step.current = true;
      }, 60);
    const onPop = () => {
      if (own.current) {
        own.current--;
        step.current = ours();
        /* Opened again before the step was over: it stands, so it has its step again. */
        if (stands.current && !leaving.current) push();
        return;
      }
      const at = ours();
      step.current = at;
      /* Forward again, to where this was open. */
      if (at && !stands.current) {
        const to = new URLSearchParams(location.search).get('add') as Method;
        does.current.show(METHODS.includes(to) ? to : 'client', button.current);
        return;
      }
      if (at || !stands.current || leaving.current) return;
      const { method: m, person: p, link: k } = now.current;
      const back = m === 'client' ? p.back : m === 'link' ? k.back : null;
      if (back) {
        back();
        push();
      } else if (!does.current.ask(true)) push();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  /* The first step is made while nobody is waiting, so the press only shows it. */
  useEffect(() => {
    const make = () => setSeen((s) => new Set(s).add('client'));
    if (!('requestIdleCallback' in window)) {
      const id = setTimeout(make, 1200);
      return () => clearTimeout(id);
    }
    const id = requestIdleCallback(make, { timeout: 4000 });
    return () => cancelIdleCallback(id);
  }, []);
  /* Asked for by the address itself. */
  useEffect(() => {
    const to = new URLSearchParams(location.search).get('add') as Method | null;
    if (!to || !METHODS.includes(to)) return;
    const id = requestAnimationFrame(() => does.current.show(to));
    return () => cancelAnimationFrame(id);
  }, []);
  /* A phone's keyboard makes the modal shorter: the way on stays above it. */
  useEffect(() => {
    const v = window.visualViewport,
      el = ref.current;
    if (!v || !el || !open) return;
    const fit = () => {
      el.style.setProperty('--vh', `${v.height}px`);
      el.style.setProperty('--vt', `${v.offsetTop}px`);
      el.toggleAttribute('data-keys', innerHeight - v.height > 160);
      const at = document.activeElement;
      if (at instanceof HTMLInputElement && el.contains(at))
        at.closest('.ad-field, .ad-row')?.scrollIntoView({ block: 'nearest' });
    };
    fit();
    v.addEventListener('resize', fit);
    v.addEventListener('scroll', fit);
    return () => {
      v.removeEventListener('resize', fit);
      v.removeEventListener('scroll', fit);
    };
  }, [open]);

  const change = (to: Method, focus = false) => {
    if (to === method) return;
    turn(
      ref.current,
      () => {
        setMethod(to);
        setSeen((s) => new Set(s).add(to));
      },
      { y: METHODS.indexOf(to) > METHODS.indexOf(method) ? 1 : -1 },
    );
    History.prototype.replaceState.call(
      history,
      history.state,
      '',
      address(to),
    );
    if (focus)
      ref.current?.querySelector<HTMLElement>(`#ad-tab-${to}`)?.focus();
  };
  const onTab = (e: KeyboardEvent) => {
    const i = METHODS.indexOf(method),
      step = l === 'ar' ? -1 : 1;
    const to =
      e.key === 'ArrowRight'
        ? i + step
        : e.key === 'ArrowLeft'
          ? i - step
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? 2
              : null;
    if (to === null) return;
    e.preventDefault();
    change(METHODS[(to + 3) % 3]!, true);
  };
  const give = (what: { file?: File; text?: string }) => {
    if (method !== 'sheet') change('sheet');
    setGiven((g) => ({ ...what, n: (g?.n ?? 0) + 1 }));
  };

  const resume = open
    ? null
    : some.client
      ? person.name
        ? person.signs
          ? t.m.resumeSigns(person.name)
          : t.m.resume(person.name)
        : t.m.resumeSome
      : some.sheet
        ? sheet.signs
          ? t.m.resumeFile
          : t.m.resumeSheet
        : null;
  const resumeTo: Method | null = some.client
    ? 'client'
    : some.sheet
      ? 'sheet'
      : null;
  const value = useMemo<Ask>(
    () => ({
      open: (m, from, key) => show(m ?? resumeTo ?? 'client', from, key),
      near: onOpen,
      resume,
    }),
    [show, resume, resumeTo, onOpen],
  );
  const wide = method === 'sheet' && sheet.wide;
  return (
    <AskContext.Provider value={value}>
      {children}
      <dialog
        ref={ref}
        className="ad"
        aria-label={t.m.label}
        tabIndex={-1}
        lang={l}
        data-method={method}
        data-wide={wide || undefined}
        data-over={over || undefined}
        onCancel={(e) => {
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          ask();
        }}
        /* A browser may close it by itself on a second Escape. */
        onClose={(e) => {
          if (e.target === e.currentTarget && stands.current)
            e.currentTarget.showModal();
        }}
        onPointerDown={(e) => {
          if (
            e.target !== e.currentTarget ||
            e.currentTarget.querySelector(':popover-open')
          )
            return;
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            ask();
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node))
            setOver(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setOver(false);
          give({ file: e.dataTransfer.files[0] });
        }}
        onPasteCapture={(e) => {
          const text = e.clipboardData.getData('text');
          if (sheet.wide || !tabular(text)) return;
          e.preventDefault();
          e.stopPropagation();
          give({ text });
        }}
      >
        <span className="ad-light" aria-hidden />
        <header className="ad-head">
          <div
            className="ad-tabs"
            role="tablist"
            aria-label={t.m.label}
            onKeyDown={onTab}
            data-at={METHODS.indexOf(method)}
          >
            <i aria-hidden />
            {METHODS.map((k) => {
              const Icon = ICONS[k];
              return (
                <button
                  key={k}
                  id={`ad-tab-${k}`}
                  type="button"
                  role="tab"
                  aria-selected={k === method}
                  aria-controls={`ad-panel-${k}`}
                  tabIndex={k === method ? 0 : -1}
                  onClick={() => change(k)}
                >
                  <Icon size={18} strokeWidth={2.2} aria-hidden />
                  <span>{t.m.tabs[k]}</span>
                  <span aria-hidden>{t.m.short[k]}</span>
                  {some[k] && k !== method ? (
                    <em>
                      <span className="sr-only">{t.m.draft}</span>
                    </em>
                  ) : null}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="ad-x"
            aria-label={t.close}
            onClick={() => ask()}
          >
            <X size={20} aria-hidden />
          </button>
        </header>
        <div className="ad-body">
          {seen.has('client') ? (
            <Manual
              key={`c${round.client}`}
              offers={offers}
              countries={countries}
              port={port}
              l={l}
              home={ref}
              active={method === 'client'}
              onDraft={setPerson}
              onAgain={() =>
                turn(
                  ref.current,
                  () => setRound((r) => ({ ...r, client: r.client + 1 })),
                  { x: -1 },
                )
              }
            />
          ) : null}
          {seen.has('link')
            ? links(
                <LinkTab
                  l={l}
                  home={ref}
                  active={method === 'link'}
                  onHold={setLink}
                  onClose={away}
                />,
              )
            : null}
          {seen.has('sheet') ? (
            <SheetTab
              key={`s${round.sheet}`}
              offers={offers}
              many={many}
              packages={port.packages}
              l={l}
              home={ref}
              active={method === 'sheet'}
              given={given}
              sample={sample}
              onHold={setSheet}
              onAgain={() =>
                turn(
                  ref.current,
                  () => {
                    setGiven(null);
                    setSheet({ ...FREE, wide: false });
                    setRound((r) => ({ ...r, sheet: r.sheet + 1 }));
                  },
                  { x: -1, wide: true },
                )
              }
            />
          ) : null}
        </div>
      </dialog>
    </AskContext.Provider>
  );
}
