import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomInt, randomUUID } from 'node:crypto';
import { clientContext, type ClientContext } from './client-accounts-fixture';
import { sql } from './harness';

/** What the window for adding people asks of the server, on a real database. Takes the place of client-csv-commit. */
const session = vi.hoisted(() => ({
  actor: null as unknown,
  client: null as unknown,
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => new Map() }));
vi.mock('../../lib/auth/actor', () => ({
  getActor: async () => session.actor,
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => session.client,
}));
import {
  addPeople,
  readAddFirst,
  readInUse,
} from '../../lib/client-accounts/add.server';

const db = sql();
let f: ClientContext;
const as = (role: 'po' | 'woA' | 'salesA' | 'trainerA') => {
  const roles = {
    po: 'platform_owner',
    woA: 'workspace_owner',
    salesA: 'sales',
    trainerA: 'trainer',
  };
  session.actor = {
    userId: f[role].userId,
    role: roles[role],
    activeWorkspaceIds: role === 'po' ? [] : [f.wsA.id],
  };
  session.client = f[role].client;
};
const person = (patch: Record<string, unknown> = {}) => {
  const t = randomUUID().replaceAll('-', '').slice(0, 12);
  return {
    key: randomUUID(),
    name: 'منى عادل السيد',
    country: 'EG',
    phone: `010${String(randomInt(0, 100_000_000)).padStart(8, '0')}`,
    email: `srv-${t}@example.test`,
    birth: '1998-04-03',
    telegram: '',
    username: `srv_${t}`,
    chosen: false,
    password: `Kamo-${t}`,
    versionId: f.p.versionId,
    parts: null as unknown,
    ...patch,
  };
};
beforeAll(async () => {
  f = await clientContext();
});
afterAll(async () => {
  await db.end();
});

describe('adding people through the server', () => {
  it('saves the right ones of a few, one by one, and says why the others stay out', async () => {
    as('woA');
    const first = person();
    expect((await addPeople(f.wsA.id, [first]))![0]!.status).toBe('in');
    const got = await addPeople(f.wsA.id, [
      person({
        parts: [
          { seq: 1, amountMinor: '500', dueOffsetDays: 0 },
          { seq: 2, amountMinor: '700', dueOffsetDays: 30 },
        ],
      }),
      person({ parts: [{ seq: 1, amountMinor: '500', dueOffsetDays: 0 }] }),
      person({ phone: first.phone }),
      person({ email: first.email.toUpperCase() }),
      person({ phone: '0123' }),
      person({ versionId: randomUUID() }),
      person({ name: 'منى' }),
      person({ username: first.username }),
      person({ username: first.username, chosen: true }),
      person({
        country: '',
        phone: '+1 202 555 01' + String(randomInt(10, 99)),
      }),
    ]);
    expect(
      got!.map((x) => (x.status === 'taken' ? x.taken : x.status)),
    ).toEqual([
      'in',
      'refused',
      { phone: 'here' },
      { email: 'here' },
      { phone: 'format' },
      'gone',
      'refused',
      'in',
      { username: 'taken' },
      'in',
    ]);
    const renamed = got![7]!;
    if (renamed.status !== 'in') throw new Error();
    expect(renamed.username).not.toBe(first.username);
    const [row] =
      await db`select approval_state, username_normalized, (select count(*)::int from app_private.manual_client_installments i where i.client_id = c.id) as parts from public.clients c where id = ${renamed.id}`;
    expect(row).toEqual({
      approval_state: 'pending-approval',
      username_normalized: renamed.username,
      parts: 0,
    });
  });

  it('asked again after a lost answer: the same people, nobody twice', async () => {
    as('woA');
    const group = [person(), person(), person()];
    /* The first answer was lost after two of them. */
    const before = await addPeople(f.wsA.id, group.slice(0, 2));
    const again = await addPeople(f.wsA.id, group);
    expect(again!.map((x) => x.status)).toEqual(['in', 'in', 'in']);
    expect(again!.slice(0, 2)).toEqual(before);
    const [n] =
      await db`select count(*)::int as n from public.clients where email_normalized = any(${group.map((x) => x.email)})`;
    expect(n!.n).toBe(3);
    expect(
      await addPeople(f.wsA.id, [{ ...group[0]!, name: 'هدى عادل السيد' }]),
    ).toEqual([{ status: 'earlier' }]);
  });

  it('tells what is in use, and reads what is on sale', async () => {
    as('po');
    const p = person();
    await addPeople(f.wsA.id, [p]);
    expect(
      await readInUse(f.wsA.id, [
        { country: 'EG', phone: p.phone, email: p.email, username: '' },
        { country: 'EG', phone: '12', email: '', username: '' },
      ]),
    ).toEqual([{ phone: 'here', email: 'here' }, { phone: 'format' }]);
    expect(
      await readInUse(f.wsB.id, [
        { country: 'EG', phone: p.phone, email: p.email, username: '' },
      ]),
    ).toEqual([{ phone: 'taken', email: 'taken' }]);
    const first = await readAddFirst(f.wsA.id);
    if (!first || first === 'denied') throw new Error();
    expect(first.offers.map((o) => o.versionId)).toContain(f.p.versionId);
    expect(first.countries.length).toBeGreaterThan(200);
    expect(JSON.stringify(first).length).toBeLessThan(40_000);
  });

  it('nobody else gets an answer, and wrong questions are not answered', async () => {
    for (const who of ['salesA', 'trainerA'] as const) {
      as(who);
      expect(await addPeople(f.wsA.id, [person(), person()])).toEqual([
        { status: 'denied' },
        { status: 'denied' },
      ]);
      expect(
        await readInUse(f.wsA.id, [{ email: 'a@example.test' }]),
      ).toBeNull();
      expect(await readAddFirst(f.wsA.id)).toBe('denied');
    }
    as('woA');
    expect(await addPeople(f.wsB.id, [person()])).toEqual([
      { status: 'denied' },
    ]);
    expect(await readAddFirst(f.wsB.id)).toBe('denied');
    expect(await addPeople(f.wsA.id, [])).toBeNull();
    expect(
      await addPeople(
        f.wsA.id,
        Array.from({ length: 13 }, () => person()),
      ),
    ).toBeNull();
    expect(await addPeople(f.wsA.id, [person({ key: 'no' })])).toEqual([
      { status: 'refused' },
    ]);
  });
});
