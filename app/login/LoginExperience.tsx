'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { LoginForm } from './LoginForm';
import { StaffResetRequestForm } from './StaffResetRequestForm';
import styles from '../../components/auth/smoke-login.module.css';

export function LoginExperience({ next }: { next: string }) {
  const { messages: m, locale } = useLocaleMessages('en');
  const [view, setView] = useState<'signIn' | 'forgot'>('signIn');
  const reduce = useReducedMotion();
  const forgotButtonRef = useRef<HTMLButtonElement | null>(null);
  const restoreForgotFocus = useRef(false);

  useEffect(() => {
    if (view === 'signIn' && restoreForgotFocus.current) {
      restoreForgotFocus.current = false;
      requestAnimationFrame(() => forgotButtonRef.current?.focus());
    }
  }, [view]);

  return (
    <motion.div
      key={view}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0.1 : 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      {view === 'signIn' ? (
        <>
          <h1 className={styles.title}>{m['auth.signInTitle']}</h1>
          <p className={styles.subtitle}>{m['auth.signInSubtitle']}</p>
          <LoginForm
            next={next}
            forgotButtonRef={forgotButtonRef}
            onForgotPassword={() => setView('forgot')}
          />
        </>
      ) : (
        <StaffResetRequestForm
          locale={locale}
          onBack={() => {
            restoreForgotFocus.current = true;
            setView('signIn');
          }}
        />
      )}
    </motion.div>
  );
}
