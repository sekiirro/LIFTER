'use client';

/*
 * Workspace studio (P5-2). One place to understand and shape a workspace: Overview (money this
 * month, trend, team, shortcuts into scoped pages), Capacity, Features, Appearance, People.
 * Sections are URL state (?section=) so they deep-link and survive reloads.
 */
import {
  ChevronLeft,
  ClipboardCheck,
  Landmark,
  Link2,
  Package,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy, type PoCopy } from '../../../lib/platform-owner/copy';
import type {
  StudioMember,
  StudioSection,
  WorkspaceStudio as Studio,
} from '../../../lib/platform-owner/studio';
import { STUDIO_SECTIONS } from '../../../lib/platform-owner/studio';
import { integer, money } from '../overview/format';
import { PartitionTable } from '../overview/PartitionTable';
import { TrendChart } from '../overview/TrendChart';
import { CapacityPanel } from './CapacityPanel';
import { FeaturesPanel } from './FeaturesPanel';
import '../overview/command-center.css';
import './workspaces.css';
import '../team/team.css';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../../ds/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { setWorkspaceLifecycleAction } from '../../../app/actions/platform-owner-workspace';

const SECTION_LABEL: Record<StudioSection, keyof PoCopy> = {
  overview: 'stOverview',
  capacity: 'stCapacity',
  features: 'stFeatures',
  appearance: 'stAppearance',
  people: 'stPeople',
};

export function WorkspaceStudio({
  studio,
  section,
  preview = false,
}: {
  studio: Studio;
  section: StudioSection;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const router = useRouter();
  const t = poCopy(locale);
  const [lifecycleAction, setLifecycleAction] = useState<
    'suspend' | 'reactivate' | 'archive' | 'unarchive' | null
  >(null);
  const [lifecycleError, setLifecycleError] = useState(false);
  const [pending, startTransition] = useTransition();
  const { workspace } = studio;
  const base = preview
    ? `/showcase/platform/workspaces/${encodeURIComponent(workspace.id)}`
    : `/workspaces/${encodeURIComponent(workspace.id)}`;
  const scoped = (path: string) =>
    `${preview ? '/showcase/platform' : ''}${path}?workspace=${encodeURIComponent(workspace.id)}`;
  const date = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { dateStyle: 'medium' },
  );
  const roleLabel = (role: StudioMember['role']) =>
    role === 'workspace_owner'
      ? t.stRoleWo
      : role === 'trainer'
        ? t.stRoleTrainer
        : t.stRoleSales;
  const initials =
    workspace.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => Array.from(part)[0] ?? '')
      .join('')
      .toLocaleUpperCase() || '—';

  const shortcuts = [
    { href: scoped('/clients'), icon: Users, label: t.clients },
    { href: scoped('/packages'), icon: Package, label: t.packages },
    { href: scoped('/revenue'), icon: Landmark, label: t.finance },
    { href: scoped('/payments'), icon: Wallet, label: t.payments },
    {
      href: scoped('/registration-approvals'),
      icon: ClipboardCheck,
      label: t.approvals,
    },
    {
      href: scoped('/registration-links'),
      icon: Link2,
      label: t.registrationLinks,
    },
  ];

  return (
    <main className="po-wd" dir={dir}>
      <Link
        href={preview ? '/showcase/platform/workspaces' : '/workspaces'}
        className="po-link-btn justify-self-start"
      >
        <ChevronLeft size={16} aria-hidden className="po-flip" />
        {t.stBack}
      </Link>
      <header className="po-st-head">
        <span
          className="po-st-tile"
          aria-hidden
          style={
            studio.brandColor
              ? { background: studio.brandColor, color: '#fff' }
              : undefined
          }
        >
          {initials}
        </span>
        <div className="min-w-0">
          <h1 className="m-0 text-large-title text-label">
            <bdi>{workspace.name}</bdi>
            {workspace.suspended || workspace.archived ? (
              <span
                className="po-wd-status"
                data-status={workspace.suspended ? 'suspended' : 'archived'}
              >
                {workspace.suspended ? t.wdStatusSuspended : t.wdStatusArchived}
              </span>
            ) : null}
          </h1>
          <p className="m-0 text-footnote text-label-secondary">
            <span dir="ltr">{workspace.slug}</span>
            {' · '}
            {fill(t.stCreated, {
              date: date.format(new Date(workspace.createdAt)),
            })}
          </p>
          {!preview ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="gray"
                onClick={() =>
                  setLifecycleAction(
                    workspace.suspended ? 'reactivate' : 'suspend',
                  )
                }
              >
                {workspace.suspended ? t.wsReactivate : t.wsSuspend}
              </Button>
              <Button
                variant="gray"
                onClick={() =>
                  setLifecycleAction(
                    workspace.archived ? 'unarchive' : 'archive',
                  )
                }
              >
                {workspace.archived ? t.wsUnarchive : t.wsArchive}
              </Button>
            </div>
          ) : null}
          {lifecycleError ? (
            <p className="m-0 text-footnote text-destructive" role="alert">
              {t.wsLifecycleError}
            </p>
          ) : null}
        </div>
      </header>

      <ConfirmDialog
        open={lifecycleAction !== null}
        tone={
          lifecycleAction === 'suspend' || lifecycleAction === 'archive'
            ? 'destructive'
            : 'default'
        }
        title={lifecycleAction ? t[`wsLifecycleTitle_${lifecycleAction}`] : ''}
        description={
          lifecycleAction ? t[`wsLifecycleBody_${lifecycleAction}`] : undefined
        }
        confirmLabel={
          lifecycleAction ? t[`wsLifecycleConfirm_${lifecycleAction}`] : ''
        }
        cancelLabel={t.csCancel}
        loading={pending}
        onCancel={() => setLifecycleAction(null)}
        onConfirm={() => {
          if (!lifecycleAction) return;
          startTransition(async () => {
            const result = await setWorkspaceLifecycleAction({
              workspaceId: workspace.id,
              action: lifecycleAction,
            });
            if (!result.ok) setLifecycleError(true);
            else {
              setLifecycleError(false);
              setLifecycleAction(null);
              router.refresh();
            }
          });
        }}
      />

      <nav className="po-st-tabs" aria-label={t.stSections}>
        {STUDIO_SECTIONS.map((key) => (
          <Link
            key={key}
            href={key === 'overview' ? base : `${base}?section=${key}`}
            aria-current={key === section ? 'page' : undefined}
            className="po-st-tab"
            scroll={false}
          >
            {t[SECTION_LABEL[key]]}
          </Link>
        ))}
      </nav>

      {section === 'overview' ? (
        <div className="po-cc-grid">
          <section
            className="po-cc-card po-cc-money"
            aria-labelledby="po-st-money"
          >
            <h2 id="po-st-money" className="po-cc-eyebrow">
              {t.stThisMonth}
            </h2>
            <p className="po-cc-hero-value tabular-nums">
              {money(studio.money.converted.egpMinor, 'EGP', locale)}
            </p>
            <p className="m-0 text-footnote text-label-secondary">
              {t.ccConvertedHint}{' '}
              {fill(t.stAllTime, {
                amount: money(studio.allTimeEgp, 'EGP', locale),
              })}
            </p>
            <PartitionTable
              rows={studio.money.currencies}
              locale={locale}
              t={t}
            />
          </section>
          <section
            className="po-cc-card po-cc-attention"
            aria-labelledby="po-st-go"
          >
            <h2 id="po-st-go" className="po-cc-eyebrow">
              {t.stShortcuts}
            </h2>
            <ul className="po-cc-list">
              {shortcuts.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="po-cc-row">
                    <span className="po-cc-row-icon">
                      <item.icon size={16} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 text-body text-label">
                      {item.label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <div className="po-cc-card po-cc-trend">
            <TrendChart
              points={studio.money.trend}
              selected={studio.money.month}
              locale={locale}
              t={t}
            />
          </div>
          <section
            className="po-cc-card po-cc-counts"
            aria-labelledby="po-st-team"
          >
            <h2 id="po-st-team" className="po-cc-eyebrow">
              {t.stPeople}
            </h2>
            <dl className="po-cc-stats">
              <div>
                <dt>{t.clients}</dt>
                <dd className="tabular-nums">
                  {integer(studio.used.clients, locale)}
                </dd>
              </div>
              <div>
                <dt>{t.wsTrainers}</dt>
                <dd className="tabular-nums">
                  {integer(studio.used.trainers, locale)}
                </dd>
              </div>
            </dl>
            <Link
              href={`${base}?section=people`}
              className="po-link-btn self-start"
            >
              {t.stOpenPeople}
            </Link>
          </section>
        </div>
      ) : null}

      {section === 'capacity' ? (
        <CapacityPanel
          capacity={studio.capacity}
          used={studio.used}
          preview={preview}
        />
      ) : null}

      {section === 'features' ? (
        <FeaturesPanel features={studio.features} preview={preview} />
      ) : null}

      {section === 'appearance' ? (
        <section className="po-st-panel" aria-labelledby="po-st-look">
          <h2 id="po-st-look" className="m-0 text-title-3 text-label">
            {t.stAppearance}
          </h2>
          <p className="m-0 max-w-[68ch] text-subheadline text-label-secondary">
            {t.stAppearanceLead}
          </p>
          <div className="po-st-brand">
            <span
              className="po-st-swatch"
              style={{ background: studio.brandColor ?? 'var(--tint)' }}
              aria-hidden
            />
            <div className="min-w-0">
              <p className="m-0 text-headline text-label">{t.stBrandColor}</p>
              <p className="m-0 text-footnote text-label-secondary" dir="ltr">
                {studio.brandColor ?? t.stNoBrand}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="po-st-cta" href={scoped('/studio/themes')}>
              {t.stOpenThemes}
            </Link>
            <Link
              className="po-st-cta"
              data-variant="gray"
              href={`${scoped('/studio/themes')}&tab=login`}
            >
              {t.stOpenLogin}
            </Link>
          </div>
        </section>
      ) : null}

      {section === 'people' ? (
        <section className="po-st-panel" aria-labelledby="po-st-people">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="po-st-people" className="m-0 text-title-3 text-label">
              {t.stPeople}
            </h2>
            <Link href={scoped('/team')} className="po-link-btn">
              {t.stOpenPeople}
            </Link>
          </div>
          <p className="m-0 text-subheadline text-label-secondary">
            {t.stPeopleLead}
          </p>
          {studio.members.length ? (
            <div className="po-wd-surface">
              <table className="po-table">
                <thead>
                  <tr>
                    <th scope="col">{t.people}</th>
                    <th scope="col">{t.stRole}</th>
                    <th scope="col">{t.stSince}</th>
                  </tr>
                </thead>
                <tbody>
                  {studio.members.map((member) => (
                    <tr key={member.userId}>
                      <th scope="row">
                        <Link
                          href={`${preview ? '/showcase/platform' : ''}/team/${encodeURIComponent(member.userId)}`}
                          className="po-pd-ws"
                        >
                          <bdi>{member.name}</bdi>
                        </Link>
                      </th>
                      <td>{roleLabel(member.role)}</td>
                      <td>{date.format(new Date(member.since))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="m-0 text-body text-label-secondary">{t.stNoPeople}</p>
          )}
        </section>
      ) : null}
    </main>
  );
}
