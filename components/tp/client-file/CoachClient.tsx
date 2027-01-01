'use client';

/** One client on their real records, for a coach of their gym: the shared file on T02-B's port (coach-file-port.ts). */
import { useMemo } from 'react';
import type { CoachClient as CoachFile } from '../../../lib/client-file/coach';
import { ClientFile, type Opened } from '../../po/clients/ClientFile';
import type { Client } from '../../po/clients/model';
import type { Port } from '../../po/clients/port';
import { useChosenPlace, useSkipped } from '../clients/chosen';
import { TpRecordVisit } from '../clients/TpRecordVisit';
import { coachFilePort } from './coach-file-port';
import { CoachContact, coachPowers } from './parts';

/* What the page holds came from the coach's own reads, so that is what it hands back. */
const portOf = (ws: string, id: string) => {
  const make = coachFilePort(ws, id);
  return (now: () => Client): Port => ({
    ...make(now as () => CoachFile),
    ...coachPowers,
  });
};

export function CoachClient(
  opened: Omit<Opened, 'first'> & { first: CoachFile },
) {
  const { ws, id, name, me } = opened.first,
    place = useChosenPlace(opened.list, id, opened.place);
  return (
    <>
      <TpRecordVisit userId={me} workspaceId={ws} clientId={id} name={name} />
      <ClientFile
        {...opened}
        place={place}
        news={useSkipped()}
        make={useMemo(() => portOf(ws, id), [ws, id])}
        contact={<CoachContact c={opened.first} />}
      />
    </>
  );
}
