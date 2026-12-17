import type { CSSProperties } from 'react';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '../icons/Icon';
import { Button } from './Button';
import styles from './States.module.css';

export function Skeleton({
  shape = 'text',
  lines = 3,
}: {
  shape?: 'text' | 'circle' | 'card';
  lines?: number;
}) {
  return (
    <div aria-hidden="true" className={styles.skeletonGroup}>
      {Array.from(
        { length: shape === 'text' ? Math.max(1, Math.floor(lines)) : 1 },
        (_, index) => (
          <span
            key={index}
            className={[styles.skeleton, styles[shape]].join(' ')}
            style={
              {
                '--skeleton-width':
                  shape === 'text' && index === lines - 1 ? '70%' : '100%',
              } as CSSProperties
            }
          />
        ),
      )}
    </div>
  );
}

type StateProps = {
  title: string;
  description?: string;
  headingLevel?: 'h2' | 'h3';
  align?: 'center' | 'start';
};
function State({
  title,
  description,
  icon,
  children,
  alert = false,
  headingLevel = 'h3',
  align = 'center',
}: StateProps & {
  icon: IconName;
  children?: React.ReactNode;
  alert?: boolean;
}) {
  const Heading = headingLevel;
  return (
    <div
      className={[styles.state, align === 'start' && styles.stateStart]
        .filter(Boolean)
        .join(' ')}
      role={alert ? 'alert' : undefined}
    >
      <span className={styles.stateIcon}>
        <Icon name={icon} />
        <span className={styles.stateDot} aria-hidden="true" />
      </span>
      <Heading className="m-0 text-title-3 text-label">{title}</Heading>
      {description && <p>{description}</p>}
      {children}
    </div>
  );
}
export function EmptyState({
  actionLabel,
  onAction,
  children,
  ...props
}: StateProps & {
  children?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <State {...props} icon="inbox">
      {children}
      {actionLabel && onAction ? (
        <Button variant="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </State>
  );
}
export function NoResults(props: StateProps) {
  return <State {...props} icon="search" />;
}
export function ErrorState({
  onRetry,
  retryLabel,
  ...props
}: StateProps & { onRetry: () => void; retryLabel: string }) {
  return (
    <State {...props} icon="x-circle" alert>
      <Button variant="secondary" onClick={onRetry} data-testid="retry-button">
        {retryLabel}
      </Button>
    </State>
  );
}
