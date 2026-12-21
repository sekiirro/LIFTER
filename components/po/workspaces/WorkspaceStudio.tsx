'use client';

/*
 * Workspace studio (P5-2). One place to understand and shape a workspace: Overview (money this
 * month, trend, team, shortcuts into scoped pages), Capacity, Features, Appearance, People.
 * Sections are URL state (?section=) so they deep-link and survive reloads.
 */
import {
  ChevronLeft,
  ChevronRight,
  Building2,
  ClipboardCheck,
  Landmark,
  Link2,
  LogIn,
  Palette,
  Package,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { InfoTooltip } from '../../ds/InfoTooltip';
import { StudioSectionHeader } from './StudioSectionHeader';
import { PageHeader } from '../../ds/PageHeader';
import { ThemeStyle } from '../../priorities/shared';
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
import './workspace-studio.css';
import {
  useCallback,
  useEffect,
  useState,
  useTransition,
  type MouseEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../../ds/Button';
import { DEFAULT_BRAND } from '../../../lib/design/color';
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
  const [dirtySection, setDirtySection] = useState<StudioSection | null>(null);
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const dirty = dirtySection === section;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const trackDraft = useCallback(
    (changed: boolean) => setDirtySection(changed ? section : null),
    [section],
  );
  const guard = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (
      !dirty ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    setLeaveHref(href);
  };
  const { workspace } = studio;
  const brandColor = studio.brandColor ?? DEFAULT_BRAND;
  const back = preview ? '/showcase/platform/workspaces' : '/workspaces';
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
    <main className="po-studio" dir={dir}>
      <ThemeStyle />
      <Link
        href={back}
        onClick={(event) => guard(event, back)}
        className="po-link-btn justify-self-start"
      >
        <ChevronLeft size={16} aria-hidden className="po-flip" />
        {t.stBack}
      </Link>
      <header className="po-studio-header">
        <PageHeader
          icon={<Building2 />}
          title={<bdi>{workspace.name}</bdi>}
          subtitle={
            <span className="po-studio-identity">
              <span
                className="po-studio-status"
                data-status={
                  workspace.archived
                    ? 'archived'
                    : workspace.suspended
                      ? 'suspended'
                      : 'active'
                }
              >
                {workspace.archived
                  ? t.wdStatusArchived
                  : workspace.suspended
                    ? t.wdStatusSuspended
                    : t.wdStatusActive}
              </span>
              <bdi dir="ltr">{workspace.slug}</bdi>
              <span>
                {fill(t.stCreated, {
                  date: date.format(new Date(workspace.createdAt)),
                })}
              </span>
            </span>
          }
        />
        {!preview ? (
          <div className="po-studio-lifecycle">
            <Button
              variant="gray"
              size="xl"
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
              size="xl"
              onClick={() =>
                setLifecycleAction(workspace.archived ? 'unarchive' : 'archive')
              }
            >
              {workspace.archived ? t.wsUnarchive : t.wsArchive}
            </Button>
          </div>
        ) : null}
      </header>

      <ConfirmDialog
        open={leaveHref !== null}
        title={t.stUnsaved}
        description={t.stDiscardQuestion}
        confirmLabel={t.stDiscard}
        cancelLabel={t.csCancel}
        onCancel={() => setLeaveHref(null)}
        onConfirm={() => {
          if (!leaveHref) return;
          setDirtySection(null);
          setLeaveHref(null);
          const destination = new URL(leaveHref, window.location.href);
          router.push(destination.pathname + destination.search, {
            scroll: false,
          });
        }}
      />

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
        onCancel={() => {
          if (!pending) {
            setLifecycleAction(null);
            setLifecycleError(false);
          }
        }}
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
      >
        {lifecycleError ? <p role="alert">{t.wsLifecycleError}</p> : null}
      </ConfirmDialog>

      <nav className="po-st-tabs" aria-label={t.stSections}>
        {STUDIO_SECTIONS.map((key) => (
          <Link
            key={key}
            href={key === 'overview' ? base : `${base}?section=${key}`}
            onClick={(event) => {
              if (key !== section) guard(event, event.currentTarget.href);
            }}
            aria-current={key === section ? 'page' : undefined}
            className="po-st-tab"
            scroll={false}
          >
            {t[SECTION_LABEL[key]]}
          </Link>
        ))}
      </nav>

      {section === 'overview' ? (
        <div className="po-cc po-studio-overview">
          <div className="po-studio-stack">
            <section
              className="po-cc-card po-cc-money"
              aria-labelledby="po-st-money"
            >
              <div className="po-studio-info-title">
                <h2 id="po-st-money" className="po-cc-title">
                  {t.stThisMonth}
                </h2>
                <InfoTooltip label={t.stThisMonth} text={t.ccConvertedHint} />
              </div>
              <p className="po-cc-hero-value tabular-nums">
                <bdi>
                  {money(studio.money.converted.egpMinor, 'EGP', locale)}
                </bdi>
              </p>
              <p className="m-0 text-footnote text-label-secondary">
                {fill(t.stAllTime, {
                  amount: money(studio.allTimeEgp, 'EGP', locale),
                })}
              </p>
              {studio.money.converted.pendingFx > 0 ? (
                <p className="po-cc-warn">
                  {fill(t.ccConvertedExcludes, {
                    n: integer(studio.money.converted.pendingFx, locale),
                  })}
                </p>
              ) : null}
              {studio.allTimePendingFx > 0 ? (
                <p className="m-0 text-xs text-label-secondary">
                  {t.wdAllTime}{' '}
                  {fill(t.ccPendingShort, {
                    n: integer(studio.allTimePendingFx, locale),
                  })}
                </p>
              ) : null}
              <PartitionTable
                rows={studio.money.currencies}
                locale={locale}
                t={t}
                reportsHref={scoped('/reports')}
              />
            </section>
            <div className="po-cc-card po-cc-trend">
              <TrendChart
                points={studio.money.trend}
                selected={studio.money.month}
                locale={locale}
                t={t}
              />
            </div>
          </div>
          <div className="po-studio-stack">
            <section
              className="po-cc-card po-cc-attention"
              aria-labelledby="po-st-go"
            >
              <h2 id="po-st-go" className="po-cc-title">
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
                      <ChevronRight
                        size={16}
                        className="po-flip text-label-secondary"
                        aria-hidden
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section
              className="po-cc-card po-cc-counts"
              aria-labelledby="po-st-team"
            >
              <h2 id="po-st-team" className="po-cc-title">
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
                <div>
                  <dt>{t.wsSales}</dt>
                  <dd className="tabular-nums">
                    {integer(studio.used.sales, locale)}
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
        </div>
      ) : null}

      {section === 'capacity' ? (
        <CapacityPanel
          capacity={studio.capacity}
          used={studio.used}
          onDirtyChange={trackDraft}
          preview={preview}
        />
      ) : null}

      {section === 'features' ? (
        <FeaturesPanel
          features={studio.features}
          preview={preview}
          onDirtyChange={trackDraft}
        />
      ) : null}

      {section === 'appearance' ? (
        <section className="po-st-panel" aria-labelledby="po-st-look">
          <StudioSectionHeader
            id="po-st-look"
            title={t.stAppearance}
            info={t.stAppearanceLead}
          />
          <div className="po-studio-appearance">
            <div className="po-studio-brand">
              <span
                className="po-studio-swatch"
                style={{ backgroundColor: brandColor }}
                aria-hidden
              />
              <div>
                <div className="po-studio-info-title">
                  <h3 className="m-0 text-sm font-medium">{t.stBrandColor}</h3>
                  {!studio.brandColor ? (
                    <InfoTooltip label={t.stBrandColor} text={t.stNoBrand} />
                  ) : null}
                </div>
                <bdi
                  dir="ltr"
                  className="font-mono text-xs text-label-secondary"
                >
                  {brandColor}
                </bdi>
              </div>
            </div>
            <ul className="po-studio-appearance-links">
              {[
                {
                  href: scoped('/studio/themes'),
                  label: t.stOpenThemes,
                  icon: Palette,
                },
                {
                  href: `${scoped('/studio/themes')}&tab=login`,
                  label: t.stOpenLogin,
                  icon: LogIn,
                },
              ].map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link
                    className="po-studio-appearance-link transition-colors motion-reduce:transition-none"
                    href={href}
                  >
                    <Icon
                      size={18}
                      aria-hidden
                      className="text-label-secondary"
                    />
                    <span>{label}</span>
                    <ChevronRight
                      size={16}
                      aria-hidden
                      className="po-flip text-label-secondary"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {section === 'people' ? (
        <section className="po-st-panel" aria-labelledby="po-st-people">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <StudioSectionHeader
              id="po-st-people"
              title={t.stPeople}
              info={t.stPeopleLead}
            />
            <Link href={scoped('/team')} className="po-link-btn">
              {t.stOpenPeople}
            </Link>
          </div>
          {studio.members.length ? (
            <ul className="po-studio-members">
              {studio.members.map((member) => (
                <li key={member.userId}>
                  <Link
                    href={`${preview ? '/showcase/platform' : ''}/team/${encodeURIComponent(member.userId)}`}
                    className="po-studio-person"
                  >
                    <span className="po-wd-tile" aria-hidden>
                      {Array.from(member.name.trim())
                        .slice(0, 1)
                        .join('')
                        .toLocaleUpperCase()}
                    </span>
                    <span className="po-studio-person-copy">
                      <bdi>{member.name}</bdi>
                      <span>{roleLabel(member.role)}</span>
                    </span>
                    <span className="po-studio-since">
                      {t.stSince}{' '}
                      <time dateTime={member.since}>
                        {date.format(new Date(member.since))}
                      </time>
                    </span>
                    <ChevronRight size={16} className="po-flip" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="po-studio-empty">
              <Users size={24} aria-hidden />
              <p>{t.stNoPeople}</p>
            </div>
          )}
        </section>
      ) : null}
    </main>
  );
}
