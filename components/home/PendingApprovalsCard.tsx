'use client';

/*
 * Product adaptation of lavikatiyar's 21st.dev Activity Stats Card.
 * Upstream source: components/vendor/lavikatiyar__activity-stats-card/component.tsx.txt.
 * Retains the Activity icon, count-up animation and hold-to-confirm PublishButton
 * interaction (via the approved async-aware PublishHold adapter). The dashboard
 * asks for per-registration payment confirmation before the existing atomic
 * single-registration operation is called.
 */
import { Activity, CalendarDays, ChevronDown, X } from 'lucide-react';
import { animate, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { formatMinorUnits } from '../../lib/packages/money';
import type { Locale } from '../../lib/design/preferences';
import type { HomeCopy } from './home-copy';
import { PublishHold } from '../lab/PublishHold';
import { Button } from '../ds/Button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../ds/Overlays';
import { ReceiptCalendar } from '../approvals/inbox/ReceiptCalendar';
import { cairoIso, dayText } from '../approvals/inbox/format';
import { ConfirmCheckbox } from '../registration-approval/ConfirmCheckbox';
import { Surface } from '../ui/Surface';
import { HomeHoverSurface } from './HomeHoverSurface';
import {
  dashboardApprovalCandidatesAction,
  dashboardBulkApproveAction,
} from '../../app/(app)/registration-approvals/actions';
import { formatCount } from './home-format';

type Candidate = {
  clientId: string;
  name: string;
  offer: string;
  amountMinor: string;
  currency: string;
};
type CandidateState = 'idle' | 'loading' | 'ready' | 'unavailable';
type ActionState = 'idle' | 'loading' | 'success' | 'failure';

function ReceiptDate({
  label,
  value,
  today,
  locale,
  messages,
  disabled,
  onPick,
}: {
  label: string;
  value: string;
  today: string;
  locale: Locale;
  messages: HomeCopy['t'];
  disabled: boolean;
  onPick: (value: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className="home-receipt-date"
          aria-labelledby={value ? `${id}-label ${id}-value` : `${id}-value`}
        >
          <CalendarDays size={16} aria-hidden />
          <span className="sr-only" id={`${id}-label`}>
            {label}
          </span>
          <span id={`${id}-value`}>
            {value ? dayText(value, locale, { dateStyle: 'medium' }) : label}
          </span>
          <ChevronDown size={13} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        sideOffset={6}
        align="end"
        collisionPadding={12}
        aria-labelledby={`${id}-label`}
        className="w-[min(20rem,calc(100vw-1.5rem))]"
      >
        <ReceiptCalendar
          inPopover
          value={value}
          today={today}
          locale={locale}
          messages={messages}
          labelledBy={`${id}-label`}
          onPick={(next) => {
            onPick(next);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function AnimatedCount({
  count,
  locale,
}: {
  count: number | null;
  locale: Locale;
}) {
  const nodeRef = useRef<HTMLSpanElement>(null);
  const reduceMotion = Boolean(useReducedMotion());
  const formatted =
    count === null
      ? '—'
      : count.toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US');

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    if (count === null || reduceMotion || count === 0) {
      node.textContent = formatted;
      return;
    }
    const controls = animate(0, count, {
      duration: 0.38,
      ease: 'easeOut',
      onUpdate: (value) => {
        node.textContent = Math.round(value).toLocaleString(
          locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
        );
      },
      onComplete: () => {
        node.textContent = formatted;
      },
    });
    return () => controls.stop();
  }, [count, formatted, locale, reduceMotion]);

  return (
    <span ref={nodeRef} aria-live="polite" aria-atomic="true">
      {formatted}
    </span>
  );
}

export function PendingApprovalsCard({
  count,
  workspace,
  locale,
  copy,
  canApprove,
}: {
  count: number | null;
  workspace: string;
  locale: Locale;
  copy: HomeCopy;
  canApprove: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [candidateState, setCandidateState] = useState<CandidateState>('idle');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [dates, setDates] = useState<Record<string, string>>({});
  const [batchDate, setBatchDate] = useState('');
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});
  const [actionState, setActionState] = useState<ActionState>('idle');
  const [message, setMessage] = useState('');
  const requestKeys = useRef(new Map<string, string>());
  const candidateRequest = useRef(0);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const t = copy.t;
  const ar = locale === 'ar';
  const href = `/priority?workspace=${encodeURIComponent(workspace)}&filter=approvals`;
  const today = cairoIso(new Date());

  async function openReview() {
    const request = ++candidateRequest.current;
    setOpen(true);
    setCandidateState('loading');
    setActionState('idle');
    setMessage('');
    try {
      const result = await dashboardApprovalCandidatesAction({
        workspaceId: workspace,
      });
      if (request !== candidateRequest.current) return;
      if (result.status !== 'ok') {
        setCandidateState('unavailable');
        return;
      }
      setCandidates(result.items);
      setSelected({});
      setDates({});
      setBatchDate('');
      setOutcomes({});
      setCandidateState('ready');
    } catch {
      if (request === candidateRequest.current)
        setCandidateState('unavailable');
    }
  }

  const busy = actionState === 'loading';
  const pending = candidates.filter(
    ({ clientId }) => outcomes[clientId] !== 'ok',
  );
  const dated = pending.filter(({ clientId }) => dates[clientId]);
  const selectedEntries = pending.filter(({ clientId }) => selected[clientId]);
  const allDatedConfirmed =
    dated.length > 0 && dated.every(({ clientId }) => selected[clientId]);

  async function approveSelected() {
    if (busy || !canApprove) return false;
    if (
      !selectedEntries.length ||
      selectedEntries.some(
        ({ clientId }) => !dates[clientId] || dates[clientId]! > today,
      )
    ) {
      setActionState('failure');
      setMessage(t['registrationApproval.paymentDateHint']);
      return false;
    }
    setActionState('loading');
    setMessage('');
    const payload = selectedEntries.map((entry) => {
      const identity = `${entry.clientId}:${dates[entry.clientId]}`;
      let requestKey = requestKeys.current.get(identity);
      if (!requestKey) {
        requestKey = crypto.randomUUID();
        requestKeys.current.set(identity, requestKey);
      }
      return {
        clientId: entry.clientId,
        requestKey,
        collectedOn: dates[entry.clientId]!,
        confirmedPayment: true as const,
      };
    });
    try {
      const result = await dashboardBulkApproveAction({
        workspaceId: workspace,
        entries: payload,
      });
      if (result.status !== 'ok') {
        setActionState('failure');
        setMessage(t['s89.kpi.approvals.actionFailure']);
        return false;
      }
      const next = { ...outcomes };
      for (const outcome of result.outcomes)
        next[outcome.clientId] = outcome.status;
      setOutcomes(next);
      const successful = result.outcomes.filter(
        (outcome) => outcome.status === 'ok',
      ).length;
      const failed = result.outcomes.length - successful;
      if (failed === 0) {
        setActionState('success');
        setMessage(t['s89.kpi.approvals.actionSuccess']);
        return true;
      }
      setActionState('failure');
      setMessage(
        `${t['s89.kpi.approvals.actionFailure']} ${formatCount(successful, locale)} / ${formatCount(result.outcomes.length, locale)}`,
      );
      return false;
    } catch {
      setActionState('failure');
      setMessage(t['registrationApproval.uncertain']);
      return false;
    }
  }

  const approvalLabels = {
    idle: selectedEntries.length
      ? ar
        ? `اعتمد الدفعات (${formatCount(selectedEntries.length, locale)})`
        : `Approve ${formatCount(selectedEntries.length, locale)} ${selectedEntries.length === 1 ? 'payment' : 'payments'}`
      : ar
        ? 'اعتمد الدفعات'
        : 'Approve payments',
    holding: t['s89.kpi.approvals.confirm'],
    publishing: t['s89.kpi.approvals.publishing'],
    published: t['s89.kpi.approvals.published'],
    help: t['s89.kpi.approvals.holdInstruction'],
  };
  return (
    <>
      <HomeHoverSurface className="h-full">
        <Surface
          as="section"
          aria-labelledby="home-approvals-title"
          className="home-dashboard-card flex min-h-full min-w-0 flex-col gap-2 text-card-foreground"
        >
          <Link
            href={href}
            className="flex min-w-0 items-center gap-3 rounded-[inherit] text-inherit no-underline outline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-tint"
          >
            <Activity
              aria-hidden="true"
              className="-me-1 size-4 shrink-0 text-tint-text"
            />
            <span
              id="home-approvals-title"
              className="home-body min-w-0 flex-1 font-medium text-label"
            >
              {t['s89.kpi.pendingApprovals']}
            </span>
          </Link>
          <div className="mt-auto flex min-w-0 items-center justify-between gap-2">
            <p className="home-kpi m-0 min-h-[var(--type-title-1-leading)] text-label">
              <AnimatedCount count={count} locale={locale} />
            </p>
            {count === null ? (
              <p className="home-cap m-0 min-h-[var(--type-caption-1-leading)] text-label-secondary">
                {t['s89.kpi.approvals.countUnavailable']}
              </p>
            ) : count === 0 ? (
              <p className="home-cap m-0 min-h-[var(--type-caption-1-leading)] text-label-secondary">
                {t['s89.kpi.approvals.zero']}
              </p>
            ) : (
              <Button
                type="button"
                variant="gray"
                size="sm"
                className="min-h-[var(--hit-min)] max-w-40"
                disabled={!canApprove}
                ref={reviewTrigger}
                onClick={openReview}
                aria-describedby="dashboard-approve-hold-note"
              >
                {t['s89.kpi.approvals.approveAll']}
              </Button>
            )}
          </div>
          <span id="dashboard-approve-hold-note" className="sr-only">
            {t['s89.kpi.approvals.holdInstruction']}
          </span>
        </Surface>
      </HomeHoverSurface>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <DialogContent
          className="home-approval-dialog flex max-h-[85dvh] w-[min(calc(100vw-1.5rem),44rem)] flex-col overflow-hidden p-0"
          dir={ar ? 'rtl' : 'ltr'}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            reviewTitle.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            reviewTrigger.current?.focus();
          }}
        >
          <header className="home-approval-header flex items-start justify-between gap-3">
            <div className="grid gap-1">
              <DialogTitle
                ref={reviewTitle}
                tabIndex={-1}
                className="home-section home-approval-title m-0 text-label"
              >
                {t['registrationApproval.confirmTitle']}
              </DialogTitle>
              <DialogDescription className="home-note m-0 text-label-secondary">
                {t['registrationApproval.confirmDescription']}
              </DialogDescription>
            </div>
            <DialogClose asChild>
              <Button
                type="button"
                variant="plain"
                size="sm"
                aria-label={t['registrationApproval.cancel']}
                disabled={busy}
                className="home-approval-close shrink-0"
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            </DialogClose>
          </header>

          <div className="home-approval-scroll">
            {candidateState === 'loading' ? (
              <p role="status" className="home-body m-0 text-label-secondary">
                {t['s89.kpi.approvals.actionLoading']}
              </p>
            ) : candidateState === 'unavailable' ? (
              <p role="alert" className="home-body m-0 text-red-text">
                {t['s89.kpi.approvals.actionUnavailable']}
              </p>
            ) : candidateState === 'ready' && candidates.length === 0 ? (
              <p className="home-body m-0 text-label-secondary">
                {t['registrationApproval.paymentEmpty']}
              </p>
            ) : candidateState === 'ready' ? (
              <>
                {pending.length > 1 && (
                  <div className="home-approval-batch">
                    <div className="home-approval-batch-date">
                      <ReceiptDate
                        label={
                          ar ? 'تاريخ مشترك للتحصيل' : 'Shared receipt date'
                        }
                        value={batchDate}
                        today={today}
                        locale={locale}
                        messages={t}
                        disabled={busy}
                        onPick={setBatchDate}
                      />
                      <Button
                        variant="gray"
                        size="sm"
                        disabled={
                          busy || !batchDate || pending.length === dated.length
                        }
                        onClick={() =>
                          setDates((current) => {
                            const next = { ...current };
                            for (const { clientId } of pending) {
                              if (!next[clientId]) next[clientId] = batchDate;
                            }
                            return next;
                          })
                        }
                      >
                        {ar ? 'املأ التواريخ الناقصة' : 'Fill missing dates'}
                      </Button>
                    </div>
                    {dated.length > 1 && (
                      <ConfirmCheckbox
                        label={
                          ar
                            ? `أؤكد استلام كل الدفعات المؤرخة أدناه (${formatCount(dated.length, locale)}) خارج LIFTER.`
                            : `I confirm that all ${formatCount(dated.length, locale)} dated payments below were received outside LIFTER.`
                        }
                        disabled={busy}
                        checked={allDatedConfirmed}
                        onChange={(checked) =>
                          setSelected((current) => {
                            const next = { ...current };
                            for (const { clientId } of dated)
                              next[clientId] = checked;
                            return next;
                          })
                        }
                      />
                    )}
                  </div>
                )}
                <ul className="home-approval-list">
                  {candidates.map((candidate) => {
                    const id = `dashboard-approve-${candidate.clientId}`;
                    const succeeded = outcomes[candidate.clientId] === 'ok';
                    const outcomeMessage =
                      outcomes[candidate.clientId] === 'stale_state'
                        ? t['registrationApproval.stale']
                        : outcomes[candidate.clientId] === 'key_conflict'
                          ? t['registrationApproval.keyConflict']
                          : outcomes[candidate.clientId] === 'not_permitted'
                            ? t['registrationApproval.notPermitted']
                            : outcomes[candidate.clientId]
                              ? t['registrationApproval.uncertain']
                              : '';
                    return (
                      <li
                        key={candidate.clientId}
                        className="home-approval-row"
                        data-confirmed={
                          (selected[candidate.clientId] && !succeeded) ||
                          undefined
                        }
                      >
                        <div
                          id={`${id}-details`}
                          className="flex min-w-0 items-start justify-between gap-3"
                        >
                          <span className="min-w-0">
                            <bdi className="home-body block break-words font-semibold text-label">
                              {candidate.name}
                            </bdi>
                            <bdi className="home-note block break-words text-label-secondary">
                              {candidate.offer}
                            </bdi>
                          </span>
                          <bdi
                            dir="ltr"
                            className="home-body shrink-0 font-semibold tabular-nums text-label"
                          >
                            {formatMinorUnits(
                              candidate.amountMinor,
                              candidate.currency,
                              locale,
                            )}
                          </bdi>
                        </div>
                        {succeeded ? (
                          <p className="home-cap m-0 text-green-text">
                            {t['s93.apw.decision.approvedSuccess']}
                          </p>
                        ) : (
                          <>
                            {outcomeMessage ? (
                              <p
                                role="alert"
                                className="home-cap m-0 text-red-text"
                              >
                                {outcomeMessage}
                              </p>
                            ) : null}
                            <div className="home-approval-row-actions">
                              <ReceiptDate
                                label={t['registrationApproval.paymentDate']}
                                value={dates[candidate.clientId] ?? ''}
                                today={today}
                                locale={locale}
                                messages={t}
                                disabled={busy}
                                onPick={(next) => {
                                  if (next === dates[candidate.clientId])
                                    return;
                                  setDates((current) => ({
                                    ...current,
                                    [candidate.clientId]: next,
                                  }));
                                  setSelected((current) => ({
                                    ...current,
                                    [candidate.clientId]: false,
                                  }));
                                }}
                              />
                              <ConfirmCheckbox
                                label={t['registrationApproval.confirmPayment']}
                                describedBy={`${id}-details`}
                                disabled={busy || !dates[candidate.clientId]}
                                checked={Boolean(selected[candidate.clientId])}
                                onChange={(checked) =>
                                  setSelected((current) => ({
                                    ...current,
                                    [candidate.clientId]: checked,
                                  }))
                                }
                              />
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : null}
          </div>

          {candidateState === 'ready' && candidates.length > 0 ? (
            <footer className="home-approval-footer">
              {message ? (
                <p
                  role={actionState === 'failure' ? 'alert' : 'status'}
                  className={`home-note m-0 ${actionState === 'failure' ? 'text-red-text' : 'text-green-text'}`}
                >
                  {message}
                </p>
              ) : (
                <p role="status" className="home-note m-0 text-label-secondary">
                  {ar
                    ? `${formatCount(selectedEntries.length, locale)} من ${formatCount(pending.length, locale)} جاهزة للاعتماد`
                    : `${formatCount(selectedEntries.length, locale)} of ${formatCount(pending.length, locale)} ready to approve`}
                </p>
              )}
              <PublishHold
                onPublish={approveSelected}
                labels={approvalLabels}
                disabled={!canApprove || busy || selectedEntries.length === 0}
                disabledReason={t['registrationApproval.confirmDescription']}
                className="home-approval-submit min-h-[var(--hit-min)]"
              />
            </footer>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
