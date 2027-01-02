'use client';

/** What the shared client file leaves out for a coach and what it adds, for the portal and for the sample. */
import type { Client } from '../../po/clients/model';
import type { Port } from '../../po/clients/port';
import { Contact } from '../clients/Contact';

/** What the shared file leaves out for a coach, and what it adds. */
export const coachPowers = {
  /* A registration is decided on a page closed to coaches. */
  approves: false,
  /* Whoever answers a check-in first has answered it; the database takes no second word from a coach. */
  confirms: false,
  authors: true,
} as const satisfies Partial<Port>;

export function CoachContact({
  c,
}: {
  c: Pick<Client, 'name' | 'phone' | 'telegram' | 'username' | 'twins'>;
}) {
  return (
    <div className="tpc-head">
      <Contact name={c.name} phone={c.phone} telegram={c.telegram} head />
      {/* Another client has the same name: which of them this is stays in sight. */}
      {c.twins.length > 0 && c.username && (
        <bdi dir="ltr" className="tpc-id">
          @{c.username}
        </bdi>
      )}
    </div>
  );
}
