'use client';

/*
 * Member Management Studio (P7-2). Person-level facts (identity, role, account, pay, danger zone)
 * are separated from workspace-level facts (membership directory, client counts, performance),
 * matching WorkspaceStudio's Apple-inspired layout and InfoTooltip conventions.
 */
import {
  Building2,
  ChevronLeft,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  UserX,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import {
  deactivateStaffAction,
  deleteStaffAction,
  grantStaffMembershipAction,
  revokeStaffMembershipAction,
  resendStaffSetupEmailAction,
  searchWorkspacesAction,
} from '../../../app/(app)/(gated)/team/po-actions';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import type {
  PersonDetail as Detail,
  TeamMembership,
} from '../../../lib/platform-owner/team';
import { Button } from '../../ds/Button';
import { InfoTooltip } from '../../ds/InfoTooltip';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../ds/Overlays';
import { ThemeStyle } from '../../priorities/shared';
import { useShellCopy } from '../../shell/wo/hooks';
import { AlertNotification } from '../../ui/AlertNotification';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { integer, money } from '../overview/format';
import { initials, useRoleLabel } from './TeamDirectory';
import '../workspaces/workspaces.css';
import '../workspaces/workspace-studio.css';
import './team.css';

export function PersonDetail({
  detail,
  preview = false,
}: {
  detail: Detail;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const roleLabel = useRoleLabel();
  const { person, compensation } = detail;
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<
    | 'done'
    | 'failed'
    | 'preview'
    | 'deleted'
    | 'setup_sent'
    | 'last_owner'
    | 'limit_reached'
    | null
  >(null);
  const [revokeTarget, setRevokeTarget] = useState<TeamMembership | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [workspacePicker, setWorkspacePicker] = useState(false);
  const [workspaceSearch, setWorkspaceSearch] = useState('');
  const [workspaceHits, setWorkspaceHits] = useState<
    { id: string; name: string }[]
  >([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState('');
  const [searchingWorkspaces, setSearchingWorkspaces] = useState(false);

  const dateFormat = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { dateStyle: 'medium' },
  );
  const date = (value: string) => dateFormat.format(new Date(value));
  const active = person.memberships.filter((m) => m.active);
  const base = preview ? '/showcase/platform' : '';
  const clientsWord = (n: number) =>
    n === 1
      ? t.tmClientsHere1
      : fill(t.tmClientsHere, { n: integer(n, locale) });

  const searchWorkspaceHits = async (q = workspaceSearch) => {
    setSearchingWorkspaces(true);
    try {
      const outcome = await searchWorkspacesAction(q);
      setWorkspaceHits(outcome.status === 'ok' ? outcome.hits : []);
    } finally {
      setSearchingWorkspaces(false);
    }
  };

  const openWorkspaceDialog = () => {
    setSelectedWorkspace('');
    setWorkspaceSearch('');
    setWorkspacePicker(true);
    void searchWorkspaceHits('');
  };

  const deactivate = () =>
    start(async () => {
      if (preview) {
        setResult('preview');
        setConfirming(false);
        return;
      }
      const outcome = await deactivateStaffAction(person.userId);
      setResult(
        outcome.ok
          ? 'done'
          : outcome.code === 'last_owner'
            ? 'last_owner'
            : outcome.code === 'limit_reached'
              ? 'limit_reached'
              : 'failed',
      );
      setConfirming(false);
      if (outcome.ok) router.refresh();
    });

  const grant = () =>
    start(async () => {
      const outcome = await grantStaffMembershipAction(
        person.userId,
        selectedWorkspace,
        globalThis.crypto.randomUUID(),
      );
      setResult(
        outcome.ok
          ? 'done'
          : outcome.code === 'last_owner'
            ? 'last_owner'
            : outcome.code === 'limit_reached'
              ? 'limit_reached'
              : 'failed',
      );
      if (outcome.ok) {
        setWorkspacePicker(false);
        setSelectedWorkspace('');
        router.refresh();
      }
    });

  const revoke = () =>
    start(async () => {
      if (!revokeTarget) return;
      const outcome = await revokeStaffMembershipAction(
        person.userId,
        revokeTarget.workspaceId,
      );
      setResult(
        outcome.ok
          ? 'done'
          : outcome.code === 'last_owner'
            ? 'last_owner'
            : outcome.code === 'limit_reached'
              ? 'limit_reached'
              : 'failed',
      );
      setRevokeTarget(null);
      if (outcome.ok) router.refresh();
    });

  const deleteAccount = () =>
    start(async () => {
      const outcome = await deleteStaffAction(person.userId);
      setResult(outcome.ok ? 'deleted' : 'failed');
      setConfirmDelete(false);
      if (outcome.ok) router.refresh();
    });

  const availableWorkspaceHits = workspaceHits.filter(
    (workspace) =>
      !active.some((membership) => membership.workspaceId === workspace.id),
  );

  return (
    <main className="po-studio po-pd-studio" dir={dir} data-person-page="">
      <ThemeStyle />

      <Link href={`${base}/team`} className="po-link-btn justify-self-start">
        <ChevronLeft size={16} aria-hidden="true" className="po-flip" />
        {t.tmBack}
      </Link>

      <header className="po-pd-hero">
        <span
          className="po-wd-tile po-tm-avatar po-pd-avatar"
          data-role={person.role}
          aria-hidden="true"
        >
          {initials(person.name)}
        </span>
        <div className="po-pd-hero-copy">
          <div className="po-pd-hero-title-row">
            <h1 className="m-0 text-title-1 text-label">
              <bdi>{person.name}</bdi>
            </h1>
            <span className="po-pd-role-pill" data-role={person.role}>
              {roleLabel(person.role)}
            </span>
            <span
              className="po-pd-status-pill"
              data-active={active.length > 0 || undefined}
            >
              {active.length > 0 ? t.tmActive : t.tmNoWorkspace}
            </span>
            {detail.setupPending ? (
              <span className="po-pd-status-pill" data-pending="true">
                {t.tmSetupPending}
              </span>
            ) : null}
          </div>
          <p className="po-pd-hero-meta m-0 text-footnote text-label-secondary">
            <span>{fill(t.tmJoined, { date: date(person.createdAt) })}</span>
            {detail.accountEmail ? (
              <>
                <span aria-hidden="true">·</span>
                <bdi dir="ltr">{detail.accountEmail}</bdi>
              </>
            ) : null}
            {person.activeClients !== null ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {clientsWord(person.activeClients)}
                </span>
              </>
            ) : null}
          </p>
        </div>
      </header>

      {result === 'done' ||
      result === 'preview' ||
      result === 'deleted' ||
      result === 'setup_sent' ? (
        <AlertNotification
          tone="success"
          title={
            result === 'preview'
              ? t.tmPreviewDone
              : result === 'deleted'
                ? fill(t.tmDeletePending, { name: person.name })
                : result === 'setup_sent'
                  ? t.tmSetupEmailSent
                  : fill(t.tmDeactivated, { name: person.name })
          }
          dismissLabel={t.csClose}
        />
      ) : result === 'failed' ||
        result === 'last_owner' ||
        result === 'limit_reached' ? (
        <AlertNotification
          tone="error"
          title={
            result === 'last_owner'
              ? t.tmLastOwner
              : result === 'limit_reached'
                ? t.tmLimitReached
                : t.tmActionFailed
          }
          dismissLabel={t.csClose}
        />
      ) : null}

      <div className="po-pd-layout">
        <div className="po-pd-main">
          <section className="po-pd-section" aria-labelledby="po-pd-ws">
            <div className="po-pd-section-head">
              <div className="po-pd-section-title">
                <h2 id="po-pd-ws" className="m-0 text-title-3 text-label">
                  {t.tmMemberships}
                </h2>
                <InfoTooltip
                  label={t.tmMemberships}
                  text={t.tmMembershipsLead}
                />
              </div>
              {!preview ? (
                <Button
                  type="button"
                  variant="filled"
                  size="sm"
                  onClick={openWorkspaceDialog}
                >
                  <Plus size={15} aria-hidden="true" />
                  {t.tmGrant}
                </Button>
              ) : null}
            </div>

            {person.memberships.length === 0 ? (
              <div className="po-pd-empty">
                <span className="po-pd-empty-icon" aria-hidden="true">
                  <Building2 size={20} />
                </span>
                <p className="m-0 text-subheadline text-label">
                  {t.tmNoAccess}
                </p>
                {!preview ? (
                  <Button
                    type="button"
                    variant="tinted"
                    size="sm"
                    onClick={openWorkspaceDialog}
                  >
                    <Plus size={15} aria-hidden="true" />
                    {t.tmGrant}
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul className="po-pd-dir-list">
                {person.memberships.map((m) => (
                  <li
                    key={m.workspaceId}
                    className="po-pd-dir-row"
                    data-active={m.active || undefined}
                  >
                    <span className="po-wd-tile" aria-hidden="true">
                      {initials(m.workspaceName)}
                    </span>
                    <div className="po-pd-dir-copy">
                      <Link
                        href={`${base}/workspaces/${encodeURIComponent(m.workspaceId)}`}
                        className="po-pd-ws"
                      >
                        <bdi>{m.workspaceName}</bdi>
                      </Link>
                      <span className="text-footnote text-label-secondary tabular-nums">
                        {m.active
                          ? fill(t.tmSince, { date: date(m.grantedAt) })
                          : fill(t.tmRemoved, {
                              date: date(m.revokedAt ?? m.grantedAt),
                            })}
                        {m.activeClients !== null
                          ? ` · ${clientsWord(m.activeClients)}`
                          : ''}
                      </span>
                    </div>
                    <span
                      className="po-pd-state"
                      data-active={m.active || undefined}
                    >
                      {m.active ? t.tmActive : t.tmFormerBadge}
                    </span>
                    <div className="po-pd-dir-actions">
                      {!preview ? (
                        <Menu>
                          <MenuTrigger
                            className="po-pd-more-btn"
                            aria-label={fill(t.tmActions, {
                              name: m.workspaceName,
                            })}
                          >
                            <MoreHorizontal size={16} aria-hidden="true" />
                          </MenuTrigger>
                          <MenuContent align="end">
                            <MenuItem
                              onSelect={() =>
                                router.push(
                                  `${base}/workspaces/${encodeURIComponent(m.workspaceId)}`,
                                )
                              }
                            >
                              {t.tmOpenWorkspace}
                            </MenuItem>
                            {m.active && person.role !== 'workspace_owner' ? (
                              <MenuItem
                                onSelect={() =>
                                  router.push(
                                    `/workforce?workspace=${encodeURIComponent(m.workspaceId)}`,
                                  )
                                }
                              >
                                {t.tmPerformance}
                              </MenuItem>
                            ) : null}
                            {m.active ? (
                              <MenuItem
                                destructive
                                onSelect={() => setRevokeTarget(m)}
                              >
                                {fill(t.tmRemoveFrom, {
                                  name: m.workspaceName,
                                })}
                              </MenuItem>
                            ) : null}
                          </MenuContent>
                        </Menu>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="po-pd-aside">
          <section className="po-pd-section" aria-labelledby="po-pd-pay">
            <div className="po-pd-section-head">
              <div className="po-pd-section-title">
                <h2 id="po-pd-pay" className="m-0 text-title-3 text-label">
                  {t.tmPay}
                </h2>
                <InfoTooltip label={t.tmPay} text={t.tmPayLead} />
              </div>
              {compensation.status !== 'not_applicable' && !preview ? (
                <Link href="/payroll" className="po-pd-link">
                  {t.tmOpenPayroll}
                </Link>
              ) : null}
            </div>

            {compensation.status === 'not_applicable' ? (
              <div className="po-pd-pay-empty">
                <Wallet size={18} aria-hidden="true" />
                <p className="m-0 text-subheadline text-label-secondary">
                  {t.tmPayNa}
                </p>
              </div>
            ) : compensation.amountMinor && compensation.currency ? (
              <div className="po-pd-pay-summary">
                <p className="m-0 text-title-2 font-semibold text-label tabular-nums">
                  {money(
                    compensation.amountMinor,
                    compensation.currency,
                    locale,
                  )}
                </p>
                {compensation.market || compensation.effectiveMonth ? (
                  <dl className="po-pd-settings">
                    {compensation.market ? (
                      <div>
                        <dt>{t.tmPayMarket}</dt>
                        <dd>{compensation.market}</dd>
                      </div>
                    ) : null}
                    {compensation.effectiveMonth ? (
                      <div>
                        <dt>{t.tmPayEffective}</dt>
                        <dd className="tabular-nums">
                          {date(compensation.effectiveMonth)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}
              </div>
            ) : (
              <div className="po-pd-pay-empty">
                <Wallet size={18} aria-hidden="true" />
                <p className="m-0 text-subheadline text-label-secondary">
                  {t.tmPayNotSet}
                </p>
              </div>
            )}
          </section>

          <section className="po-pd-section" aria-labelledby="po-pd-account">
            <div className="po-pd-section-head">
              <div className="po-pd-section-title">
                <h2 id="po-pd-account" className="m-0 text-title-3 text-label">
                  {t.tmAccount}
                </h2>
                <InfoTooltip label={t.tmAccount} text={t.tmAccountLead} />
              </div>
            </div>

            <dl className="po-pd-settings">
              {detail.accountEmail ? (
                <div>
                  <dt>{t.tmEmail}</dt>
                  <dd>
                    <bdi dir="ltr">{detail.accountEmail}</bdi>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="inline-flex items-center gap-1">
                  <span>{t.tmRoleFilter}</span>
                  <InfoTooltip label={t.tmRoleFilter} text={t.tmRoleChange} />
                </dt>
                <dd>{roleLabel(person.role)}</dd>
              </div>
              <div>
                <dt>{t.tmAccountStatus}</dt>
                <dd className="flex flex-wrap items-center justify-end gap-2">
                  <span
                    className="po-pd-status-pill"
                    data-pending={detail.setupPending || undefined}
                    data-active={!detail.setupPending || undefined}
                  >
                    {detail.setupPending ? t.tmSetupPending : t.tmSetupComplete}
                  </span>
                  {!preview && detail.setupPending ? (
                    <Button
                      type="button"
                      variant="tinted"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          const sent = await resendStaffSetupEmailAction(
                            person.userId,
                          );
                          setResult(sent.ok ? 'setup_sent' : 'failed');
                        })
                      }
                    >
                      {t.tmResendSetup}
                    </Button>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>{t.tmLastSignInLabel}</dt>
                <dd className="tabular-nums">
                  {detail.lastSignInAt
                    ? date(detail.lastSignInAt)
                    : t.tmNeverSignedIn}
                </dd>
              </div>
            </dl>
          </section>

          {detail.canDeactivate || !preview ? (
            <section
              className="po-pd-section po-pd-danger-zone"
              aria-labelledby="po-pd-danger"
            >
              <div className="po-pd-section-head">
                <div className="po-pd-section-title">
                  <h2 id="po-pd-danger" className="m-0 text-title-3 text-label">
                    {t.tmDangerZone}
                  </h2>
                  <InfoTooltip
                    label={t.tmDangerZone}
                    text={t.tmDangerZoneLead}
                  />
                </div>
              </div>

              <div className="po-pd-danger-list">
                {detail.canDeactivate ? (
                  <div className="po-pd-danger-item">
                    <div className="grid min-w-0 gap-1">
                      <span className="text-subheadline font-medium text-label">
                        {t.tmDeactivate}
                      </span>
                      {person.role === 'trainer' ? (
                        <p className="m-0 text-footnote text-label-secondary">
                          {t.tmDeactivateHint}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      variant="tinted"
                      destructive
                      size="sm"
                      onClick={() => setConfirming(true)}
                    >
                      <UserX size={15} aria-hidden="true" />
                      {t.tmDeactivate}
                    </Button>
                  </div>
                ) : null}

                {!preview ? (
                  <div className="po-pd-danger-item">
                    <div className="flex min-w-0 items-center gap-1">
                      <span className="text-subheadline font-medium text-label">
                        {t.tmDelete}
                      </span>
                      <InfoTooltip label={t.tmDelete} text={t.tmDeleteBody} />
                    </div>
                    <Button
                      type="button"
                      variant="filled"
                      destructive
                      size="sm"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      {t.tmDelete}
                    </Button>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      <ResponsiveDialog
        open={workspacePicker}
        onOpenChange={(open) => {
          setWorkspacePicker(open);
          if (!open) setSelectedWorkspace('');
        }}
        title={t.tmGrant}
        description={t.tmGrantWorkspace}
        closeLabel={t.csClose}
      >
        <div className="po-cs" dir={dir}>
          <form
            className="po-dir-search max-w-none"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              void searchWorkspaceHits();
            }}
          >
            <input
              type="search"
              value={workspaceSearch}
              onChange={(event) => setWorkspaceSearch(event.target.value)}
              aria-label={t.csFind}
              placeholder={t.csFind}
              enterKeyHint="search"
            />
            <button
              type="submit"
              aria-label={t.tmSearchSubmit}
              disabled={searchingWorkspaces}
            >
              <Search size={16} aria-hidden="true" />
            </button>
          </form>

          {availableWorkspaceHits.length === 0 ? (
            <p className="po-cs-nohit m-0">
              {searchingWorkspaces
                ? t.tmGrantWorkspace
                : workspaceSearch.trim()
                  ? fill(t.csNoHits, { q: workspaceSearch.trim() })
                  : t.tmEmpty}
            </p>
          ) : (
            <ul
              className="po-cs-hits"
              role="listbox"
              aria-label={t.tmGrantWorkspace}
            >
              {availableWorkspaceHits.map((workspace) => {
                const checked = selectedWorkspace === workspace.id;
                return (
                  <li key={workspace.id}>
                    <label
                      className="po-cs-hit"
                      data-checked={checked || undefined}
                    >
                      <input
                        type="radio"
                        name="grant-workspace"
                        value={workspace.id}
                        checked={checked}
                        onChange={() => setSelectedWorkspace(workspace.id)}
                      />
                      <span className="min-w-0 truncate text-subheadline text-label">
                        <bdi>{workspace.name}</bdi>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="po-cs-actions">
            <Button
              type="button"
              variant="gray"
              size="md"
              onClick={() => setWorkspacePicker(false)}
            >
              {t.csCancel}
            </Button>
            <Button
              type="button"
              variant="filled"
              size="md"
              disabled={!selectedWorkspace || pending}
              onClick={grant}
            >
              {t.tmGrant}
            </Button>
          </div>
        </div>
      </ResponsiveDialog>

      <ConfirmDialog
        open={confirming}
        tone="destructive"
        title={fill(t.tmDeactivateTitle, { name: person.name })}
        description={fill(
          person.role === 'trainer'
            ? t.tmDeactivateBody
            : t.tmDeactivateStaffBody,
          {
            name: person.name,
            n: integer(active.length, locale),
            c: integer(person.activeClients ?? 0, locale),
          },
        )}
        confirmLabel={t.tmDeactivateConfirm}
        cancelLabel={t.csCancel}
        loading={pending}
        onConfirm={deactivate}
        onCancel={() => setConfirming(false)}
      />
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        tone="destructive"
        title={fill(t.tmRevokeTitle, {
          name: person.name,
          workspace: revokeTarget?.workspaceName ?? '',
        })}
        description={
          person.role === 'trainer' ? t.tmRevokeTrainerBody : t.tmRevokeBody
        }
        confirmLabel={t.tmDeactivateConfirm}
        cancelLabel={t.csCancel}
        loading={pending}
        onConfirm={revoke}
        onCancel={() => setRevokeTarget(null)}
      />
      <ConfirmDialog
        open={confirmDelete}
        tone="destructive"
        title={fill(t.tmDeleteTitle, { name: person.name })}
        description={t.tmDeleteBody}
        confirmLabel={t.tmDeleteConfirm}
        cancelLabel={t.csCancel}
        loading={pending}
        onConfirm={deleteAccount}
        onCancel={() => setConfirmDelete(false)}
      />
    </main>
  );
}
