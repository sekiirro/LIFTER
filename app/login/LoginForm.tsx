'use client';

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { AuthAlertNotification } from '../../components/auth/AuthAlertNotification';
import { LabelInput } from '../../components/auth/LabelInput';
import { LoadingSubmitButton } from '../../components/auth/LoadingSubmitButton';
import { signIn } from './actions';
import styles from '../../components/auth/smoke-login.module.css';

export function LoginForm({
  next,
  onForgotPassword,
  forgotButtonRef,
}: {
  next: string;
  onForgotPassword: () => void;
  forgotButtonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { messages: m } = useLocaleMessages('en');
  const [result, action, pending] = useActionState(signIn, null);
  const [dismissed, setDismissed] = useState<typeof result>(null);
  const [settled, setSettled] = useState<typeof result>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const failed = result && result.status !== 'ok' ? result : null;
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setSettled(failed), 1400);
    return () => clearTimeout(timer);
  }, [failed]);

  const alertVisible = failed !== null && dismissed !== failed;
  const status = pending
    ? 'pending'
    : failed && settled !== failed
      ? 'error'
      : 'idle';

  const handleDismiss = () => {
    setDismissed(failed);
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
    <form
      ref={formRef}
      action={action}
      className={styles.stack}
      noValidate={false}
    >
      <input type="hidden" name="next" value={next} />

      <LabelInput
        label={m['auth.email']}
        name="email"
        type="email"
        autoComplete="email"
        required
        ltrValue
        invalid={alertVisible && failed?.status === 'invalid_credentials'}
      />
      <LabelInput
        label={m['auth.password']}
        name="password"
        type="password"
        autoComplete="current-password"
        required
        showLabel={m['auth.showPassword']}
        hideLabel={m['auth.hidePassword']}
        invalid={alertVisible && failed?.status === 'invalid_credentials'}
      />

      <LoadingSubmitButton
        status={status}
        pendingLabel={m['auth.signingIn']}
        errorLabel={m['auth.tryAgain']}
      >
        {m['auth.signIn']}
      </LoadingSubmitButton>

      <div className={styles.linkRow}>
        <button
          ref={forgotButtonRef}
          type="button"
          onClick={onForgotPassword}
          className={styles.linkButton}
        >
          {m['auth.forgotPassword']}
        </button>
      </div>

      {alertVisible && failed && (
        <AuthAlertNotification
          message={
            m[
              `auth.${failed.status as 'invalid_credentials' | 'workspace_suspended' | 'unavailable'}`
            ]
          }
          closeLabel={m['auth.dismissAlert']}
          onClose={handleDismiss}
        />
      )}
    </form>
  );
}
