'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import { signOut } from '../../app/(app)/actions';
import { depart } from '../../lib/device/here';
import { forgetKept } from '../../lib/device/kept';
import { Alert } from '../ui/Alert';
import { Button, type ButtonProps } from '../ui/Button';
import { useSignOutQuestion } from './useSignOutQuestion';
import { clearAllPaletteRecents } from '../shell/wo/palette-recents';

const CLIENT_NOTES_PENDING_PREFIX = 'lifter-client-notes-pending-create:v1:';

export const clearPendingClientNotes = () => {
  try {
    const keys = Array.from({ length: window.sessionStorage.length }, (_, i) =>
      window.sessionStorage.key(i),
    );
    for (const key of keys) {
      if (key?.startsWith(CLIENT_NOTES_PENDING_PREFIX))
        window.sessionStorage.removeItem(key);
    }
  } catch {
    // Signing out must continue even when browser storage is unavailable.
  }
  void forgetKept();
  depart();
};

/** The steps of signing out, one and the same for every button that does it. */
export function useSignOut() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const { ask, question } = useSignOutQuestion();

  const go = () =>
    startTransition(async () => {
      try {
        if (!(await signOut())) {
          setFailed(true);
          return;
        }
        clearPendingClientNotes();
        clearAllPaletteRecents();
        router.replace('/login');
      } catch {
        // Keep the pending note recovery when sign-out cannot be confirmed.
        setFailed(true);
      }
    });
  const leave = () => {
    if (pending) return;
    setFailed(false);
    ask(go);
  };
  return { leave, pending, failed, question };
}

export function SignOutForm({
  label,
  failureLabel,
  pendingLabel,
  variant,
  iconOnly = false,
  showIcon = false,
  className,
  preview = false,
}: {
  label: string;
  failureLabel: string;
  pendingLabel: string;
  variant?: ButtonProps['variant'];
  iconOnly?: boolean;
  showIcon?: boolean;
  className?: string;
  /** Render the real control in a sample without submitting or signing out. */
  preview?: boolean;
}) {
  const { leave, pending, failed, question } = useSignOut();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (preview) return;
    leave();
  };

  return (
    <form onSubmit={submit}>
      {failed && <Alert tone="error" title={failureLabel} />}
      <Button
        type="submit"
        variant={variant}
        disabled={pending || preview}
        loading={pending}
        loadingLabel={pendingLabel}
        className={className}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
      >
        {iconOnly || showIcon ? (
          <>
            <LogOut size={17} strokeWidth={1.9} aria-hidden />
            <span className={iconOnly ? 'sr-only' : undefined}>{label}</span>
          </>
        ) : (
          label
        )}
      </Button>
      {question}
    </form>
  );
}
