'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Messages } from '../../lib/i18n';
import { Button } from '../ui/Button';
import styles from './WorkforceReport.module.css';

export const WORKFORCE_DISPUTE_REASON_LABELS = {
  follow_up_not_recorded: {
    en: 'Follow-up happened but was not recorded.',
    ar: 'اتواصلت مع العميل بس المتابعة متسجلتش.',
  },
  recorded_time_incorrect: {
    en: 'Recorded follow-up time is wrong.',
    ar: 'وقت التواصل المتسجل غلط.',
  },
  client_unreachable: {
    en: 'Client was unreachable or contact details were wrong.',
    ar: 'معرفتش أوصل للعميل أو بيانات التواصل غلط.',
  },
  wrong_trainer_attributed: {
    en: 'Follow-up attributed to the wrong Trainer.',
    ar: 'التواصل المفروض يكون مع مدرب تاني.',
  },
  system_or_technical_issue: {
    en: 'System or technical issue.',
    ar: 'مشكلة في السيستم.',
  },
} as const;

export type DisputeReasonCode = keyof typeof WORKFORCE_DISPUTE_REASON_LABELS;

export type OpenDisputeAction = (input: {
  workspaceId: string;
  assignmentId: string;
  reasonCode: DisputeReasonCode;
  idempotencyKey: string;
}) => Promise<{ status: string }>;

export function WorkforceLedgerDisputeForm({
  workspaceId,
  assignmentId,
  locale,
  messages,
  openDispute,
  initialReasonCode = '',
  onClose,
  onSuccess,
}: {
  workspaceId: string;
  assignmentId: string;
  locale: 'ar' | 'en';
  messages: Messages;
  openDispute?: OpenDisputeAction;
  initialReasonCode?: DisputeReasonCode | '';
  onClose: () => void;
  onSuccess: (status: 'ok' | 'duplicate') => void;
}) {
  const [reasonCode, setReasonCode] = useState<DisputeReasonCode | ''>(
    initialReasonCode,
  );
  const [submitting, setSubmitting] = useState(false);

  return (
    <form
      className={styles.disputeForm}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!openDispute || !reasonCode || submitting) return;
        setSubmitting(true);
        try {
          const result = await openDispute({
            workspaceId,
            assignmentId,
            reasonCode,
            idempotencyKey: crypto.randomUUID(),
          });
          if (result.status === 'ok' || result.status === 'duplicate') {
            onSuccess(result.status as 'ok' | 'duplicate');
          }
        } catch {
          // Keep the form available for a retry without exposing RPC details.
        } finally {
          setSubmitting(false);
        }
      }}
    >
      <p className={styles.disputeHint}>
        {messages['workforce.report.dispute.hint']}
      </p>
      <label className={styles.disputeReasonLabel}>
        <span>{messages['workforce.report.dispute.reason']}</span>
        <select
          aria-label={messages['workforce.report.dispute.reason']}
          required
          value={reasonCode}
          onChange={(event) =>
            setReasonCode(event.target.value as DisputeReasonCode | '')
          }
        >
          <option value="" disabled>
            {messages['workforce.report.dispute.reason']}
          </option>
          {Object.entries(WORKFORCE_DISPUTE_REASON_LABELS).map(
            ([code, labels]) => (
              <option key={code} value={code}>
                {labels[locale]}
              </option>
            ),
          )}
        </select>
        {reasonCode && (
          <span
            className={styles.disputeSelectedReason}
            data-testid="dispute-selected-reason"
            aria-live="polite"
          >
            {WORKFORCE_DISPUTE_REASON_LABELS[reasonCode][locale]}
          </span>
        )}
      </label>
      <div className={styles.disputeFormActions}>
        <Button
          className={styles.disputeSubmit}
          type="submit"
          loading={submitting}
          disabled={!reasonCode}
        >
          {messages['workforce.report.dispute.action']}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          {messages['dialog.cancel']}
        </Button>
      </div>
    </form>
  );
}

export function WorkforceLedgerDisputeEntry({
  workspaceId,
  assignmentId,
  isDisputed,
  isRecorded,
  locale,
  messages,
  openDispute,
  initialOpen = false,
  initialReasonCode = '',
  isOpen,
  onToggle,
}: {
  workspaceId: string;
  assignmentId: string | null | undefined;
  isDisputed: boolean;
  isRecorded?: boolean;
  locale: 'ar' | 'en';
  messages: Messages;
  openDispute?: OpenDisputeAction;
  initialOpen?: boolean;
  initialReasonCode?: DisputeReasonCode | '';
  isOpen?: boolean;
  onToggle?: () => void;
}) {
  const [internalOpen, setInternalOpen] = useState(initialOpen);
  const formOpen = isOpen !== undefined ? isOpen : internalOpen;
  const toggleForm = onToggle ?? (() => setInternalOpen((current) => !current));
  const [recorded, setRecorded] = useState(false);
  const [opened, setOpened] = useState(false);
  const showRecorded = isRecorded ?? recorded;

  if (!assignmentId || (!isDisputed && !opened && !openDispute)) return null;

  if (isDisputed || opened) {
    const href = `/workforce/check-ins?workspace=${encodeURIComponent(workspaceId)}`;
    return (
      <div className={styles.disputeEntry}>
        {showRecorded && (
          <p role="status" className={styles.disputeSuccess}>
            {messages['workforce.report.dispute.success']}
          </p>
        )}
        <Link href={href} className={styles.disputeStatus}>
          {messages['workforce.report.dispute.status']}
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.disputeEntry}>
      <Button
        variant="secondary"
        className={styles.rowAction}
        aria-expanded={formOpen}
        onClick={toggleForm}
      >
        {messages['workforce.report.dispute.action']}
      </Button>
      {formOpen && isOpen === undefined && (
        <WorkforceLedgerDisputeForm
          workspaceId={workspaceId}
          assignmentId={assignmentId}
          locale={locale}
          messages={messages}
          openDispute={openDispute}
          initialReasonCode={initialReasonCode}
          onClose={() => setInternalOpen(false)}
          onSuccess={(status) => {
            setInternalOpen(false);
            setOpened(true);
            setRecorded(status === 'ok');
          }}
        />
      )}
    </div>
  );
}
