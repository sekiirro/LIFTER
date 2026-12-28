'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  dataOf,
  type ClientMix,
  type ClientState,
  type CoachData,
  type Decision,
  type DueData,
  type JoinedData,
  type MoneyData,
} from '../../../../lib/platform-owner/command-center-overview';
import {
  arrange,
  share,
  sideOf,
  waitingOf,
  type PartId,
} from '../../../../lib/platform-owner/command-center-next';
import type { PartName } from '../../../../lib/platform-owner/command-center-next.copy';
import {
  amount,
  Amounts,
  Count,
  useAxis,
  useOverview,
} from '../command/shared';
import { Agenda, CutOff, LateTotal } from './Due';
import {
  DateRail,
  Dial,
  Fan,
  JoinMonths,
  Cohort,
  CurrencyNet,
  PaidMonths,
  Loads,
  LoadsArt,
  useFanParts,
} from './instruments';
import {
  Chevron,
  css,
  DecisionRow,
  Head,
  KindIcon,
  pct,
  Recovery,
  reportsOf,
  longness,
  useDecisionText,
  useNext,
  type Focus,
  type SortKey,
} from './parts';
import { sorted, SortPick, SpaceList, SpaceRow, useVerdict } from './Spaces';

/** Direction A. Every fact has its own small instrument; one rule about solid and faint joins them. */
export function Pulse() {
  const { model, scope, rows, rowsPending } = useNext();
  const slots = {
    decisions: model.decisions,
    joined: scope.joined,
    money: scope.money,
    due: scope.due,
    coaches: scope.coaches,
  };
  const order: PartId[] = ['decisions', 'joined', 'money', 'due', 'coaches'];
  // A part still on its way keeps its place; only one that failed gives it up.
  const here = order.filter((id) => slots[id].status !== 'unavailable');
  const lost: PartName[] = [
    ...(scope.clients.status === 'unavailable' ? (['clients'] as const) : []),
    ...order.filter((id) => slots[id].status === 'unavailable'),
    ...(rows || rowsPending ? [] : (['roster'] as const)),
  ];
  const list = Boolean(rows) || rowsPending;
  const { first, side } = arrange(here);
  return (
    <>
      <Recovery parts={lost} />
      <div className="ccn-wide ccn-pulse">
        <Clients />
        <div className="ccn-first" data-n={first.length}>
          {first.map((id) => (
            <Part key={id} id={id} />
          ))}
        </div>
        {/* Two columns that end together: the list and the coaches on one side, what comes in on the
            other. With one of them gone, the other keeps the list company. */}
        <div
          className="ccn-second"
          data-n={
            Number(list) + (list ? Math.min(1, side.length) : side.length)
          }
        >
          {list ? (
            <div>
              {rows ? <Spaces /> : <CardWait part="spaces" size={392} />}
              {side.length === 2 ? <Part id="coaches" wide /> : null}
            </div>
          ) : null}
          {(list ? side.slice(0, 1) : side).map((id) => (
            <Part key={id} id={id} />
          ))}
        </div>
      </div>
      <div className="ccn-phone ccn-pulse">
        <PhonePulse />
      </div>
    </>
  );
}

function Part({ id, wide }: { id: PartId; wide?: boolean }) {
  const { model, scope } = useNext();
  const joined = dataOf(scope.joined);
  const money = dataOf(scope.money);
  const due = dataOf(scope.due);
  const coaches = dataOf(scope.coaches);
  const decisions = waitingOf(model);
  if (id === 'decisions' && decisions) return <Waiting list={decisions} />;
  if (id === 'joined' && joined) return <Joined data={joined} />;
  if (id === 'money' && money) return <Money data={money} />;
  if (id === 'due' && due) return <Due data={due} />;
  if (id === 'coaches' && coaches)
    return <Coaches data={coaches} wide={wide} />;
  return (
    <CardWait
      part={id}
      size={
        {
          decisions: 'var(--h-first)',
          joined: 'var(--h-first)',
          money: 'var(--h-first)',
          due: 640,
          coaches: 212,
        }[id]
      }
    />
  );
}

/** A card's own room while it is read, so nothing around it moves when it arrives. */
const CardWait = ({ part, size }: { part: string; size: number | string }) => (
  <div
    className="ccn-card ccn-wait"
    data-part={part}
    style={{ minBlockSize: size }}
    aria-hidden
  >
    <span className="ccn-bone" style={{ inlineSize: '38%' }} />
    <span className="ccn-bone" style={{ inlineSize: '56%', blockSize: 34 }} />
    <span className="ccn-bone" style={{ flex: 1 }} />
  </div>
);

function Clients() {
  const { t, href } = useOverview();
  const { n, scope, model } = useNext();
  const [picked, setPicked] = useState<ClientState | null>(null);
  const mix = dataOf(scope.clients);
  const parts = useFanParts(mix?.states);
  if (!mix)
    return scope.clients.status === 'pending' ? (
      <div
        className="ccn-wait"
        style={{ blockSize: 'var(--h-clients)' }}
        aria-hidden
      >
        <span className="ccn-bone" style={{ inlineSize: 220, blockSize: 40 }} />
        <span
          className="ccn-bone"
          style={{
            blockSize: 'calc(var(--h-clients) - 48px)',
            marginBlockStart: 8,
          }}
        />
      </div>
    ) : null;
  return (
    <section className="ccn-clients" data-tour="po-clients">
      <h2 className="ccn-vh">{t.clients}</h2>
      <div className="ccn-clients-top">
        <p className="ccn-lead" aria-live="polite">
          <strong>
            <Count value={picked ? mix.states[picked] : mix.total} />
          </strong>
          <span>
            {picked
              ? t.lensLine[picked]
              : n.clientsIn(mix.total, model.workspaceTotal)}
          </span>
        </p>
        {mix.total === 0 ? (
          <Link
            href={href('/registration-links')}
            className="ccn-btn"
            data-main=""
          >
            {t.zeroAction}
          </Link>
        ) : (
          <Link
            href={href(
              picked === 'pending'
                ? '/registration-approvals'
                : picked
                  ? `/clients?state=${picked}`
                  : '/clients',
            )}
            className="ccn-link"
          >
            {picked === 'pending'
              ? t.openApprovals
              : picked
                ? n.openThese
                : t.openClients}
            <Chevron />
          </Link>
        )}
      </div>
      {mix.total ? (
        <div role="group" aria-label={t.lenses}>
          <Fan
            parts={parts}
            picked={picked}
            onPick={(id) => setPicked(id as ClientState | null)}
          />
        </div>
      ) : null}
    </section>
  );
}

/** What comes first in the owner's order, given the page's one filled surface and the reason it matters. */
export function Lead({ item }: { item: Decision }) {
  const { href } = useOverview();
  const text = useDecisionText()(item);
  return (
    <Link
      href={href(item.href)}
      className="ccn-accent"
      data-tour={`po-attention-${item.kind}`}
    >
      <span className="ccn-accent-top">
        <KindIcon kind={item.kind} />
        <bdi>{text.where ?? text.whole}</bdi>
        {text.wait ? <span>{text.wait}</span> : null}
      </span>
      <strong>{text.what}</strong>
      <span className="ccn-accent-foot">
        <span>{text.effect}</span>
        <b>{text.verb}</b>
      </span>
    </Link>
  );
}

function Waiting({ list }: { list: readonly Decision[] }) {
  const { t } = useOverview();
  const { n, open } = useNext();
  const [first, ...rest] = list;
  return (
    <section
      className="ccn-card"
      data-part="decisions"
      data-tour="po-decisions"
    >
      <Head title={t.decisions} />
      {first ? (
        <>
          <Lead item={first} />
          <ul className="ccn-todos">
            {rest.slice(0, 3).map((item) => (
              <li key={item.id}>
                <DecisionRow item={item} />
              </li>
            ))}
          </ul>
          {list.length > 4 ? (
            <button
              type="button"
              className="ccn-link"
              onClick={() => open({ on: 'decisions' })}
            >
              {n.allDecisions(list.length)}
              <Chevron />
            </button>
          ) : null}
        </>
      ) : (
        <Clear />
      )}
    </section>
  );
}

export function Clear() {
  const { t } = useOverview();
  return (
    <p className="ccn-clear">
      <span>
        <Check size={20} aria-hidden />
      </span>
      {t.decisionsNone}
    </p>
  );
}

/** One number, what it counts, and how it stands against the month before. */
export function Figure({
  value,
  label,
  chip,
  tone,
}: {
  value: React.ReactNode;
  label: string;
  chip?: string | null;
  tone?: 'ahead' | 'near' | 'behind';
}) {
  return (
    <div className="ccn-figure" aria-live="polite">
      <strong>{value}</strong>
      <span>{label}</span>
      {chip ? <em data-side={tone}>{chip}</em> : null}
    </div>
  );
}

/** The month before at this day and time as a share of its whole; the whole for a closed month. */
export function useThen() {
  const { scope, running } = useNext();
  const joined = dataOf(scope.joined);
  const money = dataOf(scope.money);
  return {
    joined: !running
      ? 1
      : joined?.previous && joined.previousPoint !== null
        ? joined.previousPoint / joined.previous
        : null,
    money: !running
      ? 1
      : money?.previousPointMinor
        ? share(money.previousPointMinor, money.previous?.egpMinor ?? null)
        : null,
  };
}

function Joined({ data }: { data: JoinedData }) {
  const { locale } = useOverview();
  const { n, model, month, before, running } = useNext();
  const then = useThen().joined;
  const axis = useAxis(data.months.length, data.months.length - 1);
  const part = data.previous ? data.inPeriod / data.previous : null;
  return (
    <section className="ccn-card" data-part="joined">
      <Head title={n.joined} focus={{ on: 'joined' }} />
      <Figure
        value={<Count key={model.period} value={data.inPeriod} />}
        label={
          model.month
            ? running
              ? n.joinedNow(month)
              : n.joinedIn(month)
            : n.allTime
        }
        chip={part === null ? null : n.ofMonth(pct(part, locale), before)}
        tone={
          part === null || then === null
            ? undefined
            : sideOf(part, then, 'joined')
        }
      />
      {data.months.length === 1 && data.inPeriod > 0 ? (
        <Cohort data={data} />
      ) : data.months.length ? (
        <JoinMonths data={data} axis={axis} />
      ) : (
        <p className="ccn-quiet">{n.zeroJoined}</p>
      )}
    </section>
  );
}

function Money({ data }: { data: MoneyData }) {
  const { t, locale, href } = useOverview();
  const { n, model, month, before, running } = useNext();
  const then = useThen().money;
  const axis = useAxis(data.months.length, data.months.length - 1);
  const part = share(data.egpMinor, data.previous?.egpMinor ?? null);
  return (
    <section className="ccn-card" data-part="money" data-tour="po-collections">
      <Head title={n.money} focus={{ on: 'money' }} />
      <Figure
        value={
          <bdi dir="ltr" className="tabular-nums">
            {amount(data.egpMinor, 'EGP', locale)}
          </bdi>
        }
        label={
          month ? (running ? n.joinedNow(month) : n.joinedIn(month)) : n.allTime
        }
      />
      {part !== null ? (
        <Dial
          part={part}
          then={running ? then : null}
          closed={!running}
          foot={
            <>
              <span>{before}</span>
              <bdi dir="ltr" className="tabular-nums">
                {amount(data.previous!.egpMinor, 'EGP', locale)}
              </bdi>
            </>
          }
        />
      ) : data.months.length === 1 &&
        data.currencies.length > 0 &&
        data.currencies.length <= 3 ? (
        <CurrencyNet data={data} />
      ) : data.months.length ? (
        <PaidMonths data={data} axis={axis} />
      ) : (
        <p className="ccn-quiet">{n.zeroMoney}</p>
      )}
      {data.pendingFx > 0 ? (
        <p className="ccn-flag" data-tour="po-fx">
          <span aria-hidden />
          {n.notCounted(data.pendingFx)}
          <Link href={href(reportsOf(model.month))}>{t.openReports}</Link>
        </p>
      ) : null}
    </section>
  );
}

/** What is late, what is coming, on which day, and how much: in that order. */
function Due({ data }: { data: DueData }) {
  const { t } = useOverview();
  const { n, open } = useNext();
  const axis = useAxis(data.days.length, 0);
  return (
    <section
      className="ccn-card"
      data-part="due"
      data-quiet={(!data.upcoming.count && !data.overdue.count) || undefined}
    >
      <Head title={n.due} focus={{ on: 'due' }} />
      <div className="ccn-sums" data-one={!data.overdue.count || undefined}>
        <LateTotal />
        <div>
          <strong>
            <Count value={data.upcoming.count} />
          </strong>
          <span>{n.dueCount(data.upcoming.count)}</span>
          <Amounts rows={data.upcoming.totals} />
        </div>
      </div>
      {data.upcoming.count ? (
        <>
          <DateRail data={data} axis={axis} />
          <Agenda data={data} from={axis.kept} />
          <CutOff />
          <button
            type="button"
            className="ccn-link"
            onClick={() => open({ on: 'due' })}
          >
            {n.seeAll(data.upcoming.count)}
            <Chevron />
          </button>
        </>
      ) : (
        <p className="ccn-quiet">{t.dueNoneDay}</p>
      )}
    </section>
  );
}

/** Clients nobody follows yet, as a second figure of the same card, with the way to fix it. */
export function Uncoached({
  count,
  quiet,
}: {
  count: number;
  /** On a card the action is a link like the others there; in a panel it is a button. */
  quiet?: boolean;
}) {
  const { href } = useOverview();
  const { n } = useNext();
  if (!count) return null;
  return (
    <div className="ccn-uncoached">
      <p>
        <strong>
          <Count value={count} />
        </strong>
        <span>{n.noCoach(count)}</span>
      </p>
      <Link
        href={href('/clients?coach=none')}
        className={quiet ? 'ccn-link' : 'ccn-btn'}
        aria-label={`${n.assign}, ${n.unassigned(count)}`}
      >
        {n.assign}
        {quiet ? <Chevron /> : null}
      </Link>
    </div>
  );
}

function Coaches({ data, wide }: { data: CoachData; wide?: boolean }) {
  const { t } = useOverview();
  const { n } = useNext();
  return (
    <section
      className="ccn-card"
      data-part="coaches"
      data-wide={wide || undefined}
    >
      <Head title={n.coaches} focus={{ on: 'coaches' }} />
      <Figure
        value={<Count value={data.coaches} />}
        label={
          data.average === null
            ? t.coachesNone
            : n.each(Math.round(data.average), data.coaches)
        }
      />
      {data.coaches ? <Loads data={data} /> : null}
      <Uncoached count={data.unassigned} quiet />
    </section>
  );
}

function Spaces() {
  const { n, rows, before, running, open } = useNext();
  const [key, setKey] = useState<SortKey>('largest');
  const list = rows ?? [];
  const verdict = useVerdict('joined');
  const marked = running && verdict.placed.length > 0;
  return (
    <section className="ccn-card" data-part="spaces">
      <header className="ccn-card-head">
        <div>
          <h2>{n.spaces}</h2>
          {verdict.placed.length > 1 ? <p>{verdict.text}</p> : null}
        </div>
        {list.length > 5 ? <SortPick value={key} onChange={setKey} /> : null}
      </header>
      <SpaceList rows={sorted(list, key).slice(0, 5)} />
      <footer className="ccn-card-foot">
        {marked ? <p className="ccn-quiet">{n.mark(before)}</p> : <span />}
        {list.length > 5 ? (
          <button
            type="button"
            className="ccn-link"
            onClick={() => open({ on: 'spaces', sort: key })}
          >
            {n.seeAll(list.length)}
            <Chevron />
          </button>
        ) : null}
      </footer>
    </section>
  );
}

/* ---- phone: read in ten seconds, open what matters ------------------------------------------------ */

function PhonePulse() {
  const { t } = useOverview();
  const { model, scope, rows, rowsPending, open, n } = useNext();
  const decisions = waitingOf(model);
  const first = decisions?.[0];
  return (
    <>
      {first ? (
        <div className="ccn-stackcard" data-more={decisions!.length > 1}>
          <Lead item={first} />
          {decisions!.length > 1 ? (
            <button type="button" onClick={() => open({ on: 'decisions' })}>
              {n.allDecisions(decisions!.length)}
              <Chevron />
            </button>
          ) : null}
        </div>
      ) : decisions ? (
        <Clear />
      ) : model.decisions.status === 'pending' ? (
        <div className="ccn-wait" aria-hidden>
          <div
            className="ccn-card"
            style={{ blockSize: 'var(--h-decision)' }}
          />
        </div>
      ) : null}
      {scope.clients.status === 'pending' ? (
        <div className="ccn-wait" aria-hidden>
          <span
            className="ccn-bone"
            style={{ blockSize: 'var(--h-clients-s)' }}
          />
        </div>
      ) : (
        <PhoneClients mix={dataOf(scope.clients)} />
      )}
      <Tiles />
      {rows?.length ? (
        <section className="ccn-card" data-part="spaces">
          <header className="ccn-card-head">
            <h2>{n.spaces}</h2>
            {rows.length > 4 ? (
              <button
                type="button"
                className="ccn-link"
                onClick={() => open({ on: 'spaces' })}
              >
                {n.seeAll(rows.length)}
                <Chevron />
              </button>
            ) : null}
          </header>
          <ul className="ccn-spaces">
            {rows.slice(0, 4).map((row) => (
              <SpaceRow key={row.id} row={row} />
            ))}
          </ul>
        </section>
      ) : rowsPending ? (
        <CardWait part="spaces" size={320} />
      ) : null}
      <span className="ccn-vh">{t.now}</span>
    </>
  );
}

function PhoneClients({ mix }: { mix: ClientMix | null }) {
  const { t } = useOverview();
  const { n, model, open } = useNext();
  if (!mix) return null;
  const { active, expiring, expired } = mix.states;
  return (
    <button
      type="button"
      className="ccn-clients"
      data-tour="po-clients"
      aria-haspopup="dialog"
      onClick={() => open({ on: 'clients' })}
    >
      <span className="ccn-lead">
        <strong>
          <Count value={mix.total} />
        </strong>
        <span>{n.clientsIn(mix.total, model.workspaceTotal)}</span>
        <Chevron />
      </span>
      {mix.total ? (
        <Fan
          parts={[
            {
              id: 'active',
              tone: 'active',
              label: t.lens.active,
              count: active,
            },
            {
              id: 'expiring',
              tone: 'expiring',
              label: t.lens.expiring,
              count: expiring,
            },
            {
              id: 'expired',
              tone: 'expired',
              label: t.lens.expired,
              count: expired,
            },
            {
              id: 'others',
              tone: 'frozen',
              label: n.others,
              count: mix.total - active - expiring - expired,
            },
          ]}
        />
      ) : null}
    </button>
  );
}

function Tile({
  focus,
  title,
  value,
  note,
  tone,
  detail,
  children,
}: {
  focus: Focus;
  title: string;
  value: React.ReactNode;
  note: string;
  tone?: string;
  detail?: string;
  children: React.ReactNode;
}) {
  const { open } = useNext();
  return (
    <li>
      <button type="button" className="ccn-tile" onClick={() => open(focus)}>
        <span>{title}</span>
        <strong>{value}</strong>
        <small data-tone={tone}>{note}</small>
        {detail ? (
          <span className="ccn-tile-detail">{detail}</span>
        ) : (
          <span className="ccn-tile-art" aria-hidden>
            {children}
          </span>
        )}
      </button>
    </li>
  );
}

const TileWait = ({ on }: { on: boolean }) =>
  on ? (
    <li className="ccn-wait" aria-hidden>
      <div className="ccn-tile" style={{ minBlockSize: 'var(--h-tile)' }} />
    </li>
  ) : null;

/** Small readings that open into the full instrument. A missing one never leaves a gap. */
function Tiles() {
  const { locale, t } = useOverview();
  const { n, scope, before, running, month } = useNext();
  const then = useThen().money;
  const joined = dataOf(scope.joined);
  const money = dataOf(scope.money);
  const due = dataOf(scope.due);
  const coaches = dataOf(scope.coaches);
  const reach =
    money && share(money.egpMinor, money.previous?.egpMinor ?? null);
  const last = joined?.months.slice(-8) ?? [];
  const peak = Math.max(1, joined?.previous ?? 0, ...last.map((m) => m.count));
  return (
    <ul className="ccn-tiles">
      {joined ? (
        <Tile
          focus={{ on: 'joined' }}
          title={n.joined}
          value={<Count key={month} value={joined.inPeriod} />}
          detail={
            last.length === 1 && joined.inPeriod > 0
              ? t.started(joined.subscriptions)
              : undefined
          }
          note={
            joined.previous
              ? n.ofMonth(
                  pct(joined.inPeriod / joined.previous, locale),
                  before,
                )
              : month || n.allTime
          }
        >
          <span className="ccn-mini-bars" dir="ltr">
            {last.map((m, i) => (
              <i
                key={m.month}
                data-now={i === last.length - 1 || undefined}
                style={{ blockSize: `${(m.count / peak) * 100}%` }}
              />
            ))}
          </span>
        </Tile>
      ) : (
        <TileWait on={scope.joined.status === 'pending'} />
      )}
      {money ? (
        <Tile
          focus={{ on: 'money' }}
          title={n.money}
          value={
            <bdi
              dir="ltr"
              className="tabular-nums"
              data-long={longness(amount(money.egpMinor, 'EGP', locale))}
            >
              {amount(money.egpMinor, 'EGP', locale)}
            </bdi>
          }
          note={
            money.pendingFx
              ? n.notCountedShort(money.pendingFx)
              : reach === null
                ? month || n.allTime
                : n.ofMonth(pct(reach, locale), before)
          }
          tone={money.pendingFx ? 'warm' : undefined}
        >
          {reach === null ? null : (
            <span
              className="ccn-mini-reach"
              dir="ltr"
              style={
                {
                  '--at': Math.max(0, Math.min(1, reach)),
                  '--now': then ?? 1,
                } as React.CSSProperties
              }
            >
              <i />
              {running && then !== null ? <b /> : null}
            </span>
          )}
        </Tile>
      ) : (
        <TileWait on={scope.money.status === 'pending'} />
      )}
      {due ? (
        <Tile
          focus={{ on: 'due' }}
          title={n.due}
          value={<Count value={due.upcoming.count} />}
          note={
            due.overdue.count
              ? n.overdue(due.overdue.count)
              : n.dueCount(due.upcoming.count)
          }
          tone={due.overdue.count ? 'late' : undefined}
        >
          <span className="ccn-mini-days" dir="ltr">
            {due.days.map((d) => (
              <i
                key={d.date}
                data-some={d.count > 0 || undefined}
                style={css({
                  '--h': d.count / Math.max(1, ...due.days.map((x) => x.count)),
                })}
              />
            ))}
          </span>
        </Tile>
      ) : (
        <TileWait on={scope.due.status === 'pending'} />
      )}
      {coaches ? (
        <Tile
          focus={{ on: 'coaches' }}
          title={n.coaches}
          value={<Count value={coaches.coaches} />}
          note={
            coaches.unassigned
              ? n.unassigned(coaches.unassigned)
              : coaches.average === null
                ? ''
                : n.each(Math.round(coaches.average), coaches.coaches)
          }
          tone={coaches.unassigned ? 'warm' : undefined}
        >
          <LoadsArt data={coaches} />
        </Tile>
      ) : (
        <TileWait on={scope.coaches.status === 'pending'} />
      )}
    </ul>
  );
}
