'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useContext, useState, type ReactNode } from 'react';
import {
  CLIENT_STATES,
  dataOf,
  type Decision,
  type DecisionKind,
  type JoinedData,
  type MoneyData,
} from '../../../../lib/platform-owner/command-center-overview';
import {
  edges,
  JOURNEY,
  lineOf,
  placeOf,
  PRIORITY_ORDER,
  sideOf,
  STAGES,
  waitingOf,
  type Stage,
} from '../../../../lib/platform-owner/command-center-next';
import {
  amount,
  Amounts,
  Count,
  day,
  Segments,
  useAxis,
  useOverview,
} from '../command/shared';
import { integer, monthLabel } from '../format';
import { Pace, SeatRing, TickBand } from './charts';
import { DueView } from './Due';
import {
  Cohort,
  CurrencyNet,
  JoinMonths,
  Loads,
  PaidMonths,
} from './instruments';
import {
  Badge,
  css,
  DecisionRow,
  pct,
  ReadsContext,
  reportsOf,
  Sheet,
  useLate,
  useNext,
  type Focus,
} from './parts';
import { Uncoached } from './Pulse';
import { SpaceBrowser } from './Spaces';

const Go = ({ to, children }: { to: string; children: ReactNode }) => {
  const { href } = useOverview();
  return (
    <Link href={href(to)} className="ccn-btn" data-main="">
      {children}
    </Link>
  );
};

/** The focused view for whatever was opened. It closes over what it showed, so it leaves intact. */
export function Details({
  focus,
  onClose,
  onBack,
}: {
  focus: Focus | null;
  onClose: () => void;
  onBack: (() => void) | null;
}) {
  const [shown, setShown] = useState<Focus | null>(focus);
  if (focus && focus !== shown) setShown(focus);
  const { t, locale } = useOverview();
  const { n, model, names, scope, rows, month } = useNext();
  const at = shown;
  const space = at?.on === 'space' ? names.get(at.id) : undefined;
  const joined = dataOf(scope.joined);
  const money = dataOf(scope.money);
  const due = dataOf(scope.due);
  const coaches = dataOf(scope.coaches);
  const total = dataOf(scope.clients)?.total ?? 0;
  const period = month || t.periods.all;
  const date = (at: string | undefined) =>
    at ? day(at, locale, { day: 'numeric', month: 'long' }) : '';
  const heads: Record<Exclude<Focus['on'], 'space'>, [string, string?]> = {
    clients: [
      t.clients,
      `${integer(total, locale)} ${n.clientsIn(total, model.workspaceTotal)}`,
    ],
    joined: [n.joined, period],
    money: [n.money, period],
    due: [
      n.due,
      due ? `${date(due.days[0]?.date)} – ${date(due.days.at(-1)?.date)}` : '',
    ],
    coaches: [n.coaches],
    decisions: [t.decisions],
    spaces: [n.spaces, period],
  };
  const [title, sub] =
    at?.on === 'space'
      ? [
          space?.name ?? '',
          space?.clients ? n.clientCount(space.clients.total) : n.rowFailed,
        ]
      : at
        ? heads[at.on]
        : [''];
  const foot = {
    clients: <Go to="/clients">{t.openClients}</Go>,
    joined: <Go to="/clients">{t.openClients}</Go>,
    money: <Go to={reportsOf(model.month)}>{t.openReports}</Go>,
    due: <Go to="/payments">{t.openPayments}</Go>,
    coaches: <Go to="/team">{t.openTeam}</Go>,
    decisions: null,
    spaces: null,
    space:
      at?.on === 'space' ? (
        <Go to={`/workspaces/${at.id}`}>{n.openSpace}</Go>
      ) : null,
  };

  return (
    <Sheet
      open={focus !== null}
      onClose={onClose}
      title={<bdi>{title}</bdi>}
      sub={sub}
      finish={space?.finish}
      foot={at ? foot[at.on] : null}
      lead={
        <>
          {onBack ? (
            <button
              type="button"
              className="ccn-more"
              data-back=""
              onClick={onBack}
              aria-label={n.back}
            >
              <ChevronRight size={18} className="ccn-turn" aria-hidden />
            </button>
          ) : null}
          {space ? <Badge row={space} size="lg" /> : null}
        </>
      }
    >
      {at?.on === 'clients' ? <Clients /> : null}
      {at?.on === 'joined' && joined ? <Joined data={joined} /> : null}
      {at?.on === 'money' && money ? <Money data={money} /> : null}
      {at?.on === 'due' && due ? (
        <DueView key={at.day ?? 'all'} start={at.day} />
      ) : null}
      {at?.on === 'coaches' && coaches ? <Coaches /> : null}
      {at?.on === 'decisions' ? <AllDecisions /> : null}
      {at?.on === 'spaces' && rows ? (
        <SpaceBrowser key={at.sort ?? 'all'} sort={at.sort} />
      ) : null}
      {at?.on === 'space' ? <Space key={at.id} id={at.id} /> : null}
    </Sheet>
  );
}

/** A number and what it counts, at the head of a focused view. */
function Lede({
  value,
  children,
  aside,
}: {
  value: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="ccn-lede">
      <p>
        <strong>{value}</strong>
        <span>{children}</span>
      </p>
      {aside}
    </div>
  );
}

/** Rows that can be compared at a glance: a name, a share, an exact value. */
function Ledger({
  title,
  aside,
  rows,
}: {
  title?: ReactNode;
  aside?: ReactNode;
  rows: {
    id: string;
    label: ReactNode;
    /** 0 to 1, against the largest row or the whole. Left out, nothing is drawn. */
    part?: number;
    tag?: string;
    text: string;
    /** Words, so they read in the language's own direction. */
    said?: boolean;
    note?: string;
    tone?: string;
    now?: boolean;
    href?: string;
  }[];
}) {
  return (
    <section
      className="ccn-ledger"
      data-plain={rows.every((row) => row.part === undefined) || undefined}
    >
      {title ? (
        <h3>
          {title}
          {aside}
        </h3>
      ) : null}
      <ul>
        {rows.map((row) => {
          const inside = (
            <>
              <bdi>
                {row.label}
                {row.tag ? <em>{row.tag}</em> : null}
              </bdi>
              <bdi className="tabular-nums" dir={row.said ? undefined : 'ltr'}>
                {row.text}
              </bdi>
              {row.note === undefined ? null : (
                <small className="tabular-nums" dir="ltr">
                  {row.note}
                </small>
              )}
              {row.part === undefined ? null : <i aria-hidden />}
            </>
          );
          return (
            <li
              key={row.id}
              data-state={row.tone}
              data-now={row.now || undefined}
              style={css({ '--part': row.part ?? 0 })}
            >
              {row.href ? (
                <Link href={row.href}>{inside}</Link>
              ) : (
                <span>{inside}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Clients() {
  const { t, locale, href } = useOverview();
  const { n, scope } = useNext();
  const mix = dataOf(scope.clients);
  if (!mix) return null;
  const spans = edges(JOURNEY.map((state) => mix.states[state]));
  return (
    <>
      <span className="ccn-fan-strip" aria-hidden>
        {JOURNEY.map((state, i) =>
          mix.states[state] ? (
            <i
              key={state}
              data-state={state}
              style={{
                inlineSize: `${(spans[i]!.to - spans[i]!.from) * 100}%`,
              }}
            />
          ) : null,
        )}
      </span>
      {(['on', 'coming', 'off'] as const satisfies Stage[]).map((stage) => {
        const states = STAGES[stage];
        const sum = states.reduce((all, state) => all + mix.states[state], 0);
        return (
          <Ledger
            key={stage}
            title={n.stage[stage]}
            aside={
              <bdi className="tabular-nums">
                {integer(sum, locale)}
                <small>{pct(mix.total ? sum / mix.total : 0, locale)}</small>
              </bdi>
            }
            rows={states.map((state) => ({
              id: state,
              label: t.lens[state],
              part: mix.total ? mix.states[state] / mix.total : 0,
              text: integer(mix.states[state], locale),
              tone: state,
              href: href(`/clients?state=${state}`),
            }))}
          />
        );
      })}
    </>
  );
}

/** Two or three figures that belong together, read across. */
const Trio = ({
  items,
}: {
  items: { label: string; value: ReactNode; note?: ReactNode }[];
}) => (
  <dl className="ccn-trio" style={css({ '--n': items.length })}>
    {items.map((item) => (
      <div key={item.label}>
        <dt>{item.label}</dt>
        <dd>
          {item.value}
          {item.note ? <small>{item.note}</small> : null}
        </dd>
      </div>
    ))}
  </dl>
);

function Joined({ data }: { data: JoinedData }) {
  const { locale } = useOverview();
  const { n, before, month, running, model } = useNext();
  const axis = useAxis(data.months.length, data.months.length - 1);
  const best = data.months.reduce<JoinedData['months'][number] | null>(
    (top, m) => (!top || m.count > top.count ? m : top),
    null,
  );
  return (
    <>
      <Lede
        value={<Count value={data.inPeriod} />}
        aside={
          data.previous ? (
            <Gap now={data.inPeriod} before={data.previous} month={before} />
          ) : null
        }
      >
        {model.month
          ? running
            ? n.joinedNow(month)
            : n.joinedIn(month)
          : n.allTime}
      </Lede>
      {data.months.length === 1 && data.inPeriod > 0 ? (
        <Cohort data={data} />
      ) : (
        <JoinMonths data={data} axis={axis} />
      )}
      <Ledger
        title={n.byMonth}
        rows={data.months
          .map((m, i, list) => {
            const last = list[i - 1];
            const gap = last ? m.count - last.count : null;
            return {
              id: m.month,
              label: monthLabel(m.month, locale, 'long'),
              text: integer(m.count, locale),
              tag:
                data.months.length > 1 && best?.month === m.month && m.count > 0
                  ? n.best
                  : undefined,
              // A month still running is not measured against a finished one.
              note:
                gap === null || (running && i === list.length - 1)
                  ? ''
                  : gap === 0
                    ? '0'
                    : `${gap > 0 ? '+' : '−'}${integer(Math.abs(gap), locale)}`,
            };
          })
          .reverse()}
      />
    </>
  );
}

export function Gap({
  now,
  before,
  month,
}: {
  now: number;
  before: number;
  month: string;
}) {
  const { n } = useNext();
  return (
    <p className="ccn-quiet">
      {now < before
        ? n.toGo(before - now, month)
        : now > before
          ? n.passed(now - before, month)
          : n.matched(month)}
    </p>
  );
}

function Money({ data }: { data: MoneyData }) {
  const { t, locale, href } = useOverview();
  const { n, model, month, before, running, rows: spaces } = useNext();
  const [by, setBy] = useState<keyof MoneyData['splits']>('workspace');
  const [all, setAll] = useState(false);
  const axis = useAxis(data.months.length, data.months.length - 1);
  // The full list of workspaces is already here, so nothing hides in "everything else".
  const split =
    by === 'workspace' && spaces
      ? spaces
          .flatMap((row) =>
            row.money
              ? [
                  {
                    id: row.id,
                    label: row.name,
                    egp: BigInt(row.money.egpMinor),
                  },
                ]
              : [],
          )
          .sort((a, b) => (b.egp > a.egp ? 1 : -1))
      : data.splits[by].map((row) => ({
          id: row.id,
          label: row.label ?? t.rest,
          egp: BigInt(row.convertedEgp),
        }));
  const whole = split.reduce((n, row) => n + (row.egp > 0n ? row.egp : 0n), 0n);
  const of = (egp: bigint) =>
    whole > 0n && egp > 0n ? Number((egp * 1000n) / whole) / 1000 : 0;
  const cut = all ? split.length : 6;
  return (
    <>
      <Lede
        value={
          <bdi dir="ltr" className="tabular-nums">
            {amount(data.egpMinor, 'EGP', locale)}
          </bdi>
        }
        aside={
          data.previous ? (
            <p className="ccn-quiet">
              {n.monthTotal(before)}{' '}
              <bdi dir="ltr" className="tabular-nums">
                {amount(data.previous.egpMinor, 'EGP', locale)}
              </bdi>
            </p>
          ) : null
        }
      >
        {month ? (running ? n.joinedNow(month) : n.joinedIn(month)) : n.allTime}
      </Lede>
      {data.months.length === 1 && data.currencies.length ? (
        <CurrencyNet data={data} />
      ) : data.months.length ? (
        <PaidMonths data={data} axis={axis} />
      ) : null}
      {data.pendingFx > 0 ? (
        <p className="ccn-flag" data-box="">
          <span aria-hidden />
          <span>{t.moneyWaiting(data.pendingFx)}</span>
          <Link href={href(reportsOf(model.month))}>{t.openReports}</Link>
        </p>
      ) : null}
      <div className="ccn-split">
        <Segments
          label={t.splitBy}
          value={by}
          options={(['workspace', 'package', 'currency'] as const).map(
            (value) => ({ value, label: t.split[value] }),
          )}
          onChange={(next) => {
            setBy(next);
            setAll(false);
          }}
        />
        <Ledger
          key={by}
          rows={split.slice(0, cut).map((row) => ({
            id: row.id,
            label: row.label,
            part: of(row.egp),
            text: amount(row.egp.toString(), 'EGP', locale),
            note: pct(of(row.egp), locale),
          }))}
        />
        {split.length > cut ? (
          <button
            type="button"
            className="ccn-btn"
            onClick={() => setAll(true)}
          >
            {n.showMore(split.length - cut)}
          </button>
        ) : null}
        <p className="ccn-quiet">{t.moneyNote}</p>
      </div>
    </>
  );
}

export function OverdueNote() {
  const { href } = useOverview();
  const { n, scope } = useNext();
  const data = dataOf(scope.due);
  if (!data || data.overdue.count === 0) return null;
  return (
    <Link
      href={href('/payments?status=overdue')}
      className="ccn-late"
      data-tour="po-attention-overdue"
    >
      <span>
        <strong>{n.overdue(data.overdue.count)}</strong>
        {data.overdue.oldestDays ? (
          <small>{n.oldestLate(data.overdue.oldestDays)}</small>
        ) : null}
      </span>
      <Amounts rows={data.overdue.totals} />
    </Link>
  );
}

function Coaches() {
  const { t } = useOverview();
  const { n, scope } = useNext();
  const data = dataOf(scope.coaches);
  if (!data) return null;
  return (
    <>
      <Lede
        value={<Count value={data.coaches} />}
        aside={
          data.sales ? <p className="ccn-quiet">{t.sales(data.sales)}</p> : null
        }
      >
        {data.average === null
          ? t.coachesNone
          : n.each(Math.round(data.average), data.coaches)}
      </Lede>
      {data.coaches ? <Loads data={data} /> : null}
      {data.unassigned ? (
        <Uncoached count={data.unassigned} />
      ) : (
        <p className="ccn-quiet">{t.noCoachNone}</p>
      )}
      {data.coaches > 1 && data.most !== null ? (
        <dl className="ccn-facts">
          <div>
            <dt>{n.busiest}</dt>
            <dd>{n.clientCount(data.most)}</dd>
          </div>
        </dl>
      ) : null}
    </>
  );
}

/** Every kind in the owner's order, each with its own count, so a long one never hides the next. */
function AllDecisions() {
  const { t } = useOverview();
  const { model } = useNext();
  const list = waitingOf(model) ?? [];
  if (list.length === 0) return <p className="ccn-quiet">{t.decisionsNone}</p>;
  return PRIORITY_ORDER.map((kind) => (
    <DecisionKindList
      key={kind}
      kind={kind}
      list={list.filter((item) => item.kind === kind)}
    />
  ));
}

const FEW = 5;
function DecisionKindList({
  kind,
  list,
}: {
  kind: DecisionKind;
  list: readonly Decision[];
}) {
  const { n } = useNext();
  const [limit, setLimit] = useState(FEW);
  if (list.length === 0) return null;
  return (
    <section className="ccn-queuepart" data-kind={kind}>
      <h3>
        {n.kind[kind]}
        {list.length > 1 ? (
          <bdi className="tabular-nums">{list.length}</bdi>
        ) : null}
      </h3>
      <p className="ccn-quiet">{n.effect[kind]}</p>
      <ul className="ccn-todos">
        {list.slice(0, limit).map((item) => (
          <li key={item.id}>
            <DecisionRow item={item} named />
          </li>
        ))}
      </ul>
      {list.length > limit ? (
        <button
          type="button"
          className="ccn-link"
          onClick={() => setLimit(limit + 20)}
        >
          {n.showMore(Math.min(20, list.length - limit))}
        </button>
      ) : null}
    </section>
  );
}

/** One workspace, with everything the list already knows about it. */
export function SpaceFacts({ id, brief }: { id: string; brief?: boolean }) {
  const { t, locale } = useOverview();
  const { n, names, running, model, before } = useNext();
  const row = names.get(id);
  if (!row) return null;
  const waiting = (waitingOf(model) ?? []).filter((d) => d.workspaceId === id);
  const pace = (metric: 'joined' | 'money') => {
    const place = placeOf(row, metric);
    if (place === null) return null;
    const line = lineOf(row, metric, running);
    return (
      <Pace
        place={place}
        line={line}
        side={line === null ? undefined : sideOf(place, line, metric)}
      />
    );
  };
  return (
    <>
      {row.clients ? (
        <div className="ccn-mix">
          <TickBand states={row.clients.states} picked={null} ticks={56} />
          <ul>
            {CLIENT_STATES.filter(
              (state) => row.clients!.states[state] > 0,
            ).map((state) => (
              <li key={state} data-state={state}>
                <i aria-hidden />
                {t.lens[state]}
                <bdi className="tabular-nums">
                  {integer(row.clients!.states[state], locale)}
                </bdi>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="ccn-quiet">{t.failed.clients}</p>
      )}
      <dl className="ccn-facts">
        <div>
          <dt>{n.joined}</dt>
          <dd>
            {row.joined ? (
              <>
                <bdi className="tabular-nums">
                  {integer(row.joined.now, locale)}
                </bdi>
                {pace('joined') ?? <small>{n.noEarlier}</small>}
              </>
            ) : (
              <em>{n.rowFailed}</em>
            )}
          </dd>
        </div>
        <div>
          <dt>{n.money}</dt>
          <dd>
            {row.money ? (
              <>
                <bdi dir="ltr" className="tabular-nums">
                  {amount(row.money.egpMinor, 'EGP', locale)}
                </bdi>
                {pace('money') ?? <small>{n.noEarlier}</small>}
              </>
            ) : (
              <em>{n.rowFailed}</em>
            )}
          </dd>
        </div>
        <div>
          <dt>{n.seats}</dt>
          <dd>
            {row.seats ? (
              <>
                <bdi className="tabular-nums">
                  {n.seatsOf(row.seats.used, row.seats.limit)}
                </bdi>
                <small>{pct(row.seats.used / row.seats.limit, locale)}</small>
              </>
            ) : row.seatsFailed ? (
              <em>{n.rowFailed}</em>
            ) : (
              <small>{n.noLimit}</small>
            )}
          </dd>
        </div>
      </dl>
      {row.money && row.money.pendingFx > 0 ? (
        <p className="ccn-flag">
          <span aria-hidden />
          {n.notCounted(row.money.pendingFx)}
        </p>
      ) : null}
      {!brief &&
      running &&
      row.joined?.previous &&
      row.joined.point !== null ? (
        <p className="ccn-quiet">{n.mark(before)}</p>
      ) : null}
      {waiting.length ? (
        <ul className="ccn-todos">
          {waiting.slice(0, brief ? 1 : 8).map((item) => (
            <li key={item.id}>
              <DecisionRow item={item} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Space({ id }: { id: string }) {
  const { t, locale, href } = useOverview();
  const { n, names, running, model } = useNext();
  const row = names.get(id);
  const reads = useContext(ReadsContext);
  const late = useLate(
    row && !row.history && reads.history ? () => reads.history!(id) : null,
  );
  const history = row?.history ?? late.data ?? [];
  const axis = useAxis(history.length, history.length - 1);
  if (!row) return null;
  const waiting = (waitingOf(model) ?? []).filter((d) => d.workspaceId === id);
  const pace = (metric: 'joined' | 'money') => {
    const place = placeOf(row, metric);
    if (place === null) return n.noEarlier;
    const line = lineOf(row, metric, running);
    return (
      <Pace
        place={place}
        line={line}
        side={line === null ? undefined : sideOf(place, line, metric)}
      />
    );
  };
  const mix = row.clients;
  return (
    <>
      <Trio
        items={[
          {
            label: n.joined,
            value: row.joined ? (
              <bdi className="tabular-nums">
                {integer(row.joined.now, locale)}
              </bdi>
            ) : (
              <em>{n.rowFailed}</em>
            ),
            note: row.joined ? pace('joined') : null,
          },
          {
            label: n.money,
            value: row.money ? (
              <bdi dir="ltr" className="tabular-nums">
                {amount(row.money.egpMinor, 'EGP', locale)}
              </bdi>
            ) : (
              <em>{n.rowFailed}</em>
            ),
            note: row.money ? pace('money') : null,
          },
          {
            label: n.seats,
            value: row.seats ? (
              <span className="ccn-seatline">
                <SeatRing {...row.seats} />
                {n.seatsLeft(row.seats.limit - row.seats.used)}
              </span>
            ) : row.seatsFailed ? (
              <em>{n.rowFailed}</em>
            ) : (
              <span>{n.noLimit}</span>
            ),
            note: row.seats ? n.seatsOf(row.seats.used, row.seats.limit) : null,
          },
        ]}
      />
      {row.money && row.money.pendingFx > 0 ? (
        <p className="ccn-flag" data-box="">
          <span aria-hidden />
          <span>{n.notCounted(row.money.pendingFx)}</span>
          <Link href={href(reportsOf(model.month, id))}>{t.openReports}</Link>
        </p>
      ) : null}
      {waiting.length ? (
        <section className="ccn-queuepart">
          <h3>{t.decisions}</h3>
          <ul className="ccn-todos">
            {waiting.slice(0, 8).map((item) => (
              <li key={item.id}>
                <DecisionRow item={item} why />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {mix ? (
        <Ledger
          title={t.clients}
          aside={
            <bdi className="tabular-nums">{integer(mix.total, locale)}</bdi>
          }
          rows={JOURNEY.filter((state) => mix.states[state] > 0).map(
            (state) => ({
              id: state,
              label: t.lens[state],
              part: mix.states[state] / mix.total,
              text: integer(mix.states[state], locale),
              tone: state,
            }),
          )}
        />
      ) : (
        <p className="ccn-quiet">{t.failed.clients}</p>
      )}
      {history.some((m) => m.count > 0) ? (
        <section className="ccn-ledger">
          <h3>{t.joinedTitle}</h3>
          <JoinMonths
            axis={axis}
            data={{
              inPeriod: row.joined?.now ?? 0,
              subscriptions: 0,
              previous: row.joined?.previous ?? null,
              previousPoint: null,
              months: history,
            }}
          />
        </section>
      ) : !row.history && reads.history && !late.data ? (
        <section className="ccn-ledger" aria-busy={!late.failed || undefined}>
          <h3>{t.joinedTitle}</h3>
          {late.failed ? (
            <div className="ccn-retry" role="status">
              <p className="ccn-quiet">{t.failed.joined}</p>
              <button type="button" className="ccn-btn" onClick={late.again}>
                {t.retry}
              </button>
            </div>
          ) : (
            <span className="ccn-late-chart ccn-wait" aria-hidden>
              <span className="ccn-bone" />
            </span>
          )}
        </section>
      ) : null}
    </>
  );
}
