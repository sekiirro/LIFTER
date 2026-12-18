'use client';

/* TP-PO-1 R6: signed-in password change (current + new + confirm). Errors are announced inline. */
import { useActionState, useEffect, useRef } from 'react';
import { Field } from '../../ui/Field';
import { Button } from '../../ui/Button';
import type { ChangePasswordResult } from '../../../lib/auth/change-password';
import type { TrainerSettingsCopy } from '../../../lib/trainer-portal/settings-copy';

export function ChangePasswordForm({
  action,
  copy,
}: {
  action: (
    previous: ChangePasswordResult | null,
    form: FormData,
  ) => Promise<ChangePasswordResult>;
  copy: TrainerSettingsCopy;
}) {
  const [result, submit, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (result?.status === 'ok') formRef.current?.reset();
  }, [result]);
  const status = result?.status;
  const message =
    status && status !== 'ok' ? copy.passwordErrors[status] : undefined;
  return (
    <form
      ref={formRef}
      action={submit}
      className="grid max-w-md gap-4"
      noValidate
    >
      <Field
        label={copy.currentPassword}
        error={status === 'wrong_password' ? message : undefined}
        inputProps={{
          name: 'current',
          type: 'password',
          autoComplete: 'current-password',
          required: true,
        }}
      />
      <Field
        label={copy.newPassword}
        hint={copy.passwordRule}
        error={
          status === 'weak_password' || status === 'same_password'
            ? message
            : undefined
        }
        inputProps={{
          name: 'password',
          type: 'password',
          autoComplete: 'new-password',
          required: true,
        }}
      />
      <Field
        label={copy.confirmPassword}
        error={status === 'mismatch' ? message : undefined}
        inputProps={{
          name: 'confirm',
          type: 'password',
          autoComplete: 'new-password',
          required: true,
        }}
      />
      <div role="status" aria-live="polite" className="text-footnote">
        {status === 'ok' ? (
          <span className="text-label">{copy.passwordChanged}</span>
        ) : status === 'rate_limited' || status === 'unavailable' ? (
          <span className="text-[var(--red,#d70015)]">{message}</span>
        ) : null}
      </div>
      <div>
        <Button
          type="submit"
          loading={pending}
          loadingLabel={copy.saving}
          disabled={pending}
        >
          {copy.changePassword}
        </Button>
      </div>
    </form>
  );
}
