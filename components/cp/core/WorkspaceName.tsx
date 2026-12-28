'use client';

/* The name at the top of the client's app: their workspace's, in the language of the page. LIFTER only when there is none. */
import { createContext, use, type ReactNode } from 'react';
import {
  nameToShow,
  type WorkspaceNames,
} from '../../../lib/client-portal/workspace-name';
import type { Locale } from '../../../lib/design/preferences';
import { BrandMark } from './BrandMark';
import styles from './WorkspaceName.module.css';

const Names = createContext<WorkspaceNames | null>(null);

export const WorkspaceNamesProvider = ({
  names,
  children,
}: {
  names: WorkspaceNames | null;
  children: ReactNode;
}) => <Names value={names}>{children}</Names>;

const useOwn = (locale: Locale, name?: string) => {
  const names = use(Names);
  return name?.trim() || nameToShow(names, locale);
};

/** Its first letter in the badge, as in the preview; LIFTER's own mark only with LIFTER's name. */
export function WorkspaceMark({
  locale,
  name,
  className,
}: {
  locale: Locale;
  name?: string;
  className?: string;
}) {
  const own = useOwn(locale, name);
  return own ? (
    <span className={`${className ?? ''} ${styles.letter}`} aria-hidden>
      {[...own][0]}
    </span>
  ) : (
    <BrandMark className={className} />
  );
}

/** `name`: said by the page itself, as in a preview. */
export function WorkspaceName({
  locale,
  name,
  className,
}: {
  locale: Locale;
  name?: string;
  className?: string;
}) {
  const own = useOwn(locale, name);
  return (
    <span
      className={`${className ?? ''} ${own ? styles.own : ''}`}
      title={own ?? undefined}
      dir="auto" /* the name's own direction, so a long one is cut at its end */
    >
      {own ?? 'LIFTER'}
    </span>
  );
}
