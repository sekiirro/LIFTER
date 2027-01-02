'use client';

/** The shared Clients list behind a coach's own door: everybody in the gym, their own clients marked, and a way to reach each one. */
import { useMemo, type ComponentProps } from 'react';
import type { ClientDirectoryRow } from '../../../lib/client-directory/directory-v2';
import { displayName } from '../../../lib/client-directory/table-model';
import { ListPortContext, useListPort } from '../../clients-table/port';
import { Directory, FIRST_LOOK } from '../../po/clients/Directory';
import { useShellCopy } from '../../shell/wo/hooks';
import { Contact } from './Contact';
import { Package, soldFor } from './Package';
import { coachListPort } from './list-port';
import type { CoachRow } from './rows';
import { emptyGym } from './words';

/**
 * Open with the owner (W01, 2026-12-31): whether a coach's list keeps what each client waits for ("Check-in to review, 23h left").
 * `false` takes the column, its filter and its phone line away together.
 */
export const SHOWS_WAITING = true;
const WITHOUT = SHOWS_WAITING ? undefined : (['urgency'] as const);

/*
 * The owners' columns in the owners' places. Whose client it is takes fewer words than a coach's name and face, and what that leaves
 * (76) is exactly the call and Telegram at the row's end, so nothing before it stands anywhere else.
 */
const COACH_LOOK = {
  columns: FIRST_LOOK.columns.map((c) =>
    c.id === 'trainer' ? { ...c, width: c.width - 76 } : c,
  ),
};

const NARROWEST = { trainer: 64 };

const reach = (row: ClientDirectoryRow) => (
  <Contact
    name={displayName(row)}
    phone={(row as CoachRow).phone}
    telegram={row.telegramUsername}
  />
);

const pack = (row: ClientDirectoryRow) => <Package row={row} />;
const sold = (row: ClientDirectoryRow, locale: 'ar' | 'en') =>
  soldFor(row as CoachRow, locale);

type List = Pick<
  ComponentProps<typeof Directory>,
  'address' | 'start' | 'options' | 'preferences'
> & { ws: { id: string; name: string } };

/** Never on the owners' port: without a coach's own the page fails instead of asking through somebody else's door. */
export function CoachList(list: List) {
  const { own } = useListPort(),
    { locale } = useShellCopy();
  if (!own) throw new Error('The coach’s Clients list needs its own port.');
  return (
    <Directory
      {...list}
      firstLook={COACH_LOOK}
      narrowest={NARROWEST}
      aside={reach}
      pack={pack}
      sold={sold}
      without={WITHOUT}
      emptyBody={emptyGym(locale === 'ar' ? 'ar' : 'en')}
    />
  );
}
export function CoachDirectory({ me, ...list }: List & { me: string }) {
  const { locale } = useShellCopy(),
    { start } = list,
    ws = list.ws.id;
  const port = useMemo(
    () => coachListPort(ws, me, locale === 'ar' ? 'ar' : 'en', start),
    [locale, me, start, ws],
  );
  return (
    <ListPortContext value={port}>
      <CoachList {...list} />
    </ListPortContext>
  );
}
