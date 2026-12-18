'use client';

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useLocaleMessages } from '../../../lib/i18n/LocaleProvider';
import { AuthAlertNotification } from '../../../components/auth/AuthAlertNotification';
import { LabelInput } from '../../../components/auth/LabelInput';
import { LoadingSubmitButton } from '../../../components/auth/LoadingSubmitButton';
import { PasswordStrengthField } from '../../../components/auth/PasswordStrengthField';
import { verifyRecovery, setNewPassword } from './actions';
import styles from '../../../components/auth/smoke-login.module.css';

function StepHeading({
  title,
  subtitle,
  headingRef,
}: {
  title: string;
  subtitle: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
        {title}
      </h1>
      <p className={styles.subtitle}>{subtitle}</p>
    </>
  );
}

export function PasswordForm() {
  const { messages: m } = useLocaleMessages('en');
  const [result, action, pending] = useActionState(setNewPassword, null);
  const [dismissed, setDismissed] = useState<typeof result>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const failed = result && result.status !== 'ok' ? result : null;
  const alertVisible = failed !== null && dismissed !== failed;

  const handleDismiss = () => {
    setDismissed(failed);
    requestAnimationFrame(() => {
      const selector =
        failed?.status === 'mismatch'
          ? 'input[name="confirm"]'
          : 'input[name="password"]';
      const target =
        formRef.current?.querySelector<HTMLInputElement>(selector) ??
        formRef.current?.querySelector<HTMLButtonElement>(
          'button[type="submit"]',
        );
      target?.focus();
    });
  };

  return (
    <form ref={formRef} action={action} className={styles.stack}>
      <PasswordStrengthField
        messages={m}
        label={m['auth.newPassword']}
        name="password"
        invalid={alertVisible && failed?.status === 'weak_password'}
      />
      <LabelInput
        label={m['auth.confirmPassword']}
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        showLabel={m['auth.showPassword']}
        hideLabel={m['auth.hidePassword']}
        invalid={alertVisible && failed?.status === 'mismatch'}
      />
      <LoadingSubmitButton
        status={pending ? 'pending' : 'idle'}
        pendingLabel={m['auth.savingPassword']}
      >
        {m['auth.setPassword']}
      </LoadingSubmitButton>
      {alertVisible && failed && (
        <AuthAlertNotification
          message={
            m[
              `auth.${failed.status as 'weak_password' | 'mismatch' | 'unavailable'}`
            ]
          }
          closeLabel={m['auth.dismissAlert']}
          onClose={handleDismiss}
        />
      )}
    </form>
  );
}

export function RecoveryForm({
  tokenHash,
  isStaffFlow = false,
}: {
  tokenHash: string | null;
  isStaffFlow?: boolean;
}) {
  const { messages: m } = useLocaleMessages('en');
  const [result, action, pending] = useActionState(verifyRecovery, null);
  const [dismissedResult, setDismissedResult] = useState<typeof result>(null);
  const [missingDismissed, setMissingDismissed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const backLinkRef = useRef<HTMLAnchorElement | null>(null);
  const prevStep = useRef<string | null>(null);

  const step: 'password' | 'invalid' | 'verify' =
    result?.status === 'ok'
      ? 'password'
      : !tokenHash || result?.status === 'invalid_link'
        ? 'invalid'
        : 'verify';

  useEffect(() => {
    if (prevStep.current !== null && prevStep.current !== step) {
      requestAnimationFrame(() => headingRef.current?.focus());
    }
    prevStep.current = step;
  }, [step]);

  if (step === 'password') {
    return (
      <>
        <StepHeading
          headingRef={headingRef}
          title={m['auth.choosePasswordTitle']}
          subtitle={m['auth.recoveryPasswordSubtitle']}
        />
        <PasswordForm />
      </>
    );
  }

  if (step === 'invalid') {
    const isActionInvalid = result?.status === 'invalid_link';
    const alertVisible = isActionInvalid
      ? dismissedResult !== result
      : !missingDismissed;

    const handleDismiss = () => {
      if (isActionInvalid) setDismissedResult(result);
      else setMissingDismissed(true);
      requestAnimationFrame(() => backLinkRef.current?.focus());
    };

    return (
      <>
        <StepHeading
          headingRef={headingRef}
          title={m['auth.recoveryInvalidTitle']}
          subtitle={m['auth.recoveryInvalidSubtitle']}
        />
        <div className={styles.stack}>
          {alertVisible && (
            <AuthAlertNotification
              message={
                isStaffFlow
                  ? m['auth.staffInvalidLink']
                  : m['auth.invalid_link']
              }
              closeLabel={m['auth.dismissAlert']}
              onClose={handleDismiss}
            />
          )}
          <div className={styles.linkRow}>
            <a ref={backLinkRef} href="/login" className={styles.linkButton}>
              {m['auth.backToSignIn']}
            </a>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <StepHeading
        headingRef={headingRef}
        title={m['auth.recoveryVerifyTitle']}
        subtitle={m['auth.recoveryVerifySubtitle']}
      />
      <form action={action} className={styles.stack}>
        <input type="hidden" name="token_hash" value={tokenHash ?? ''} />
        <LoadingSubmitButton status={pending ? 'pending' : 'idle'}>
          {m['auth.continue']}
        </LoadingSubmitButton>
      </form>
    </>
  );
}
