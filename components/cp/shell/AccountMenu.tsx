'use client';

import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import {
  ClipboardList,
  CreditCard,
  Keyboard,
  LogOut,
  Settings,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { signOut } from '../../../app/(app)/actions';
import { clearPendingClientNotes } from '../../auth/SignOutForm';
import { useSignOutQuestion } from '../../auth/useSignOutQuestion';
import { clearAllPaletteRecents } from '../../shell/wo/palette-recents';
import { NewsCount, NewsEntry } from '../../releases/whats-new/Entry';
import { spring } from '../core/motion';
import styles from './ClientShell.module.css';

export type AccountMenuLabels = {
  account: string;
  forms: string;
  subscription: string;
  settings: string;
  tour: string;
  shortcuts: string;
  signOut: string;
  signingOut: string;
  signOutFailed: string;
};

/**
 * Account disclosure (not an ARIA menu: plain links + one button, so normal
 * Tab order works). Escape / outside click close it and return focus.
 * Sign-out mirrors SignOutForm exactly (same action, same storage cleanup).
 */
export function AccountMenu({
  labels,
  shellTools = false,
}: {
  labels: AccountMenuLabels;
  /** Tour + shortcuts items: only where ClientShell mounts their handlers. */
  shellTools?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const { ask, question } = useSignOutQuestion();
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const doSignOut = () => {
    if (pending) return;
    setFailed(false);
    ask(go);
  };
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
        setFailed(true);
      }
    });

  const close = () => setOpen(false);
  return (
    <div ref={root} className={styles.account}>
      {question}
      <button
        ref={trigger}
        type="button"
        className={`${styles.iconButton} cp-press`}
        aria-expanded={open}
        aria-controls={id}
        aria-label={labels.account}
        data-tour="account"
        onClick={() => setOpen((value) => !value)}
      >
        <UserRound size={20} strokeWidth={1.9} aria-hidden />
        <NewsCount className="wn-on-corner" />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            id={id}
            className={styles.menu}
            initial={{ opacity: 0, scale: 0.96, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
            transition={spring.snappy}
          >
            <ul className={styles.menuList}>
              <li>
                <NewsEntry
                  className={styles.menuItem}
                  onOpen={close}
                  from={() => trigger.current}
                />
              </li>
              <li>
                <Link
                  href="/my-forms"
                  className={styles.menuItem}
                  onClick={close}
                >
                  <ClipboardList size={18} aria-hidden />
                  {labels.forms}
                </Link>
              </li>
              <li>
                <Link
                  href="/subscription"
                  className={styles.menuItem}
                  onClick={close}
                >
                  <CreditCard size={18} aria-hidden />
                  {labels.subscription}
                </Link>
              </li>
              <li>
                <Link
                  href="/account/settings"
                  className={styles.menuItem}
                  onClick={close}
                >
                  <Settings size={18} aria-hidden />
                  {labels.settings}
                </Link>
              </li>
              {shellTools ? (
                <>
                  <li>
                    <button
                      type="button"
                      className={styles.menuItem}
                      onClick={() => {
                        close();
                        window.dispatchEvent(new CustomEvent('cp:tour'));
                      }}
                    >
                      <Sparkles size={18} aria-hidden />
                      {labels.tour}
                    </button>
                  </li>
                  <li className={styles.kbdOnly}>
                    <button
                      type="button"
                      className={styles.menuItem}
                      onClick={() => {
                        close();
                        window.dispatchEvent(new CustomEvent('cp:shortcuts'));
                      }}
                    >
                      <Keyboard size={18} aria-hidden />
                      {labels.shortcuts}
                    </button>
                  </li>
                </>
              ) : null}
              <li className={styles.menuSep} aria-hidden />
              <li>
                <button
                  type="button"
                  className={styles.menuItem}
                  data-tone="danger"
                  onClick={doSignOut}
                  disabled={pending}
                  aria-busy={pending || undefined}
                >
                  <LogOut size={18} aria-hidden />
                  {pending ? labels.signingOut : labels.signOut}
                </button>
              </li>
            </ul>
            {failed ? (
              <p role="alert" className={styles.menuError}>
                {labels.signOutFailed}
              </p>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
