'use client';

/** Adding people, over the list that asked for it. The list stays as it is behind; what was begun stays until it is finished,
    given up, or the page is left. */
import {
  Link2,
  LoaderCircle,
  Sheet as SheetIcon,
  UserPlus,
  X,
} from 'lucide-react';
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
import { METHODS, type Ask, type Method } from './ask';
import type { Hold, LinkTab } from './LinkTab';
import { Manual, type Draft } from './Manual';
import { turn, unfold } from './motion';
import type { Many, Many2, SheetTab } from './SheetTab';
import '../../po/links/base.css';
import '../../po/links/links.css';
import '../../po/links/dialog.css';
import './add.css';

const ICONS = { client: UserPlus, link: Link2, sheet: SheetIcon };
/** The link and the sheet come when somebody is near them: most people add one client. Once here, they stay. */
type Parts = {
  link?: { Tab: typeof LinkTab; around: Around };
  sheet?: { Tab: typeof SheetTab };
};
type Around = (tab: ReactNode) => ReactNode;
/** The page counts who came; this only opens. */
export type Asking = Omit<Ask, 'came'>;
export type Lost = { denied: boolean; retry: () => void } | null;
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
/** Puts the hand where this begins. */
const start = (el: HTMLElement) => {
  const first = el.querySelector<HTMLElement>(
    '.ad-method:not([hidden]) [data-start]',
  );
  first?.focus({ preventScroll: true });
  return !!first;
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
  onAsk,
  lost = null,
}: {
  offers: LinkOffer[] | null;
  countries: Country[];
  port: Port;
  many: Many;
  /** Puts what the registration links know around their tab. */
  links: () => Promise<Around>;
  l: Locale;
  sample?: () => File;
  /** What is on sale is asked for when somebody comes near. */
  onOpen?: () => void;
  /** How the page asks for this, and what the page says on its button. */
  onAsk: (ask: Asking) => void;
  /** What is on sale could not be read. */
  lost?: Lost;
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
  const [parts, setParts] = useState<Parts>({});
  const [failed, setFailed] = useState(false);
  const here = useRef(parts);
  const coming = useRef<Partial<Record<Method, Promise<boolean>>>>({});
  /** Fetches a tab's code once. false: the network said no, and it may be asked again. */
  const bring = useCallback(
    (what: Method): Promise<boolean> => {
      if (what === 'client' || here.current[what]) return Promise.resolve(true);
      return (coming.current[what] ??= (
        what === 'link'
          ? Promise.all([import('./LinkTab'), links()]).then(
              ([m, around]): Parts => ({ link: { Tab: m.LinkTab, around } }),
            )
          : import('./SheetTab').then((m): Parts => ({
              sheet: { Tab: m.SheetTab },
            }))
      ).then(
        (got) => {
          here.current = { ...here.current, ...got };
          setParts(here.current);
          return true;
        },
        () => {
          delete coming.current[what];
          return false;
        },
      ));
    },
    [links],
  );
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

  const dim = useRef<HTMLElement>(null);
  /** The page goes dark: at once when something is pressed, whatever still has to be worked out. */
  const darken = useCallback((on: boolean) => {
    const el = dim.current;
    if (!el) return;
    if (on && !el.matches(':popover-open')) el.showPopover();
    el.toggleAttribute('data-on', on);
  }, []);
  const stand = useCallback(
    (to: Method, from: HTMLElement | null, key: boolean) => {
      const el = ref.current;
      if (!el) return;
      button.current = from;
      byKey.current = key;
      flushSync(() => {
        setMethod(to);
        setFailed(false);
        setSeen((s) => new Set(s).add(to));
        setOpen(true);
      });
      if (to !== 'client' && !here.current[to])
        void bring(to).then((ok) => {
          setFailed(!ok);
          if (ok && matchMedia('(pointer: fine)').matches)
            requestAnimationFrame(() => start(el));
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
      /* A finger did not ask for a keyboard. */
      if (!matchMedia('(pointer: fine)').matches || !start(el))
        el.focus({ preventScroll: true });
    },
    [bring],
  );
  const pressed = useRef(0);
  const show = useCallback(
    (to: Method = 'client', from: HTMLElement | null = null, key = false) => {
      const el = ref.current;
      if (!el || pressed.current || (el.open && !leaving.current)) return;
      leaving.current = false;
      onOpen?.();
      darken(true);
      /* Cutting the page off behind costs a slow computer a third of a second. The answer to the press is painted first. */
      const go = () => {
        pressed.current = 0;
        stand(to, from, key);
      };
      /* From the keyboard the next letter may already be on its way: nothing in between. */
      if (el.open || !from || key) go();
      else
        pressed.current = requestAnimationFrame(() => {
          pressed.current = requestAnimationFrame(go);
        });
    },
    [onOpen, darken, stand],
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
      darken(false);
      const from = button.current;
      unfold(el, from, 'out', byKey.current, () => {
        if (!leaving.current) return;
        leaving.current = false;
        stands.current = false;
        el.close();
        dim.current?.hidePopover();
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
    [darken, setGiven, setRound, setSheet],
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
    const make = () => {
      flushSync(() => setSeen((s) => new Set(s).add('client')));
      /* Laid out once out of sight, so the letters are shaped before somebody waits for them. */
      const el = ref.current;
      if (!el || el.open) return;
      el.style.cssText = 'display:grid;visibility:hidden;pointer-events:none';
      void el.offsetHeight;
      el.style.cssText = '';
    };
    if (!('requestIdleCallback' in window)) {
      const id = setTimeout(make, 1200);
      return () => clearTimeout(id);
    }
    const id = requestIdleCallback(make, { timeout: 4000 });
    return () => cancelIdleCallback(id);
  }, []);
  /* The other two come in the first quiet moment after this has opened. */
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      void bring('link');
      void bring('sheet');
    }, 900);
    return () => clearTimeout(id);
  }, [open, bring]);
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

  const wanted = useRef(method);
  const change = async (to: Method, focus = false) => {
    wanted.current = to;
    if (to === method && !failed) return;
    if (to !== 'client' && !here.current[to]) {
      ref.current
        ?.querySelector(`#ad-tab-${to}`)
        ?.setAttribute('data-coming', '');
      const ok = await bring(to);
      ref.current
        ?.querySelector(`#ad-tab-${to}`)
        ?.removeAttribute('data-coming');
      /* Another tab was pressed meanwhile, or all of it was put away. */
      if (wanted.current !== to || !stands.current) return;
      setFailed(!ok);
    } else setFailed(false);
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
    /* What was pressed has gone with the pane it stood in. */ else if (
      ref.current &&
      !ref.current.contains(document.activeElement)
    )
      start(ref.current);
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
    void change(METHODS[(to + 3) % 3]!, true);
  };
  const give = (what: { file?: File; text?: string }) => {
    if (method !== 'sheet') void change('sheet');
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
  const value = useMemo<Asking>(
    () => ({
      open: (m, from, key) => show(m ?? resumeTo ?? 'client', from, key),
      near: onOpen,
      resume,
    }),
    [show, resume, resumeTo, onOpen],
  );
  useEffect(() => onAsk(value), [value, onAsk]);
  const wide = method === 'sheet' && sheet.wide;
  const Link = parts.link?.Tab,
    Sheet = parts.sheet?.Tab;
  return (
    <>
      <i ref={dim} className="ad-dim" popover="manual" aria-hidden />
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
                  /* A phone shows the short word only. */
                  aria-label={`${t.m.tabs[k]}${some[k] && k !== method ? `${t.comma}${t.m.draft}` : ''}`}
                  aria-controls={`ad-panel-${k}`}
                  tabIndex={k === method ? 0 : -1}
                  onClick={() => void change(k)}
                  onPointerEnter={() => void bring(k)}
                  onFocus={() => void bring(k)}
                >
                  <Icon size={18} strokeWidth={2.2} aria-hidden />
                  <span>{t.m.tabs[k]}</span>
                  <span aria-hidden>{t.m.short[k]}</span>
                  {some[k] && k !== method ? <em aria-hidden /> : null}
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
              lost={lost}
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
          {seen.has('link') && Link
            ? parts.link!.around(
                <Link
                  l={l}
                  home={ref}
                  active={method === 'link'}
                  onHold={setLink}
                  onClose={away}
                />,
              )
            : null}
          {method !== 'client' && !parts[method] ? (
            <section
              className="ad-method ad-coming"
              role="tabpanel"
              id={`ad-panel-${method}`}
              aria-labelledby={`ad-tab-${method}`}
            >
              <div className="ad-now" role="status">
                {failed ? (
                  <>
                    <b>{t.m.partLost}</b>
                    <button
                      type="button"
                      className="ad-soft"
                      data-start
                      onClick={() => void change(method)}
                    >
                      {t.m.retry}
                    </button>
                  </>
                ) : (
                  <>
                    <LoaderCircle className="ad-spin" size={22} aria-hidden />
                    <span className="sr-only">{t.m.opening}</span>
                  </>
                )}
              </div>
            </section>
          ) : null}
          {seen.has('sheet') && Sheet ? (
            <Sheet
              key={`s${round.sheet}`}
              offers={offers}
              lost={lost}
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
    </>
  );
}
