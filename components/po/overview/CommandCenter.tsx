'use client';

/*
 * Platform Owner Command center (P4-1, prompt3 §10). Original layout (D-PO-CC):
 *  1. headline sentence — how many things need a decision, else calm;
 *  2. money: EGP-converted net (labelled "not profit") + per-currency partitions, never summed;
 *  3. 12-month trend; 4. needs-your-decision list (real FX count; other items wait for backend);
 *  5. workspace ranking with inline bars; 6. package share; 7. new clients / subscriptions.
 * Every block drills down to its owning page. Synthetic data only exists in the showcase.
 */
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Gauge,
  type LucideIcon,
  Banknote,
  Building2,
  ClipboardCheck,
  Wallet,
  CalendarClock,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AdaptiveSegments } from '../shell/AdaptiveSegments';
import { useShellCopy } from '../../shell/wo/hooks';
import {
  decisionCount,
  type AttentionItem,
  type CommandCenterModel,
  type CommandCenterPeriod,
} from '../../../lib/platform-owner/command-center';
import { fill, poCopy, type PoCopy } from '../../../lib/platform-owner/copy';
import type { Locale } from '../../../lib/design/preferences';
import { integer, money, monthLabel, percent } from './format';
import { TrendChart } from './TrendChart';
import { PartitionTable } from './PartitionTable';
import './command-center.css';

const ATTENTION_ICON: Record<AttentionItem['kind'], LucideIcon> = {
  fx: Banknote,
  approvals: ClipboardCheck,
  capacity: Building2,
  payroll: Wallet,
  overdue: CalendarClock,
};

export function CommandCenter({
  model,
  period,
  preview = false,
}: {
  model: CommandCenterModel;
  period: CommandCenterPeriod;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const params = useSearchParams();

  const link = (href: string) =>
    preview ? `/showcase/platform${href === '/' ? '' : href}` : href;

  const onPeriod = (next: CommandCenterPeriod) => {
    const query = new URLSearchParams(params.toString());
    if (next === 'this') query.delete('period');
    else query.set('period', next);
    const qs = query.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  const decisions = decisionCount(model.attention);
  const headline =
    decisions === 0
      ? t.ccHeadlineCalm
      : decisions === 1
        ? t.ccHeadlineDecision
        : fill(t.ccHeadlineDecisions, { n: integer(decisions, locale) });

  const egp = BigInt(model.converted.egpMinor);
  const prev = model.previous ? BigInt(model.previous.egpMinor) : null;
  const delta = prev === null ? null : egp - prev;
  const deltaPct =
    prev !== null && prev > 0n && delta !== null
      ? Number((delta * 10000n) / prev) / 10000
      : null;

  const topWorkspace = model.workspaces[0]
    ? BigInt(model.workspaces[0].convertedEgp)
    : 0n;

  return (
    <div className="po-cc" dir={dir}>
      <header className="po-cc-head">
        <div className="min-w-0">
          <h1 className="m-0 flex items-center gap-2 text-large-title text-label">
            <Gauge className="po-cc-head-icon" aria-hidden size={26} />
            {t.ccTitle}
          </h1>
          <p className="m-0 mt-1 text-title-3 font-normal text-label-secondary">
            {headline}
          </p>
        </div>
        <AdaptiveSegments<CommandCenterPeriod>
          aria-label={t.ccPeriod}
          size="sm"
          value={period}
          onValueChange={onPeriod}
          segments={[
            { value: 'this', label: t.ccThisMonth },
            { value: 'last', label: t.ccLastMonth },
            { value: 'all', label: t.ccAllTime },
          ]}
        />
      </header>

      <div className="po-cc-grid">
        {/* Money */}
        <section
          className="po-cc-card po-cc-money"
          aria-labelledby="po-cc-money"
        >
          <h2 id="po-cc-money" className="po-cc-eyebrow">
            {t.ccMoney}
            {model.month ? ` · ${monthLabel(model.month, locale, 'long')}` : ''}
          </h2>
          <div className="po-cc-hero">
            <div className="min-w-0">
              <p className="m-0 text-subheadline text-label-secondary">
                {t.ccConverted}
              </p>
              <p className="po-cc-hero-value tabular-nums">
                {money(model.converted.egpMinor, 'EGP', locale)}
              </p>
              <p className="m-0 text-footnote text-label-secondary">
                {t.ccConvertedHint}
              </p>
              {model.converted.pendingFx > 0 ? (
                <p className="po-cc-warn">
                  <Clock size={14} aria-hidden />
                  {fill(t.ccConvertedExcludes, {
                    n: integer(model.converted.pendingFx, locale),
                  })}
                </p>
              ) : null}
            </div>
            {model.previousMonth ? (
              <p className="po-cc-delta tabular-nums">
                {delta === null ? (
                  <span className="text-label-secondary">{t.ccNoPrev}</span>
                ) : delta === 0n ? (
                  <span className="text-label-secondary">
                    {fill(t.ccNoChange, {
                      month: monthLabel(model.previousMonth, locale, 'long'),
                    })}
                  </span>
                ) : (
                  <>
                    {delta > 0n ? (
                      <ArrowUpRight size={16} aria-hidden />
                    ) : (
                      <ArrowDownRight size={16} aria-hidden />
                    )}
                    <span className="font-semibold text-label">
                      {deltaPct !== null
                        ? percent(Math.abs(deltaPct), locale, 1)
                        : money(delta.toString(), 'EGP', locale)}
                    </span>
                    <span className="text-label-secondary">
                      {fill(t.ccVsPrev, {
                        month: monthLabel(model.previousMonth, locale, 'long'),
                      })}
                    </span>
                  </>
                )}
              </p>
            ) : null}
          </div>

          <PartitionTable rows={model.currencies} locale={locale} t={t} />
          <p className="m-0 text-caption-1 text-label-secondary">
            {t.ccNetCollectionsHint} {t.ccSourceNote}
          </p>
        </section>

        {/* Needs your decision */}
        <section
          className="po-cc-card po-cc-attention"
          aria-labelledby="po-cc-attn"
        >
          <h2 id="po-cc-attn" className="po-cc-eyebrow">
            {t.ccAttention}
          </h2>
          <ul className="po-cc-list">
            {model.attention.map((item) => {
              const Icon = ATTENTION_ICON[item.kind];
              const title =
                item.kind === 'fx'
                  ? t.ccAttentionFx
                  : item.kind === 'approvals'
                    ? t.ccAttentionApprovals
                    : item.kind === 'capacity'
                      ? t.ccAttentionCapacity
                      : item.kind === 'payroll'
                        ? t.ccAttentionPayroll
                        : t.ccAttentionOverdue;
              const waiting = item.status === 'waiting_backend';
              return (
                <li key={item.kind}>
                  <Link
                    href={link(item.href)}
                    className="po-cc-row"
                    data-waiting={waiting || undefined}
                  >
                    <span className="po-cc-row-icon" data-kind={item.kind}>
                      <Icon size={16} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body text-label">
                        {title}
                      </span>
                      <span className="block text-footnote text-label-secondary">
                        {waiting
                          ? t.ccWaitingGap
                          : item.kind === 'fx'
                            ? item.count > 0
                              ? fill(t.ccAttentionFxBody, {
                                  n: integer(item.count, locale),
                                })
                              : t.ccAttentionEmpty
                            : null}
                      </span>
                    </span>
                    {waiting ? null : (
                      <span
                        className="po-cc-badge tabular-nums"
                        data-zero={item.count === 0 || undefined}
                      >
                        {integer(item.count, locale)}
                      </span>
                    )}
                    <ChevronRight
                      size={16}
                      aria-hidden
                      className="po-cc-chev"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Trend */}
        <div className="po-cc-card po-cc-trend">
          <TrendChart
            points={model.trend}
            selected={model.month}
            locale={locale}
            t={t}
          />
        </div>

        {/* Counts */}
        <section
          className="po-cc-card po-cc-counts"
          aria-labelledby="po-cc-counts"
        >
          <h2 id="po-cc-counts" className="po-cc-eyebrow">
            {t.ccClientsLead}
          </h2>
          <dl className="po-cc-stats">
            <div>
              <dt>{t.ccClients}</dt>
              <dd className="tabular-nums">
                {integer(model.counts.newClients, locale)}
              </dd>
            </div>
            <div>
              <dt>{t.ccSubscriptions}</dt>
              <dd className="tabular-nums">
                {integer(model.counts.newSubscriptions, locale)}
              </dd>
            </div>
          </dl>
          <p className="m-0 text-footnote text-label-secondary">
            {fill(t.ccAllTimeTotals, {
              clients: integer(model.allTimeCounts.clients, locale),
              subs: integer(model.allTimeCounts.subscriptions, locale),
            })}
          </p>
          {model.platformReads ? (
            <>
              <h3 className="po-cc-eyebrow po-cc-now">{t.ccNow}</h3>
              <ul className="po-cc-status">
                {(
                  [
                    ['active', t.ccActive],
                    ['expiring', t.ccExpiring],
                    ['frozen', t.ccFrozen],
                    ['expired', t.ccExpired],
                    ['awaiting_activation', t.ccAwaiting],
                  ] as const
                ).map(([key, label]) => (
                  <li key={key}>
                    <span>{label}</span>
                    <span className="tabular-nums">
                      {integer(
                        model.platformReads!.clients.totals[key],
                        locale,
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <Link href={link('/clients')} className="po-link-btn self-start">
            {t.clients}
            <ChevronRight size={14} aria-hidden className="po-cc-chev" />
          </Link>
        </section>

        {/* Workspaces */}
        <section className="po-cc-card po-cc-ws" aria-labelledby="po-cc-ws">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="po-cc-ws" className="m-0 text-headline text-label">
              {t.ccWorkspaces}
            </h2>
            <Link href={link('/workspaces')} className="po-link-btn">
              {t.ccWorkspacesAll}
            </Link>
          </div>
          <p className="m-0 text-footnote text-label-secondary">
            {model.workspaceTotal !== null
              ? fill(t.ccActiveWorkspaces, {
                  n: integer(model.activeWorkspaceCount, locale),
                  total: integer(model.workspaceTotal, locale),
                })
              : t.ccWorkspacesLead}
          </p>
          {model.workspaces.length ? (
            <ol className="po-cc-rank">
              {model.workspaces.map((ws) => {
                const value = BigInt(ws.convertedEgp);
                const width =
                  topWorkspace > 0n && value > 0n
                    ? Math.max(2, Number((value * 1000n) / topWorkspace) / 10)
                    : 0;
                return (
                  <li key={ws.id}>
                    <Link
                      href={link(
                        `/reports?workspace=${encodeURIComponent(ws.id)}`,
                      )}
                      className="po-cc-rank-row"
                    >
                      <span className="po-cc-rank-name">
                        <bdi>{ws.name}</bdi>
                      </span>
                      <span className="po-cc-rank-value tabular-nums">
                        {money(ws.convertedEgp, 'EGP', locale)}
                      </span>
                      <span className="po-cc-bar" aria-hidden>
                        <span style={{ inlineSize: `${width}%` }} />
                      </span>
                      <span className="po-cc-rank-meta tabular-nums">
                        {ws.net
                          .filter((entry) => entry.currency !== 'EGP')
                          .map((entry) =>
                            money(entry.amount, entry.currency, locale),
                          )
                          .join(' · ')}
                        {ws.pendingFx > 0
                          ? ` ${fill(t.ccPendingFx, { n: integer(ws.pendingFx, locale) })}`
                          : ''}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="m-0 py-6 text-subheadline text-label-secondary">
              {t.ccWorkspacesEmpty}
            </p>
          )}
        </section>

        {/* Packages */}
        <section className="po-cc-card po-cc-pkg" aria-labelledby="po-cc-pkg">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="po-cc-pkg" className="m-0 text-headline text-label">
              {t.ccPackages}
            </h2>
            <Link href={link('/packages')} className="po-link-btn">
              {t.packages}
            </Link>
          </div>
          <p className="m-0 text-footnote text-label-secondary">
            {t.ccPackagesLead}
          </p>
          {model.packages.length ? (
            <ol className="po-cc-rank">
              {model.packages.map((pkg) => (
                <li key={pkg.id} className="po-cc-rank-row" data-static>
                  <span className="po-cc-rank-name">
                    <bdi dir="ltr">{pkg.label}</bdi>
                  </span>
                  <span className="po-cc-rank-value tabular-nums">
                    {pkg.share !== null ? percent(pkg.share, locale) : '—'}
                  </span>
                  <span className="po-cc-bar" aria-hidden>
                    <span
                      style={{
                        inlineSize: `${pkg.share !== null ? Math.max(2, pkg.share * 100) : 0}%`,
                      }}
                    />
                  </span>
                  <span className="po-cc-rank-meta tabular-nums">
                    {money(pkg.convertedEgp, 'EGP', locale)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="m-0 py-6 text-subheadline text-label-secondary">
              {t.ccPackagesEmpty}
            </p>
          )}
        </section>

        {/* Team (PO-BG-10) */}
        {model.platformReads ? (
          <TeamCard
            workforce={model.platformReads.workforce}
            href={link('/team')}
            locale={locale}
            t={t}
          />
        ) : null}
      </div>
    </div>
  );
}

type Workforce = NonNullable<CommandCenterModel['platformReads']>['workforce'];

function loadLabel(
  band: Workforce['distribution'][number],
  locale: Locale,
  t: PoCopy,
): string {
  if (band.max === 0) return t.ccLoadNone;
  if (band.max === null)
    return fill(t.ccLoadMore, { min: integer(band.min, locale) });
  return fill(t.ccLoadRange, {
    min: integer(band.min, locale),
    max: integer(band.max, locale),
  });
}

/** Platform-wide coaching load (PO-BG-10): headcounts plus trainers per client-load band. */
function TeamCard({
  workforce,
  href,
  locale,
  t,
}: {
  workforce: Workforce;
  href: string;
  locale: Locale;
  t: PoCopy;
}) {
  const top = Math.max(0, ...workforce.distribution.map((b) => b.trainers));
  return (
    <section className="po-cc-card po-cc-team" aria-labelledby="po-cc-team">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="po-cc-team" className="m-0 text-headline text-label">
          {t.ccTeam}
        </h2>
        <Link href={href} className="po-link-btn">
          {t.people}
        </Link>
      </div>
      <p className="m-0 text-footnote text-label-secondary">{t.ccTeamLead}</p>
      <div className="po-cc-team-body">
        <dl className="po-cc-stats">
          <div>
            <dt>{t.ccTrainers}</dt>
            <dd className="tabular-nums">
              {integer(workforce.trainers, locale)}
            </dd>
          </div>
          <div>
            <dt>{t.ccSales}</dt>
            <dd className="tabular-nums">{integer(workforce.sales, locale)}</dd>
          </div>
          <div>
            <dt>{t.ccUnassigned}</dt>
            <dd className="tabular-nums">
              {integer(workforce.unassignedClients, locale)}
            </dd>
          </div>
        </dl>
        <div className="grid gap-2 min-w-0">
          {workforce.avgClientsPerTrainer !== null ? (
            <p className="m-0 text-footnote text-label-secondary">
              {fill(t.ccPerTrainer, {
                avg: workforce.avgClientsPerTrainer.toLocaleString(
                  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
                  { maximumFractionDigits: 1 },
                ),
                max: integer(workforce.maxClientsPerTrainer ?? 0, locale),
              })}
            </p>
          ) : null}
          <ol className="po-cc-rank">
            {workforce.distribution.map((band) => (
              <li key={band.label} className="po-cc-rank-row" data-static>
                <span className="po-cc-rank-name">
                  {loadLabel(band, locale, t)}
                </span>
                <span className="po-cc-rank-value tabular-nums">
                  {fill(t.ccLoadTrainers, {
                    n: integer(band.trainers, locale),
                  })}
                </span>
                <span className="po-cc-bar" aria-hidden>
                  <span
                    style={{
                      inlineSize: `${top > 0 && band.trainers > 0 ? Math.max(2, (band.trainers / top) * 100) : 0}%`,
                    }}
                  />
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
