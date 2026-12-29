'use client';

/** Payments: everybody who still owes, by when, and what came in. The bar of the Money page is the way in here as well. */
import { CircleAlert, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useBook, useRead, type PayPage } from '../book';
import {
  sumsOf,
  type Sums,
  type OpenKind,
  type OpenPage,
  type Owed,
} from '../model';
import { useWords, whole, type Words } from '../words';
import { Besides, Entry, KINDS, Owing, Parts, sumsText } from './Owed';
import { Row } from './Pays';
import { useDesk } from './desk-context';
import { Mark, Marker, useAddress, useRoom } from './bits';
import '../css';

/** What came in, cut the way the month is. */
function Came({ w, s }: { w: Words; s: Sums }) {
  const { t } = w;
  const parts = [
    ['gym', t.gymHead, s.gym],
    ['fee', t.fee, s.fee],
    ['back', t.backShort, s.back],
  ] as const;
  const some = parts.filter(([, , n]) => n > 0);
  return (
    <div className="le-came">
      {/* The lengths keep their true share; the words stand under them in their own row, however short a piece is. */}
      <div className="le-came-bar" aria-hidden>
        {some.map(([k, , n]) => (
          <i key={k} data-k={k} style={{ flexGrow: n / (s.paid || 1) }} />
        ))}
      </div>
      <dl>
        {some.map(([k, label, n]) => (
          <div key={k}>
            <dt>
              <i data-k={k} aria-hidden />
              {label}
            </dt>
            <dd dir="ltr">{whole(n)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What somebody typed, once they stop for a moment. An empty field counts at once. */
function usePause(q: string) {
  const [said, setSaid] = useState(q);
  useEffect(() => {
    const wait = setTimeout(() => setSaid(q), q ? 250 : 0);
    return () => clearTimeout(wait);
  }, [q]);
  return q ? said : '';
}

const SIZE = 20;
/** Of what came in, the refunds between the payments are rows too. */
const total = (p: OpenPage | PayPage) => ('lines' in p ? p.lines : p.count);
type Show = OpenKind | 'in';
/** What the address may ask for, and what older links called it. */
const SHOWS: Readonly<Record<string, Show>> = {
  late: 'late',
  coming: 'coming',
  undated: 'undated',
  in: 'in',
  overdue: 'late',
  installment: 'coming',
  paid: 'in',
};
export function Ledger() {
  const w = useWords();
  const room = useRoom();
  const { t, monthName } = w;
  const { money, failed } = useBook();
  const { show: openSheet } = useDesk();
  const [params, put] = useAddress();
  const asked = SHOWS[params.get('show') ?? params.get('status') ?? ''];
  const show: Show = asked ?? KINDS.find((k) => money.open[k].count) ?? 'in';
  const [q, setQ] = useState('');
  const term = usePause(q);
  const [size, setSize] = useState(SIZE);
  /* The month the figures above are of, also while another one is on its way. */
  const month = money.month.month;
  const day = Number(params.get('day')) || undefined;
  const pack = params.get('pack') ?? undefined;
  const key = `list|${show}|${month}|${day ?? ''}|${pack ?? ''}|${term}|${size}`;
  const [got, again] = useRead<OpenPage | PayPage | null>(key, (p) =>
    show === 'in'
      ? p.list(month, { day, pack }, term, size)
      : p.open(show, term, size),
  );
  /* While the next letters are asked for, the answer before them stays, paler. */
  const [last, setLast] = useState<{
    show: Show;
    page: OpenPage | PayPage;
  } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the last answer that arrived
    if (got) setLast({ show, page: got });
  }, [got, show]);
  /* The first of a list came with the page: they stand there at once and the rest joins them below. */
  const first: OpenPage | undefined =
    show !== 'in' && !term && money.open[show].count
      ? { ...money.open[show], rows: money.open[show].list }
      : undefined;
  const page = got ?? (last?.show === show ? last.page : undefined) ?? first;
  const choose = (k: Show) => {
    setSize(SIZE);
    put(
      {
        show: k,
        status: null,
        month: k === 'in' ? month : null,
        day: null,
        pack: null,
        pay: null,
      },
      'replace',
    );
  };
  const open = (o: Owed) => openSheet({ who: o.id });
  const name = useMemo(
    () => new Map(money.month.packs.map((p) => [p.id, p.name])),
    [money],
  );
  const groups = useMemo(() => {
    const out: {
      key: string;
      title: string;
      rows: (OpenPage | PayPage)['rows'];
    }[] = [];
    for (const x of page?.rows ?? []) {
      const own =
        'due' in x
          ? !x.due
            ? 'none'
            : x.late >= 0
              ? 'late'
              : x.due
          : String(x.day);
      let g = out.at(-1);
      if (g?.key !== own) {
        g = {
          key: own,
          title:
            own === 'none' || own === 'late'
              ? ''
              : 'due' in x
                ? x.late === -1
                  ? `${t.tomorrow}${w.rtl ? '، ' : ', '}${w.date(x.due!)}`
                  : w.weekday(x.due!)
                : w.weekday(`${month}-${own.padStart(2, '0')}`),
          rows: [],
        };
        out.push(g);
      }
      (g.rows as unknown[]).push(x);
    }
    return out;
  }, [page, t, w, month]);
  const came = useMemo(
    () => sumsOf(money.month, { day, pack }),
    [money, day, pack],
  );
  const what = pack
    ? name.get(pack)
    : day
      ? w.weekday(`${month}-${String(day).padStart(2, '0')}`)
      : monthName(month);
  const payId = params.get('pay');
  return (
    <main className="mn le" data-tour="wo-payments-ledger" ref={room}>
      <header className="mn-head" data-tour="wo-payments-title">
        <Mark />
        <div className="mn-name">
          <h1 tabIndex={-1}>{t.pays3}</h1>
          <p className="le-sub">{show === 'in' ? <bdi>{what}</bdi> : t.out}</p>
        </div>
      </header>
      {failed ? (
        <div className="mn-fail" role="alert">
          <CircleAlert size={20} aria-hidden />
          <p>
            <b>{t.noMonth}</b>
            <span>{t.noListSay}</span>
          </p>
          <button type="button" className="mn-do" onClick={failed}>
            {t.retry}
          </button>
        </div>
      ) : null}
      <section className="le-top" data-in={show === 'in' || undefined}>
        <div className="mn-cuts le-two" role="group" aria-label={t.pays3}>
          <Marker at={show === 'in' ? 'in' : 'out'} />
          <button
            type="button"
            aria-pressed={show !== 'in'}
            onClick={() =>
              show === 'in' &&
              choose(KINDS.find((k) => money.open[k].count) ?? 'late')
            }
          >
            {t.out}
          </button>
          <button
            type="button"
            aria-pressed={show === 'in'}
            onClick={() => show !== 'in' && choose('in')}
          >
            {t.cameIn}
          </button>
        </div>
        <div className="le-sum">
          <span>{show === 'in' ? <bdi>{what}</bdi> : t.out}</span>
          <b dir="ltr">
            {show === 'in' ? (
              <>
                {whole(came.net)}
                <small> EGP</small>
              </>
            ) : (
              <Owing o={money.open} />
            )}
          </b>
          {show === 'in' ? null : <Besides w={w} o={money.open} />}
        </div>
        {show === 'in' ? (
          <Came w={w} s={came} />
        ) : (
          <Parts w={w} money={money} at={show} choose={choose} wide />
        )}
      </section>
      <section className="le-list" aria-busy={got === undefined || undefined}>
        <div className="le-tools" data-tour="wo-payments-filter">
          <label>
            <Search size={18} aria-hidden />
            <span className="mn-sr">{t.find}</span>
            <input
              value={q}
              placeholder={t.find}
              autoComplete="off"
              onChange={(e) => {
                setQ(e.target.value);
                setSize(SIZE);
              }}
            />
            {q ? (
              <button
                type="button"
                aria-label={t.clear}
                onClick={() => setQ('')}
              >
                <X size={16} strokeWidth={2.4} aria-hidden />
              </button>
            ) : null}
          </label>
          {page ? (
            <p aria-live="polite">
              {t.payN(page.count)}
              <b dir="ltr">
                {'others' in page
                  ? sumsText(page.minor, page.others)
                  : whole(page.minor)}
              </b>
            </p>
          ) : null}
        </div>
        {got === null ? (
          <div className="mn-fail" role="alert">
            <CircleAlert size={20} aria-hidden />
            <p>
              <b>{t.noList}</b>
              <span>{t.noListSay}</span>
            </p>
            <button type="button" className="mn-do" onClick={again}>
              {t.retry}
            </button>
          </div>
        ) : !page ? (
          <ul className="le-wait" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="mn-wait" />
            ))}
          </ul>
        ) : !page.rows.length ? (
          <div className="le-none">
            <b>{q ? t.noFind(q) : t.emptyPart}</b>
            {q ? <p>{t.noFindSay}</p> : null}
            {q ? (
              <button
                type="button"
                className="mn-chip"
                onClick={() => setQ('')}
              >
                {t.clear}
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {groups.map((g) => (
              <section key={g.key} className="le-day">
                {g.title ? (
                  <h2>
                    <span>{g.title}</span>
                  </h2>
                ) : null}
                <ul className={show === 'in' ? 'pa-list' : 'le-rows'}>
                  {g.rows.map((x) =>
                    'due' in x ? (
                      <Entry
                        key={x.id}
                        w={w}
                        o={x}
                        pack={x.packName}
                        open={open}
                        line
                        first={x === page.rows[0] && show === 'late'}
                      />
                    ) : (
                      <Row
                        key={x.id}
                        w={w}
                        p={x}
                        sub={x.packName}
                        month={month}
                        open={payId === x.id}
                        toggle={() =>
                          put({ pay: payId === x.id ? null : x.id }, 'replace')
                        }
                      />
                    ),
                  )}
                </ul>
              </section>
            ))}
            {(got || last) && page.rows.length < total(page) ? (
              <p className="le-more">
                <button
                  type="button"
                  className="mn-chip"
                  onClick={() => setSize((n) => n + SIZE)}
                >
                  {t.moreRows(Math.min(SIZE, total(page) - page.rows.length))}
                </button>
                <span>{t.shown(page.rows.length, String(total(page)))}</span>
              </p>
            ) : null}
          </>
        )}
      </section>
      {show === 'late' && !q && money.open.coming.count ? (
        <section className="le-list">
          <div className="le-tools">
            <h2 className="le-next">{t.isComing}</h2>
            <button
              type="button"
              className="mn-link"
              onClick={() => choose('coming')}
            >
              {t.seeAll(money.open.coming.count)}
            </button>
          </div>
          <ul className="le-rows">
            {money.open.coming.list.slice(0, 6).map((o) => (
              <Entry
                key={o.id}
                w={w}
                o={o}
                pack={o.packName}
                open={open}
                line
              />
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
