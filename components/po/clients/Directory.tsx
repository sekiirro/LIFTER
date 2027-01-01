'use client';
/* eslint-disable react-hooks/preserve-manual-memoization -- the compiler does not run here; these hold what is heavy to draw */
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Plus, X } from 'lucide-react';
import Link from 'next/link';
import type { ClientDirectoryRow } from '../../../lib/client-directory/directory-v2';
import type { PackageFilterGroup } from '../../../lib/client-directory/filter-options';
import type { ClientTablePreferencesShape } from '../../../lib/client-directory/table-layout';
import {
  readListAddress,
  type ListAddress,
} from '../../../lib/client-directory/list-address';
import { ClientsEmptyState } from '../../clients-table/ClientsEmptyState';
import { ClientsLoadError } from '../../clients-table/ClientsLoadError';
import {
  ClientsTable,
  type ClientsTableProps,
  type ListShown,
} from '../../clients-table/ClientsTable';
import { bestWords, orderIn } from '../../clients-table/PhoneTools';
import { useListPort } from '../../clients-table/port';
import { useAddPeople } from '../../people-in/add/ask';
import { useDeckPage } from '../deck/context';
import { useShellCopy } from '../../shell/wo/hooks';
import type { Gone } from './back';
import { KeysSheet } from './Keys';
import { LangProvider, sayIn } from './kit';
import type { RowFacts } from './rows';
import { arrive, travel } from './travel';
import { Face, isImeKey, useKeys } from './vis';
import './cx.css';
import './tide.css';
/* Last: the owners' reading of the table is written over the table and over both of these. */
import '../../clients-table/po-look.css';

export type ListStart = {
  rows: ClientDirectoryRow[];
  page: number;
  total: number;
  /** Where this page begins and the next one. */
  start: string | null;
  after: string | null;
  facts: RowFacts | null;
  /** Somebody who was open and is no longer in this list. */
  gone: Gone | null;
  /** When the server answered: another answer is another table. */
  stamp: number;
};
export type ListOptions = {
  workspaces: { id: string; name: string }[];
  packages: PackageFilterGroup[];
  trainers: { id: string; name: string; workspaceIds?: string[] }[];
  unassigned: number;
};
/** What the owner looks for first stands next to the name. Everything can still be moved, sized and shown again. */
export const FIRST_LOOK: ClientTablePreferencesShape = {
  columns: (
    [
      ['name', 306],
      ['urgency', 216],
      ['status', 172],
      ['expiry', 480],
      ['trainer', 210],
      ['package', 200],
      ['workspace', 168],
      ['joined', 96],
    ] as const
  ).map(([id, width], order) => ({
    id,
    width,
    order,
    visible: id !== 'joined' && id !== 'workspace' && id !== 'package',
  })),
};
const rows = () => [
  ...document.querySelectorAll<HTMLElement>('.ct-po .ct-body .ct-name'),
];
type Steps = RefObject<((d: 1 | -1) => boolean) | null>;
const move = (d: 1 | -1, steps: Steps) => {
  const l = rows(),
    i = l.findIndex((x) =>
      x.closest('.ct-row')!.contains(document.activeElement),
    );
  /* Over the end of a page the next one opens. */
  if (i >= 0 && !l[i + d] && steps.current?.(d)) return;
  l[Math.max(0, Math.min(l.length - 1, i < 0 ? 0 : i + d))]?.focus();
};
const press = (q: string) => () =>
  document.querySelector<HTMLElement>(q)?.click();
const same = (a: ListAddress, b: ListAddress) =>
  JSON.stringify({ ...a, at: 0 }) === JSON.stringify({ ...b, at: 0 });
/** What the list showed last, for the browser's Back. `from`: the server's answer it grew out of. One visit, one list. */
let kept: {
  from: number;
  search: string;
  address: ListAddress;
  start: ListStart;
} | null = null;

const isNarrow = (a: ListAddress) =>
  a.tokens.length > 0 || Object.values(a.filters).some((x) => x.length);

const isBest = (a: ListAddress) => a.tokens.length > 0 && !a.picked;

/** Nothing is asked but whose they are: the reader's own. */
const isOwn = (a: ListAddress) =>
  a.filters.trainerIds.length > 0 &&
  !isNarrow({ ...a, filters: { ...a.filters, trainerIds: [] } });

export function Directory({
  address,
  start,
  options,
  ws,
  preferences,
  aside,
  pack,
  sold,
  without,
  emptyBody,
  narrowest,
  firstLook = FIRST_LOOK,
}: {
  address: ListAddress;
  /** null: the list could not be read. */
  start: ListStart | null;
  options: ListOptions;
  ws: { id: string; name: string } | null;
  preferences: ClientTablePreferencesShape | null;
  /** How the columns first stand, and what Reset goes back to. */
  firstLook?: ClientTablePreferencesShape;
} & Pick<
  ClientsTableProps,
  'aside' | 'pack' | 'sold' | 'without' | 'emptyBody' | 'narrowest'
>) {
  const { locale } = useShellCopy(),
    { t, n } = sayIn(locale),
    router = useRouter(),
    q = useSearchParams(),
    port = useListPort(),
    frame = useDeckPage(),
    adding = useAddPeople();
  /* The browser's Back brings the answer this page once opened with. What the list showed last is kept here, so it stands there
     again at once: the same page, search and rows. Without it the address is asked again, and the rows wait. */
  const [back] = useState(() =>
      typeof window !== 'undefined' &&
      start &&
      kept?.from === start.stamp &&
      kept.search === window.location.search
        ? { ...kept, changed: sessionStorage.getItem('clients:stale') !== null }
        : null,
    ),
    mine = back && back.from === start?.stamp ? back : null,
    list = mine?.start ?? start,
    shownAddress = mine?.address ?? address;
  const [old, setOld] = useState(() => {
    if (typeof window === 'undefined' || back) return false;
    const o: Record<string, string[]> = {};
    for (const [k, v] of q) (o[k] ??= []).push(v);
    return (
      sessionStorage.getItem('clients:stale') !== null ||
      !same(readListAddress(o), address)
    );
  });
  const seen = useRef(start?.stamp);
  useEffect(() => {
    sessionStorage.removeItem('clients:stale');
    if (
      old &&
      seen.current === start?.stamp &&
      Date.now() - (start?.stamp ?? 0) > 3000
    )
      router.refresh();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the fresh answer is only known here
    else if (old) setOld(false);
  }, [old, router, start?.stamp]);

  const [more, setMore] = useState<RowFacts['rows']>({}),
    facts = useMemo(
      () => ({ ...list?.facts?.rows, ...more }),
      [more, list?.facts],
    ),
    known = useRef(facts);
  useEffect(() => {
    known.current = facts;
  });
  const picture = useCallback(
    (id: string) => (facts[id] ? facts[id].picture : undefined),
    [facts],
  );
  const face = useCallback(
    (row: ClientDirectoryRow, size: number) => {
      const coach = facts[row.clientId]?.coach,
        name = row.responsibleTrainerName;
      return (
        <Face
          who={
            name
              ? { name, look: coach?.name === name ? coach.look : null }
              : null
          }
          size={size}
        />
      );
    },
    [facts],
  );
  const onRows = useCallback(
    (ids: string[]) => {
      const want = ids.filter((id) => !known.current[id]);
      if (!want.length) return;
      void port
        .facts(want, port.can.gyms ? null : (ws?.id ?? null))
        .catch(() => null)
        .then((got) =>
          setMore((m) => ({
            ...m,
            /* One that could not be read is drawn as nothing, not as something still coming. */
            ...Object.fromEntries(
              want.map((id) => [
                id,
                got?.rows[id] ?? { picture: null, coach: null },
              ]),
            ),
          })),
        );
    },
    [port, ws?.id],
  );
  const steps: Steps = useRef(null),
    onSteps = useCallback((turn: Steps['current']) => {
      steps.current = turn;
    }, []);
  const [shown, setShown] = useState<{
      total: number | null;
      narrowed: boolean;
      own: boolean;
      order: ListAddress['sort'];
      /** Words were asked and no order was chosen: whoever fits them best stands first. */
      best: boolean;
      gone: { id: string; name: string } | null;
    } | null>(null),
    [slow, setSlow] = useState(false),
    [heard, setHeard] = useState<string | null>(null);
  const onShown = useCallback(
    (x: ListShown) => {
      setShown({
        total: x.failed ? null : x.total,
        narrowed: isNarrow(x.address),
        own: !!port.own && isOwn(x.address),
        order: x.address.sort,
        best: port.ranks === true && isBest(x.address),
        gone: x.gone,
      });
      if (start && !x.failed)
        kept = {
          from: start.stamp,
          search: window.location.search,
          address: x.address,
          start: {
            ...start,
            rows: x.rows,
            page: x.page,
            total: x.total,
            start: x.start,
            after: x.after,
            gone: null,
            facts: start.facts
              ? {
                  ...start.facts,
                  rows: Object.fromEntries(
                    x.rows.flatMap((c) => {
                      const f = known.current[c.clientId];
                      return f ? [[c.clientId, f]] : [];
                    }),
                  ),
                }
              : null,
          },
        };
    },
    [port.own, port.ranks, start],
  );
  useKeys({
    Slash: () =>
      document.querySelector<HTMLElement>('.ct-po .ct-tokens input')?.focus(),
    KeyS: () =>
      document.querySelector<HTMLElement>('.ct-po .ct-tokens input')?.focus(),
    KeyF: press('.ct-po .ct-toolbar-actions [aria-haspopup=menu]'),
    KeyE: press('.ct-po [data-export]'),
    KeyM: port.own ? press('.ct-scope [aria-pressed=false]') : undefined,
    ArrowDown: () => move(1, steps),
    ArrowUp: () => move(-1, steps),
    KeyJ: () => move(1, steps),
    KeyK: () => move(-1, steps),
    KeyX: () =>
      document.activeElement
        ?.closest('.ct-row')
        ?.querySelector<HTMLElement>('.ct-select button, .ct-select input')
        ?.click(),
  });
  useEffect(() => {
    arrive();
  }, []);
  /* From an empty search box, the arrow goes on into the results. */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        isImeKey(e) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey
      )
        return;
      if (
        e.key === 'ArrowDown' &&
        e.target instanceof HTMLInputElement &&
        e.target.closest('.ct-po .ct-tokens') &&
        !e.target.value &&
        !document.querySelector(
          'dialog[open], [aria-modal="true"]:not([hidden]), [role="dialog"][data-state="open"], [role="menu"], [role="listbox"]',
        )
      ) {
        e.preventDefault();
        rows()[0]?.focus();
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);
  const total = shown ? shown.total : (list?.total ?? 0),
    ownOnly = shown?.own ?? (!!port.own && isOwn(shownAddress)),
    narrowed = !ownOnly && (shown?.narrowed ?? isNarrow(shownAddress)),
    order = shown?.order ?? shownAddress.sort,
    best = shown?.best ?? (port.ranks === true && isBest(shownAddress)),
    left = shown?.gone ?? list?.gone ?? null,
    many = (v: number) =>
      t(
        `${n(v)} ${v === 1 ? 'client' : 'clients'}`,
        v === 1
          ? 'عميل واحد'
          : v === 2
            ? 'عميلين'
            : `${n(v)} ${v % 100 >= 3 && v % 100 <= 10 ? 'عملاء' : 'عميل'}`,
      ),
    found = (v: number) =>
      t(
        v === 0 ? 'No results' : `${n(v)} ${v === 1 ? 'result' : 'results'}`,
        v === 0
          ? 'مفيش نتايج'
          : v === 1
            ? 'نتيجة واحدة'
            : v === 2
              ? 'نتيجتين'
              : `${n(v)} ${v % 100 >= 3 && v % 100 <= 10 ? 'نتايج' : 'نتيجة'}`,
      ),
    gyms = options.workspaces.length,
    nobody = !!ws && !!list && !list.total && !isNarrow(shownAddress);
  return (
    <LangProvider value={locale}>
      <main className="cx cx-list" data-tour="wo-clients-title">
        <header className="cx-title">
          <span aria-hidden>
            <svg viewBox="0 0 32 32">
              <circle cx="12" cy="10" r="5.2" />
              <path d="M2.500 26.500a9.500 9.500 0 0 1 19 0 1.500 1.500 0 0 1-1.500 1.500H4a1.500 1.500 0 0 1-1.500-1.500z" />
              <path
                opacity="0.6"
                d="M20 5.300a5.200 5.200 0 1 1 .4 9.700M24.500 28H28a1.500 1.500 0 0 0 1.500-1.500 9.500 9.500 0 0 0-7.300-9.200"
              />
            </svg>
          </span>
          <div>
            <h1>{t('Clients', 'العملاء')}</h1>
            <p>
              {/* The frame says which gym. Here stands how many, and it follows the search. */}
              {start && total !== null && (
                <span role="status">
                  {slow
                    ? t('Looking…', 'بندوّر…')
                    : narrowed
                      ? found(total)
                      : ownOnly
                        ? port.own!.words.count(many(total))
                        : ws
                          ? many(total)
                          : t(
                              `${many(total)} in ${n(gyms)} ${gyms === 1 ? 'workspace' : 'workspaces'}`,
                              `${many(total)} في ${gyms === 1 ? 'مساحة واحدة' : gyms === 2 ? 'مساحتين' : `${n(gyms)} ${gyms <= 10 ? 'مساحات' : 'مساحة'}`}`,
                            )}
                </span>
              )}
              {start && total !== null && total > 1 && (
                <span className="cx-order">
                  {best ? bestWords(locale) : orderIn(order, locale)}
                </span>
              )}
            </p>
          </div>
          {total ? (
            <ul
              className="tw-key"
              aria-label={t('How to read a row', 'إزاي تقرا الصف')}
            >
              <li data-k="top">
                <i aria-hidden />
                {t('check-in sent', 'متابعة اتبعتت')}
              </li>
              <li data-k="low">
                <i aria-hidden />
                {t('reviewed', 'اتراجعت')}
              </li>
              <li data-k="line" data-m="weight">
                <i aria-hidden />
                {t('weight', 'الوزن')}
              </li>
            </ul>
          ) : null}
          {/* An empty gym is offered it once, in the middle of the page. */}
          {!ws ||
          port.can.add === false ||
          (start && nobody) ? null : adding ? (
            /* It opens over this page. A link would be asked about unsaved work each time somebody comes back to it. */
            <button
              type="button"
              className="cx-go cx-add"
              aria-haspopup="dialog"
              onPointerEnter={adding.near}
              onClick={(e) =>
                adding.open(undefined, e.currentTarget, !e.detail)
              }
            >
              <Plus size={17} aria-hidden />
              <span data-words>
                {adding.resume ?? t('Add client', 'ضيف عميل')}
              </span>
            </button>
          ) : (
            <Link
              className="cx-go cx-add"
              href={`/clients/add?workspace=${ws.id}`}
            >
              <Plus size={17} aria-hidden />
              {t('Add client', 'ضيف عميل')}
            </Link>
          )}
          <KeysSheet
            where="list"
            exports={port.can.data}
            picks={port.can.plans !== false}
            own={!!port.own}
          />
        </header>
        {left && heard !== left.id && (
          <p className="cx-left" role="status">
            <span>
              {t('No longer in this list: ', 'مابقاش في القايمة دي: ')}
              <Link
                href={`/clients/${left.id}?${new URLSearchParams(ws ? { workspace: ws.id } : {})}`}
              >
                <bdi>{left.name}</bdi>
              </Link>
            </span>
            <button
              type="button"
              aria-label={t('Close', 'اقفل')}
              onClick={() => setHeard(left.id)}
            >
              <X size={16} aria-hidden />
            </button>
          </p>
        )}
        {!start || !list ? (
          <ClientsLoadError locale={locale} />
        ) : nobody ? (
          <ClientsEmptyState
            locale={locale}
            workspaceId={ws.id}
            canAdd={port.can.add !== false}
            body={emptyBody}
          />
        ) : (
          <div className="contents" aria-busy={old || undefined}>
            <ClientsTable
              key={start.stamp}
              look="po"
              picture={picture}
              face={face}
              leave={travel}
              onRows={onRows}
              onShown={onShown}
              onSlow={setSlow}
              onSteps={onSteps}
              /* The frame is on its way to another gym: this list no longer speaks for the address. */
              hold={old || (!!ws && !!frame.ws && frame.ws.id !== ws.id)}
              recheck={!!mine?.changed}
              initialLook={firstLook}
              initialPreferences={preferences ?? firstLook}
              canExport={port.can.data}
              platformMode={!ws}
              workspaces={options.workspaces}
              rows={list.rows}
              nextCursor={null}
              start={{
                tokens: shownAddress.tokens,
                picked: shownAddress.picked,
                filters: shownAddress.filters,
                page: list.page,
                total: list.total,
                start: list.start,
                after: list.after,
              }}
              expiringHours={shownAddress.within}
              sort={shownAddress.sort}
              locale={locale}
              workspaceId={ws?.id ?? null}
              canAdd={!!ws && port.can.add !== false}
              aside={aside}
              pack={pack}
              sold={sold}
              without={without}
              emptyBody={emptyBody}
              narrowest={narrowest}
              canReassignTrainer={port.can.reassign}
              filterOptions={{
                packages: options.packages,
                trainers: options.trainers,
              }}
              initialTrainerFacets={{
                status: 'ok',
                trainers: options.trainers,
                unassignedCount: options.unassigned,
              }}
            />
          </div>
        )}
      </main>
    </LangProvider>
  );
}
