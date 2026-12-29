'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Users } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import type { OverviewMember, summarize } from '../../lib/team/overview';
import { cn } from '../../lib/utils';
import {
  Count,
  Key,
  SERIES_CLASS,
  fill,
  initials,
  num,
  type Series,
  type Tip,
} from './bits';
import { Ring } from './TeamKpis';
import styles from './team.module.css';

type ClientList =
  | { status: 'ok'; clients: { id: string; name: string }[]; more: boolean }
  | { status: 'unavailable' };

export type LoadTrainerClients = (input: {
  workspaceId: string;
  trainerId: string;
}) => Promise<ClientList>;

export type PanelContext = {
  locale: Locale;
  m: Messages;
  tip: Tip;
  summary: ReturnType<typeof summarize>;
  workspaceId: string | null;
  period: { start: string; end: string } | null;
  /** null = the current month, otherwise the selected month's label. */
  monthLabel: string | null;
  loadClients?: LoadTrainerClients;
};

export function roleLabel(member: OverviewMember, m: Messages) {
  return member.role === 'trainer'
    ? m['s94.team.trainer']
    : m[`s93.team.role.${member.role}`];
}

function AssignedClients({
  member,
  context,
}: {
  member: OverviewMember;
  context: PanelContext;
}) {
  const { m, locale, workspaceId, loadClients } = context;
  const [attempt, setAttempt] = useState(0);
  const key = `${member.id}:${attempt}`;
  const [state, setState] = useState<{ key: string; result: ClientList }>();
  useEffect(() => {
    if (!workspaceId || !loadClients) return;
    let live = true;
    loadClients({ workspaceId, trainerId: member.id })
      .catch((): ClientList => ({ status: 'unavailable' }))
      .then((result) => {
        if (live) setState({ key, result });
      });
    return () => {
      live = false;
    };
  }, [key, member.id, workspaceId, loadClients]);
  // A response for another member is never shown.
  const result = state?.key === key ? state.result : null;
  const Chevron = locale === 'ar' ? ChevronLeft : ChevronRight;
  const query = new URLSearchParams({ workspace: workspaceId ?? '' });

  return (
    <section className={styles.section}>
      <h3>
        {m['s94.team.clientsSec']}
        {member.clients !== null ? (
          <span>{num(member.clients, locale)}</span>
        ) : null}
      </h3>
      {!result ? (
        <div role="status" className={styles.clientSkeleton}>
          <span className="sr-only">{m['s94.team.clientsLoading']}</span>
          {Array.from(
            { length: Math.max(1, Math.min(member.clients ?? 3, 6)) },
            (_, i) => (
              <i key={i} aria-hidden />
            ),
          )}
        </div>
      ) : result.status !== 'ok' ? (
        <div className={styles.note}>
          <p>{m['s94.team.clientsError']}</p>
          <button
            type="button"
            className={styles.button}
            onClick={() => setAttempt((n) => n + 1)}
          >
            {m['s94.team.retry']}
          </button>
        </div>
      ) : result.clients.length === 0 ? (
        <p className={styles.note}>{m['s94.team.noAssigned']}</p>
      ) : (
        <ul className={styles.clients}>
          {result.clients.map((client) => (
            <li key={client.id}>
              <Link href={`/clients/${client.id}?${query}`}>
                <span
                  className={cn(styles.avatar, styles.avatarSm)}
                  aria-hidden
                >
                  {initials(client.name)}
                </span>
                <bdi>{client.name}</bdi>
                <Chevron aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Metric({
  title,
  kind,
  member,
  context,
}: {
  title: string;
  kind: 'plans' | 'ci';
  member: OverviewMember;
  context: PanelContext;
}) {
  const { m, locale, tip, summary } = context;
  const done = kind === 'plans' ? 'plansDone' : 'ciDone';
  const late = kind === 'plans' ? 'plansLate' : 'ciLate';
  const rows: { series: Series; label: string; value: number | null }[] = [
    {
      series: kind === 'plans' ? 'plan' : 'ci',
      label: m['s94.team.completed'],
      value: member[done],
    },
    {
      series: kind === 'plans' ? 'planLate' : 'ciLate',
      label: m['s94.team.late'],
      value: member[late],
    },
  ];
  const max = Math.max(1, ...rows.map((row) => row.value ?? 0));
  const teamMax = Math.max(
    1,
    ...summary.trainers.map((trainer) => trainer[done] ?? 0),
  );
  const stacks = new Map<number, number>();
  return (
    <section className={styles.section}>
      <h3>{title}</h3>
      <dl className={styles.pair}>
        {rows.map((row) => (
          <div key={row.series}>
            <dt>
              <Key series={row.series} />
              {row.label}
            </dt>
            <dd className={styles.bar} aria-hidden>
              <i
                className={SERIES_CLASS[row.series]}
                style={{ width: `${((row.value ?? 0) / max) * 100}%` }}
              />
            </dd>
            <dd>
              {row.value === null
                ? m['s94.team.unavailable']
                : num(row.value, locale)}
            </dd>
          </div>
        ))}
      </dl>
      {member[done] !== null ? (
        <>
          <div
            className={styles.strip}
            role="group"
            aria-label={`${title}: ${m['s94.team.vsTeam']}`}
          >
            {summary.trainers.map((trainer) => {
              const value = trainer[done] ?? 0;
              const stack = stacks.get(value) ?? 0;
              stacks.set(value, stack + 1);
              const me = trainer.id === member.id;
              const content = {
                title: trainer.name ?? m['s94.team.trainer'],
                rows: [
                  {
                    series: rows[0]!.series,
                    value: num(value, locale),
                    label: m['s94.team.completed'],
                  },
                ],
              };
              const offset = me
                ? 0
                : (stack % 2 ? 1 : -1) * Math.ceil(stack / 2) * 5;
              return (
                <button
                  key={trainer.id}
                  type="button"
                  tabIndex={me ? 0 : -1}
                  aria-label={`${content.title}: ${num(value, locale)}`}
                  className={cn(
                    styles.dot,
                    me && cn(styles.dotMe, SERIES_CLASS[rows[0]!.series]),
                  )}
                  style={{
                    insetInlineStart: `${(value / teamMax) * 100}%`,
                    marginBlockStart: offset,
                  }}
                  {...tip.bind(content)}
                />
              );
            })}
          </div>
          <p className={styles.stripCaption}>
            <span>{num(0, locale)}</span>
            <span>{num(teamMax, locale)}</span>
          </p>
        </>
      ) : null}
    </section>
  );
}

export function TeamPanel({
  member,
  context,
}: {
  member: OverviewMember | null;
  context: PanelContext;
}) {
  const { m, locale, summary, tip, workspaceId, period, monthLabel } = context;
  if (!member)
    return (
      <div className={styles.panelEmpty}>
        <span aria-hidden>
          <Users />
        </span>
        <h2>{m['s94.team.dPick']}</h2>
        <p>{m['s94.team.dPickP']}</p>
      </div>
    );
  const name = member.name ?? roleLabel(member, m);
  const trainer = member.role === 'trainer';
  const maxClients = Math.max(
    1,
    ...summary.trainers.map((t) => t.clients ?? 0),
  );
  const share =
    member.clients !== null && summary.clients
      ? member.clients / summary.clients
      : null;
  const clientsHref = `/clients?${new URLSearchParams({
    workspace: workspaceId ?? '',
    trainer: member.id,
  })}`;
  const checkinsHref = `/workforce/check-ins?${new URLSearchParams({
    workspace: workspaceId ?? '',
    ...(period ? { from: period.start, to: period.end } : {}),
    trainer: member.id,
  })}`;

  return (
    // Keyed so switching members restarts the entrance and bar growth.
    <div key={member.id} className={styles.detail} data-detail-for={member.id}>
      <header className={styles.detailHead}>
        <span className={cn(styles.avatar, styles.avatarLg)} aria-hidden>
          {initials(name)}
        </span>
        <div>
          <h2>
            <bdi>{name}</bdi>
          </h2>
          <p>
            {roleLabel(member, m)}
            {member.isYou ? (
              <span className={styles.you}>{m['s94.team.you']}</span>
            ) : null}
          </p>
        </div>
      </header>
      {!trainer ? (
        <p className={styles.nonTrainer}>
          {fill(m['s94.team.nonTrainer'], { role: roleLabel(member, m) })}
        </p>
      ) : (
        <>
          <div className={styles.actions}>
            <Link className={styles.button} href={clientsHref}>
              {m['s94.team.viewClients']}
            </Link>
            <Link className={styles.button} href={checkinsHref}>
              {m['s94.team.viewCis']}
            </Link>
          </div>
          <section className={styles.section}>
            <h3>{m['s94.team.workload']}</h3>
            {member.clients === null ? (
              <p className={styles.note}>{m['s94.team.unavailable']}</p>
            ) : (
              <>
                <div className={styles.load}>
                  <p>
                    <strong>
                      <Count value={member.clients} locale={locale} />
                    </strong>
                    <span>
                      {member.clients === 1
                        ? m['s94.team.activeClient1']
                        : m['s94.team.activeClientN']}
                    </span>
                  </p>
                  {share !== null ? (
                    <button
                      type="button"
                      className={styles.share}
                      {...tip.bind({
                        title: name,
                        note: fill(m['s94.team.shareFormula'], {
                          a: num(member.clients, locale),
                          b: num(summary.clients!, locale),
                        }),
                      })}
                    >
                      <Ring fraction={share} className={styles.ringSm} />
                      <span>
                        <b>{num(Math.round(share * 100), locale)}%</b>
                        {m['s94.team.ofTeam']}
                      </span>
                    </button>
                  ) : null}
                </div>
                <div className={styles.compare} aria-hidden>
                  <i
                    style={{ width: `${(member.clients / maxClients) * 100}%` }}
                  />
                  {summary.average !== null ? (
                    <b
                      style={{
                        insetInlineStart: `${(summary.average / maxClients) * 100}%`,
                      }}
                    />
                  ) : null}
                </div>
                <p className={styles.stripCaption}>
                  <span>{num(0, locale)}</span>
                  <span>{num(maxClients, locale)}</span>
                </p>
              </>
            )}
          </section>
          <Metric
            title={
              monthLabel
                ? fill(m['s94.team.plansSecP'], { m: monthLabel })
                : m['s94.team.plansSec']
            }
            kind="plans"
            member={member}
            context={context}
          />
          <Metric
            title={
              monthLabel
                ? fill(m['s94.team.ciSecP'], { m: monthLabel })
                : m['s94.team.ciSec']
            }
            kind="ci"
            member={member}
            context={context}
          />
          {member.openFollowUps ? (
            <p className={styles.openNow}>
              <Key series="ciLate" round />
              {fill(m['s94.team.openNow'], {
                n: num(member.openFollowUps, locale),
              })}
            </p>
          ) : null}
          <AssignedClients member={member} context={context} />
        </>
      )}
    </div>
  );
}
