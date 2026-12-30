'use client';

/** Adding people to one gym from its list of clients, for both owners. Everything is asked of the server when it is needed:
    nothing of this is read with the page. */
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addPeopleAction,
  inUseAction,
  openAddAction,
} from '../../app/(app)/clients/add/actions';
import type { AddFirst, Added, Adding } from '../../lib/client-accounts/add';
import { useDeckPage } from '../po/deck/context';
import { AddGate } from './add/AddGate';
import type { Many } from './add/SheetTab';
import { latin, usernameFor, type Person } from './model';
import type { Answer, Port } from './store';

const NOBODY: AddFirst['countries'] = [];
const sent = (
  p: Person,
): Pick<
  Adding,
  | 'name'
  | 'country'
  | 'phone'
  | 'email'
  | 'birth'
  | 'telegram'
  | 'username'
  | 'password'
> => ({
  name: p.name.trim(),
  country: p.country,
  phone: latin(p.phone).trim(),
  email: p.email.trim(),
  birth: p.birth,
  telegram: p.telegram,
  username: usernameFor(p),
  password: p.password,
});
const asked = (p: Person) => ({
  country: p.country,
  phone: latin(p.phone).trim(),
  email: p.email.trim(),
  username: p.username,
});
const answer = (a: Added | undefined): Answer =>
  !a || a.status === 'unsure'
    ? { status: 'lost' }
    : a.status === 'in'
      ? a.kept
        ? { status: 'ok', id: a.id, username: a.username }
        : { status: 'earlier' }
      : a;

export function AddHere({
  ws,
  children,
}: {
  ws: string | null;
  children: ReactNode;
}) {
  const page = useDeckPage();
  const router = useRouter();
  const [came, setCame] = useState(0);
  const [read, setRead] = useState<{
    ws: string;
    got: AddFirst | 'denied' | null;
  } | null>(null);
  const reading = useRef<{ ws: string; at: number } | null>(null);
  const { guard } = page;
  /** What is on sale, when somebody comes near the button; again when it is older than five minutes. */
  const open = useCallback(
    (again = false) => {
      if (!ws) return;
      const r = reading.current;
      if (!again && r?.ws === ws && Date.now() - r.at < 300_000) return;
      const mine = { ws, at: Date.now() };
      reading.current = mine;
      void openAddAction(ws)
        .catch(() => null)
        .then((got) => {
          if (reading.current !== mine) return;
          if (!got || got === 'denied') reading.current = null;
          setRead((was) =>
            /* What was read before still stands when it can't be read again. */
            !got && was?.ws === ws && was.got && was.got !== 'denied'
              ? was
              : { ws, got },
          );
        });
    },
    [ws],
  );
  const onOpen = useCallback(() => open(), [open]);
  const [port, many] = useMemo((): [Port, Many] => {
    const id = ws ?? '';
    const go = (to: string) =>
      guard(() => router.push(`${to}?workspace=${id}`));
    const approvals = `/registration-approvals?workspace=${id}`;
    const some = () => setCame((n) => n + 1);
    return [
      {
        look: async (p) => {
          const got = await inUseAction(id, [asked(p)]);
          return got?.[0] ?? {};
        },
        save: async (key, { person, chosen, offer, parts }) => {
          const got = await addPeopleAction(id, [
            {
              ...sent(person),
              key,
              chosen,
              versionId: offer.versionId,
              parts,
            } satisfies Adding,
          ]);
          const a = answer(got?.[0]);
          if (a.status === 'gone') open(true);
          return a;
        },
        came: some,
        approval: () => approvals,
        links: () => go('/registration-links'),
        packages: () => go('/packages'),
        leave: () => go('/clients'),
      },
      {
        save: (rows) =>
          addPeopleAction(
            id,
            rows.map(
              ({ key, row, password }) =>
                ({
                  ...sent({ ...row.person, password }),
                  key,
                  /* One the sheet brought and somebody has meanwhile is replaced, as the window says. */
                  chosen: false,
                  versionId: row.offer!.versionId,
                  parts: row.parts ?? null,
                }) satisfies Adding,
            ),
          ),
        known: (rows) =>
          inUseAction(
            id,
            rows.map((j) => asked(j.person)),
          ),
        came: some,
        waiting: approvals,
      },
    ];
  }, [ws, guard, router, open]);
  const links = useCallback(async () => {
    const [{ LinksProvider }, { readLinksAction }] = await Promise.all([
      import('../po/links/store'),
      import('../../app/(app)/po-registration-links'),
    ]);
    const first = readLinksAction(ws ?? '').catch(() => null);
    return function around(tab: ReactNode) {
      return (
        <LinksProvider key={ws} ws={ws ?? ''} first={first}>
          {tab}
        </LinksProvider>
      );
    };
  }, [ws]);
  const got = read && read.ws === ws ? read.got : undefined;
  const first = got && got !== 'denied' ? got : null;
  return (
    <AddGate
      ws={ws}
      came={came}
      offers={first?.offers ?? null}
      countries={first?.countries ?? NOBODY}
      lost={
        got === undefined || first
          ? null
          : { denied: got === 'denied', retry: () => open(true) }
      }
      port={port}
      many={many}
      links={links}
      l={page.locale}
      onOpen={onOpen}
    >
      {children}
    </AddGate>
  );
}
