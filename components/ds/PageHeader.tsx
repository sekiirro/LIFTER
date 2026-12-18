import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import styles from './PageHeader.module.css';

export function PageHeader({
  icon,
  title,
  titleId,
  titleLabel,
  titleTestId,
  subtitle,
  eyebrow,
  actions,
  className,
}: {
  icon: ReactNode;
  title: ReactNode;
  titleId?: string;
  titleLabel?: string;
  titleTestId?: string;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn(styles.root, className)} data-page-header>
      <div className={styles.identity}>
        <span className={styles.icon} aria-hidden="true" data-page-icon>
          {icon}
        </span>
        <div className={styles.copy}>
          {eyebrow && <div className={styles.eyebrow}>{eyebrow}</div>}
          <h1
            className={styles.title}
            id={titleId}
            aria-label={titleLabel}
            data-testid={titleTestId}
          >
            {title}
          </h1>
          {subtitle && <div className={styles.subtitle}>{subtitle}</div>}
        </div>
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
