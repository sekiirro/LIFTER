'use client';

import { LogOut } from 'lucide-react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useContext, useTransition } from 'react';
import { signOut } from '../../../app/(app)/actions';
import { clearPendingClientNotes } from '../../auth/SignOutForm';
import { clearAllPaletteRecents } from '../../shell/wo/palette-recents';
import styles from './QuestionnaireHeader.module.css';

export function QuestionnaireSignOut({
  label,
  inert = false,
}: {
  label: string;
  /** In a preview the button is there to be seen; the staff session must stay. */
  inert?: boolean;
}) {
  const router = useContext(AppRouterContext);
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      className={styles.signOutBtn}
      aria-label={label}
      disabled={pending}
      aria-disabled={inert || undefined}
      onClick={() => {
        if (inert) return;
        startTransition(async () => {
          clearPendingClientNotes();
          clearAllPaletteRecents();
          await signOut();
          router?.push('/login');
        });
      }}
    >
      <LogOut size={16} aria-hidden />
      <span className={styles.signOutText}>{label}</span>
    </button>
  );
}
