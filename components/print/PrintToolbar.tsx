'use client';

import { ArrowLeft, Printer } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buttonVariants } from '../ds/Button';
import { cn } from '../../lib/utils';
import styles from './PrintFrame.module.css';

/**
 * Screen-only action bar of a print preview: Back, document identity, Print / Save as PDF.
 * Hidden in the printed output (PrintFrame.module.css). Print is always black on white; the
 * bar itself follows the app theme.
 */
export function PrintToolbar({
  title,
  subtitle,
  backLabel,
  printLabel,
  fallbackHref,
}: {
  title: string;
  subtitle: string;
  backLabel: string;
  printLabel: string;
  fallbackHref: string;
}) {
  const router = useRouter();
  return (
    <header className={styles.toolbar} data-print-toolbar>
      <div className={styles.toolbarInner}>
        <Link
          href={fallbackHref}
          prefetch={false}
          className={cn(
            buttonVariants({ variant: 'gray', size: 'lg' }),
            styles.back,
          )}
          onClick={(event) => {
            if (window.history.length > 1) {
              event.preventDefault();
              router.back();
            }
          }}
        >
          <ArrowLeft aria-hidden size={18} data-icon-mirror />
          <span>{backLabel}</span>
        </Link>
        <div className={styles.identity}>
          <p className={styles.identityTitle}>{title}</p>
          <p className={styles.identitySub}>{subtitle}</p>
        </div>
        <button
          type="button"
          className={cn(
            buttonVariants({ variant: 'filled', size: 'lg' }),
            styles.print,
          )}
          onClick={() => window.print()}
        >
          <Printer aria-hidden size={18} />
          <span>{printLabel}</span>
        </button>
      </div>
    </header>
  );
}
