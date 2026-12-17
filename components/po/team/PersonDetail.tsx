'use client';

/*
 * Person detail (P7-2). Person-level facts (identity, role, account, pay) are kept apart from
 * workspace-level facts (membership state, clients, performance), so a trainer in several
 * workspaces reads as one person. Only existing authorised operations act for real
 * (f3_deactivate_trainer); everything else states the backend gap it waits for.
 */
import { ArrowUpRight, ChevronLeft, UserX } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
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
import { useShellCopy } from '../../shell/wo/hooks';
import { AlertNotification } from '../../ui/AlertNotification';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { integer, money } from '../overview/format';
import { initials, useRoleLabel } from './TeamDirectory';
import '../workspaces/workspaces.css';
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

  const searchWorkspaceHits = async () => {
    const outcome = await searchWorkspacesAction(workspaceSearch);
    setWorkspaceHits(outcome.status === 'ok' ? outcome.hits : []);
  };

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

  return (
    <main className="po-wd po-pd" dir={dir} data-person-page="">
      <Link href={`${base}/team`} className="po-pd-back">
        <ChevronLeft size={16} aria-hidden className="po-flip" />
        {t.tmBack}
      </Link>
      <header className="po-pd-head">
        <span
          className="po-wd-tile po-tm-avatar po-pd-avatar"
          data-role={person.role}
          aria-hidden
        >
          {initials(person.name)}
        </span>
        <div className="grid min-w-0 gap-1">
          <h1 className="m-0 text-large-title text-label">
            <bdi>{person.name}</bdi>
          </h1>
          <p className="m-0 flex flex-wrap items-center gap-2 text-subheadline text-label-secondary">
            <span className="po-tm-role" data-role={person.role}>
              {roleLabel(person.role)}
            </span>
            <span>{fill(t.tmJoined, { date: date(person.createdAt) })}</span>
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

      <div className="po-pd-grid">
        <section className="po-pd-card po-pd-wide" aria-labelledby="po-pd-ws">
          <div className="po-pd-card-head">
            <h2 id="po-pd-ws" className="m-0 text-title-3 text-label">
              {t.tmMemberships}
            </h2>
            <p className="m-0 text-footnote text-label-secondary">
              {t.tmMembershipsLead}
            </p>
          </div>
          {person.memberships.length === 0 ? (
            <p className="m-0 text-body text-label-secondary">{t.tmNoAccess}</p>
          ) : (
            <ul className="po-pd-list">
              {person.memberships.map((m) => (
                <li key={m.workspaceId} data-active={m.active || undefined}>
                  <div className="grid min-w-0 gap-0.5">
                    <Link
                      href={`${base}/workspaces/${encodeURIComponent(m.workspaceId)}`}
                      className="po-pd-ws"
                    >
                      <bdi>{m.workspaceName}</bdi>
                    </Link>
                    <span className="text-footnote text-label-secondary">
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
                  {m.active && person.role !== 'workspace_owner' && !preview ? (
                    <Link
                      href={`/workforce?workspace=${encodeURIComponent(m.workspaceId)}`}
                      className="po-pd-link"
                    >
                      {t.tmPerformance}
                      <ArrowUpRight size={14} aria-hidden className="po-flip" />
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {!preview ? (
            <div className="grid gap-3">
              <Button
                variant="gray"
                size="md"
                className="justify-self-start"
                onClick={() => {
                  setWorkspacePicker((open) => !open);
                  void searchWorkspaceHits();
                }}
              >
                {t.tmGrant}
              </Button>
              {workspacePicker ? (
                <div className="grid gap-2">
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={workspaceSearch}
                      onChange={(event) =>
                        setWorkspaceSearch(event.target.value)
                      }
                      aria-label={t.csFind}
                      placeholder={t.csFind}
                    />
                    <Button
                      type="button"
                      variant="gray"
                      size="sm"
                      onClick={searchWorkspaceHits}
                    >
                      {t.tmSearchSubmit}
                    </Button>
                  </div>
                  <select
                    value={selectedWorkspace}
                    onChange={(event) =>
                      setSelectedWorkspace(event.target.value)
                    }
                    aria-label={t.tmGrantWorkspace}
                  >
                    <option value="">{t.tmGrantWorkspace}</option>
                    {workspaceHits
                      .filter(
                        (workspace) =>
                          !active.some(
                            (membership) =>
                              membership.workspaceId === workspace.id,
                          ),
                      )
                      .map((workspace) => (
                        <option key={workspace.id} value={workspace.id}>
                          {workspace.name}
                        </option>
                      ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!selectedWorkspace || pending}
                    onClick={grant}
                  >
                    {t.tmGrant}
                  </Button>
                </div>
              ) : null}
              {person.memberships
                .filter((membership) => membership.active)
                .map((membership) => (
                  <Button
                    key={membership.workspaceId}
                    type="button"
                    variant="gray"
                    size="sm"
                    onClick={() => setRevokeTarget(membership)}
                  >
                    {fill(t.tmRemoveFrom, { name: membership.workspaceName })}
                  </Button>
                ))}
            </div>
          ) : null}
        </section>

        <section className="po-pd-card" aria-labelledby="po-pd-pay">
          <div className="po-pd-card-head">
            <h2 id="po-pd-pay" className="m-0 text-title-3 text-label">
              {t.tmPay}
            </h2>
            <p className="m-0 text-footnote text-label-secondary">
              {t.tmPayLead}
            </p>
          </div>
          {compensation.status === 'not_applicable' ? (
            <p className="m-0 text-body text-label-secondary">{t.tmPayNa}</p>
          ) : (
            <p className="m-0 text-title-2 font-semibold text-label tabular-nums">
              {compensation.amountMinor && compensation.currency
                ? money(compensation.amountMinor, compensation.currency, locale)
                : '—'}
            </p>
          )}
          {compensation.status !== 'not_applicable' && !preview ? (
            <Link href="/payroll" className="po-pd-link">
              {t.tmOpenPayroll}
              <ArrowUpRight size={14} aria-hidden className="po-flip" />
            </Link>
          ) : null}
        </section>

        <section className="po-pd-card" aria-labelledby="po-pd-account">
          <div className="po-pd-card-head">
            <h2 id="po-pd-account" className="m-0 text-title-3 text-label">
              {t.tmAccount}
            </h2>
            <p className="m-0 text-footnote text-label-secondary">
              {t.tmAccountLead}
            </p>
          </div>
          <p className="m-0 text-footnote text-label-secondary">
            {t.tmRoleChange}
          </p>
          {detail.accountEmail ? (
            <div className="grid gap-1 text-footnote text-label-secondary">
              <p className="m-0">
                <bdi>{detail.accountEmail}</bdi>
              </p>
              <p className="m-0">
                {detail.setupPending ? t.tmSetupPending : t.tmSetupComplete}
              </p>
              <p className="m-0">
                {detail.lastSignInAt
                  ? fill(t.tmLastSignIn, { date: date(detail.lastSignInAt) })
                  : t.tmNeverSignedIn}
              </p>
            </div>
          ) : null}
          {!preview && detail.setupPending ? (
            <Button
              type="button"
              variant="gray"
              size="md"
              className="justify-self-start"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const sent = await resendStaffSetupEmailAction(person.userId);
                  setResult(sent.ok ? 'setup_sent' : 'failed');
                })
              }
            >
              {t.tmResendSetup}
            </Button>
          ) : null}
          {detail.canDeactivate ? (
            <div className="grid gap-2">
              {person.role === 'trainer' ? (
                <p className="m-0 text-footnote text-label-secondary">
                  {t.tmDeactivateHint}
                </p>
              ) : null}
              <Button
                variant="gray"
                size="md"
                className="po-pd-danger justify-self-start"
                onClick={() => setConfirming(true)}
              >
                <UserX size={16} aria-hidden />
                {t.tmDeactivate}
              </Button>
            </div>
          ) : active.length === 0 ? (
            <p className="m-0 text-footnote text-label-secondary">
              {t.tmNoAccess}
            </p>
          ) : null}
          {!preview ? (
            <Button
              type="button"
              variant="gray"
              size="md"
              className="justify-self-start"
              onClick={() => setConfirmDelete(true)}
            >
              {t.tmDelete}
            </Button>
          ) : null}
        </section>
      </div>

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
