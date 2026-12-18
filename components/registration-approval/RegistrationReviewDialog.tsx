'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import styles from './RegistrationReviewDialog.module.css';

export function RegistrationReviewDialog({
  title,
  locale,
  children,
}: {
  title: string;
  locale: Locale;
  children: ReactNode;
}) {
  const router = useRouter();
  const messages = getMessages(locale);
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) router.back();
      }}
      title={title}
      closeLabel={messages['auth.close']}
      className={styles.content}
      bodyClassName={styles.body}
      mobileBottom
    >
      {children}
    </ResponsiveDialog>
  );
}
