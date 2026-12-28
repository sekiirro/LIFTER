'use client';

/** The page on the real records of one workspace. */
import { useMemo } from 'react';
import {
  createPackageAction,
  levelNamesAction,
  packageDaysAction,
  publishPackageAction,
  readPackagesAction,
  sellPackageAction,
} from '../../../../app/(app)/po-packages';
import { PricingSkeleton } from '../../../packages/PricingSkeleton';
import { useShellCopy } from '../../../shell/wo/hooks';
import { useDeckContext } from '../../deck/context';
import type { Shop } from './model';
import { Bones, Frame, Packages, Unread } from './Packages';
import type { Port } from './port';

export function LivePackages({
  ws,
  first,
}: {
  ws: string;
  first: Shop | null;
}) {
  const { locale } = useShellCopy();
  const port = useMemo(
    (): Port => ({
      read: () => readPackagesAction(ws),
      publish: (offer, seen, terms) =>
        publishPackageAction(ws, offer, seen, terms),
      create: (place, terms) => createPackageAction(ws, place, terms),
      sale: (offer, seen, on) => sellPackageAction(ws, offer, seen, on),
      days: (market, period) => packageDaysAction(ws, market, period),
      levels: (names) => levelNamesAction(ws, names),
      who: (p) =>
        p.is === 'link'
          ? null
          : `/${p.is === 'waiting' ? 'registration-approvals' : 'clients'}/${p.id}?workspace=${ws}`,
    }),
    [ws],
  );
  return first ? (
    <Packages locale={locale} first={first} port={port} />
  ) : (
    <Frame locale={locale}>
      <Unread />
    </Frame>
  );
}
/** Shown before it is known whose page it is: the shell around it tells. */
export function LoadingPackages() {
  const { locale, s } = useShellCopy();
  if (!useDeckContext()) return <PricingSkeleton label={s.loadingPage} />;
  return (
    <Frame locale={locale}>
      <Bones />
    </Frame>
  );
}
