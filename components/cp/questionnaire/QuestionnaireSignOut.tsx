'use client';

import { LogOut } from 'lucide-react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useContext, useState, useTransition } from 'react';
import { signOut } from '../../../app/(app)/actions';
import { clearPendingClientNotes } from '../../auth/SignOutForm';
import { useSignOutQuestion } from '../../auth/useSignOutQuestion';
import { clearAllPaletteRecents } from '../../shell/wo/palette-recents';
import styles from './QuestionnaireHeader.module.css';

export function QuestionnaireSignOut({
  label,
  failureLabel,
  inert = false,
}: {
  label: string;
  failureLabel: string;
  /** In a preview the button is there to be seen; the staff session must stay. */
  inert?: boolean;
}) {
  const router = useContext(AppRouterContext);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const { ask, question } = useSignOutQuestion();
  const go = () =>
    startTransition(async () => {
      // What is kept goes only after the sign-out: one that fails takes nothing away, and the page stays.
      if (!(await signOut().catch(() => false))) return setFailed(true);
      clearPendingClientNotes();
      clearAllPaletteRecents();
      router?.push('/login');
    });

  return (
    <>
      <button
        type="button"
        className={styles.signOutBtn}
        aria-label={label}
        disabled={pending}
        aria-disabled={inert || undefined}
        onClick={() => {
          if (inert) return;
          setFailed(false);
          ask(go);
        }}
      >
        <LogOut size={16} aria-hidden />
        <span className={styles.signOutText}>{label}</span>
      </button>
      {failed ? (
        <p role="alert" className={styles.signOutFailed}>
          {failureLabel}
        </p>
      ) : null}
      {question}
    </>
  );
}
