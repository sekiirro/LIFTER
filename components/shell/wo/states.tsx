'use client';

/**
 * Not found, not open to this account, did not load (ERR-01, ERR-02): one approved view for every role
 * (components/system-states). These names stay for the pages that use them.
 */
import type { ReactNode } from 'react';
import { FailedPage, LostPage } from '../../system-states/live';
import { NothingYet, StateView } from '../../system-states/StateView';
import { stateWords } from '../../system-states/words';
import { useShellCopy } from './hooks';

export function GhostNotFound({
  fullScreen = false,
  empty,
}: {
  fullScreen?: boolean;
  empty?: { title: string; description: string };
}): ReactNode {
  return empty ? (
    <NothingYet title={empty.title} body={empty.description} />
  ) : (
    <LostPage alone={fullScreen} />
  );
}

export function PermissionDenied({
  title,
  body,
  links,
}: {
  /** The page's own sentence; without it the general one. */
  title?: string;
  body?: string;
  /** The page's own next steps, the first one being the main one. Without them: Home. */
  links?: readonly { href: string; label: string }[];
}) {
  const { locale } = useShellCopy();
  const { closed } = stateWords[locale];
  const [first, second] = links ?? [];
  return (
    <StateView
      kind="denied"
      said={{
        title: title ?? closed.title,
        body: body ?? closed.body,
        act: first?.label ?? closed.act,
        other: second?.label ?? null,
      }}
      actHref={first?.href ?? '/'}
      otherHref={second?.href}
    />
  );
}

export function FetchError({
  retry,
  fullScreen = false,
  title,
}: {
  retry: () => void;
  fullScreen?: boolean;
  title?: string;
}) {
  return <FailedPage retry={retry} alone={fullScreen} title={title} />;
}
