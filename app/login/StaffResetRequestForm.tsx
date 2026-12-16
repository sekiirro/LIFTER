'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { ArrowLeft, MailCheck } from 'lucide-react';
import type { Messages } from '../../lib/i18n';
import type { Locale } from '../../lib/design/preferences';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { AuthAlertNotification } from '../../components/auth/AuthAlertNotification';
import { LabelInput } from '../../components/auth/LabelInput';
import { LoadingSubmitButton } from '../../components/auth/LoadingSubmitButton';
import { requestStaffReset } from './actions';
import styles from '../../components/auth/smoke-login.module.css';

export function StaffResetStatus({
  status,
  messages: m,
}: {
  status: 'ok' | 'invalidEmail';
  messages: Messages;
}) {
  return (
    <p className={styles.subtitle} role={status === 'ok' ? 'status' : 'alert'}>
      {status === 'ok' ? m['auth.staffResetConfirm'] : m['auth.invalidEmail']}
    </p>
  );
}

export function StaffResetRequestForm({
  locale,
  onBack,
}: {
  locale: Locale;
  onBack?: () => void;
}) {
  const { messages: m } = useLocaleMessages('en');
  const [result, action, pending] = useActionState(requestStaffReset, null);
  const [email, setEmail] = useState('');
  const [dismissed, setDismissed] = useState<typeof result>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const isSent = result?.status === 'ok';

  useEffect(() => {
    requestAnimationFrame(() => headingRef.current?.focus());
  }, [isSent]);

  const back = onBack && (
    <div className={styles.linkRow}>
      <button type="button" onClick={onBack} className={styles.linkButton}>
        <ArrowLeft
          data-icon-mirror=""
          size={16}
          aria-hidden="true"
          style={{ marginInlineEnd: 6 }}
        />
        {m['auth.backToSignIn']}
      </button>
    </div>
  );

  if (isSent) {
    return (
      <section aria-labelledby="staff-reset-title">
        <div className={styles.sentMark}>
          <MailCheck size={26} aria-hidden="true" />
        </div>
        <h1
          id="staff-reset-title"
          ref={headingRef}
          tabIndex={-1}
          className={styles.title}
        >
          {m['auth.checkEmailTitle']}
        </h1>
        <StaffResetStatus status="ok" messages={m} />
        <p className={styles.subtitle}>
          {m['auth.checkEmailSentTo']}{' '}
          <span className={styles.sentTo} dir="ltr">
            {email}
          </span>
        </p>
        <div className={styles.stack}>{back}</div>
      </section>
    );
  }

  const invalid = result?.status === 'invalidEmail' && dismissed !== result;
  const handleDismiss = () => {
    setDismissed(result);
    requestAnimationFrame(() => {
      const target =
        formRef.current?.querySelector<HTMLInputElement>(
          'input[name="email"]',
        ) ??
        formRef.current?.querySelector<HTMLButtonElement>(
          'button[type="submit"]',
        );
      target?.focus();
    });
  };

  return (
    <section aria-labelledby="staff-reset-title">
      <h1
        id="staff-reset-title"
        ref={headingRef}
        tabIndex={-1}
        className={styles.title}
      >
        {m['auth.staffResetTitle']}
      </h1>
      <p className={styles.subtitle}>{m['auth.staffResetHelp']}</p>
      <form ref={formRef} action={action} className={styles.stack}>
        <input type="hidden" name="locale" value={locale} />
        <LabelInput
          label={m['auth.email']}
          name="email"
          type="email"
          autoComplete="email"
          required
          ltrValue
          value={email}
          onValueChange={setEmail}
          invalid={invalid}
        />
        <LoadingSubmitButton
          status={pending ? 'pending' : 'idle'}
          pendingLabel={m['auth.sendingReset']}
        >
          {m['auth.requestReset']}
        </LoadingSubmitButton>
        {back}
        {invalid && (
          <AuthAlertNotification
            message={m['auth.invalidEmail']}
            closeLabel={m['auth.dismissAlert']}
            onClose={handleDismiss}
          />
        )}
      </form>
    </section>
  );
}
