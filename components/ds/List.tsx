import type { ElementType, HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** Grouped list: one solid containment surface; rows separated by inset hairlines (not cards, not dividers between sections). */
export function ListGroup({
  header,
  footer,
  children,
  className,
  as: Tag = 'ul',
}: {
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: ElementType;
}) {
  const isNativeList = Tag === 'ul' || Tag === 'ol';
  return (
    <section className={cn('flex flex-col gap-1.5', className)}>
      {header ? <SectionHeader title={header} /> : null}
      <Tag
        role={isNativeList ? undefined : 'list'}
        className="m-0 list-none overflow-hidden rounded-xl bg-grouped-secondary p-0 continuous"
      >
        {children}
      </Tag>
      {footer ? (
        <p className="px-4 text-footnote text-label-secondary">{footer}</p>
      ) : null}
    </section>
  );
}

export function ListRow({
  title,
  detail,
  start,
  end,
  as: Tag = 'div',
  className,
  ...props
}: {
  title: ReactNode;
  detail?: ReactNode;
  start?: ReactNode;
  end?: ReactNode;
  as?: ElementType;
  className?: string;
} & Omit<HTMLAttributes<HTMLElement>, 'title'> & {
    href?: string;
    type?: 'button' | 'submit' | 'reset';
  }) {
  const interactive = Tag !== 'div';
  const rowContent = (
    <>
      {start}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body text-label">{title}</span>
        {detail ? (
          <span className="block truncate text-footnote text-label-secondary">
            {detail}
          </span>
        ) : null}
      </span>
      {end}
    </>
  );
  return (
    <li className="relative after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:ms-4 after:h-px after:bg-separator last:after:hidden">
      <Tag
        type={Tag === 'button' ? (props.type ?? 'button') : undefined}
        className={cn(
          'flex min-h-[var(--row-min)] w-full items-center gap-3 px-4 py-2 text-start',
          interactive &&
            'ds-press cursor-pointer transition-colors hover:bg-fill-quaternary active:bg-fill-tertiary focus-visible:outline-offset-[-2px]',
          className,
        )}
        {...props}
      >
        {rowContent}
      </Tag>
    </li>
  );
}

export function SectionHeader({
  title,
  action,
  level = 2,
  className,
}: {
  title: ReactNode;
  action?: ReactNode;
  level?: 2 | 3 | 4;
  className?: string;
}) {
  const Heading = `h${level}` as 'h2' | 'h3' | 'h4';
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-3 px-4',
        className,
      )}
    >
      <Heading className="text-subheadline font-semibold text-label-secondary">
        {title}
      </Heading>
      {action}
    </div>
  );
}
