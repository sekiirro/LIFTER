'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { beforeSignOut, type Standing } from '../../lib/device/here';
import { AlertDialog } from '../ui/AlertDialog';

export const SIGN_OUT_WORDS = {
  en: {
    lost: {
      title: 'Sign out without saving?',
      body: 'What you have not saved will be lost.',
    },
    kept: {
      title: 'Sign out?',
      body: 'Your unsaved changes wait for you on this device. Only you can open them.',
    },
    stay: 'Stay',
    out: 'Sign out',
  },
  ar: {
    lost: {
      title: 'تسجّل خروج من غير ما تحفظ؟',
      body: 'اللي لسه ما اتحفظش هيضيع.',
    },
    kept: {
      title: 'تسجّل خروج؟',
      body: 'تعديلاتك اللي ما اتحفظتش هتستناك على الجهاز ده، ومحدش غيرك يقدر يفتحها.',
    },
    stay: 'خليني هنا',
    out: 'تسجيل الخروج',
  },
} as const;

/**
 * Every way out asks through this. Nothing unsaved: it goes on at once. Put `question` where it stays mounted while a
 * menu closes.
 */
export function useSignOutQuestion(): {
  ask: (go: () => void) => void;
  question: ReactNode;
} {
  const [asked, setAsked] = useState<{
    standing: Exclude<Standing, null>;
    go: () => void;
  } | null>(null);
  const [last, setLast] = useState<Exclude<Standing, null> | null>(null);
  const ask = useCallback((go: () => void) => {
    void beforeSignOut().then((standing) => {
      if (!standing) return go();
      setLast(standing);
      setAsked({ standing, go });
    });
  }, []);
  const locale =
    typeof document !== 'undefined' && document.documentElement.lang === 'ar'
      ? 'ar'
      : 'en';
  const words = SIGN_OUT_WORDS[locale];
  return {
    ask,
    // It keeps its words while it closes.
    question: last && (
      <AlertDialog
        open={asked !== null}
        onOpenChange={(open) => !open && setAsked(null)}
        title={words[last].title}
        description={words[last].body}
        cancelLabel={words.stay}
        confirmLabel={words.out}
        destructive={last === 'lost'}
        onConfirm={() => {
          const go = asked?.go;
          setAsked(null);
          go?.();
        }}
      />
    ),
  };
}
