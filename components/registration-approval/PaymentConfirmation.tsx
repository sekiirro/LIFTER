'use client';

import { useState, type ReactNode } from 'react';
import type { Messages } from '../../lib/i18n';
import { ActionButton } from '../client-record/ActionButton';
import { Bidi } from '../ui/Bidi';
import type { Locale } from '../../lib/design/preferences';
import { formatMinorUnits } from '../../lib/packages/money';
import { ConfirmCheckbox } from './ConfirmCheckbox';

/*
 * Payment confirmation: amount + explicit "received outside LIFTER" confirmation (C06 checkbox) + C41 submit.
 * Contract unchanged: onConfirm(confirmed, requestKey) fires on submit; the checkbox gates the button.
 */
export function PaymentConfirmation({
  amountMinor,
  currency,
  requestKey,
  onConfirm,
  submitLabel,
  pending = false,
  messages,
  locale = 'en',
  westernDigits = false,
  tone = 'filled',
  showAmount = true,
  secondary,
}: {
  amountMinor: string;
  currency: string;
  requestKey: string;
  onConfirm: (confirmed: boolean, requestKey: string) => void;
  submitLabel?: string;
  pending?: boolean;
  messages: Messages;
  locale?: Locale;
  westernDigits?: boolean;
  tone?: 'filled' | 'gray';
  /** The review already shows the amount above; hide the repeat there. */
  showAmount?: boolean;
  /** Optional secondary action (e.g. Reject) placed beside the submit. */
  secondary?: ReactNode;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const label = submitLabel ?? messages['registrationApproval.submit'];
  return (
    <div className="grid gap-3" data-confirmation-required="true">
      <p
        className={`m-0 text-subheadline text-label-secondary${showAmount ? '' : ' sr-only'}`}
      >
        {messages['registrationApproval.amount']}:{' '}
        <span className="font-semibold text-label tabular-nums">
          <Bidi>
            {formatMinorUnits(amountMinor, currency, locale, westernDigits)}
          </Bidi>
        </span>
      </p>
      <ConfirmCheckbox
        checked={confirmed}
        onChange={setConfirmed}
        label={messages['registrationApproval.confirmPayment']}
        disabled={pending}
      />
      <p aria-live="polite" className="sr-only">
        {pending ? messages['registrationApproval.pendingAction'] : ''}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton
          tone={tone}
          disabled={!confirmed}
          status={pending ? 'pending' : 'idle'}
          pendingLabel={messages['registrationApproval.pendingAction']}
          onClick={() => onConfirm(confirmed, requestKey)}
        >
          {label}
        </ActionButton>
        {secondary}
      </div>
    </div>
  );
}
