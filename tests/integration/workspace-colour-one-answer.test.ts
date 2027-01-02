/** Whoever may see a workspace's colour gets the same one, however long ago it was published. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clientContext, pending } from './client-accounts-fixture';
import { admin, anonClient, sql, twoWorkspaceFixture } from './harness';

const db = sql();
type Fixture = Awaited<ReturnType<typeof twoWorkspaceFixture>>;
type Client = Pick<ReturnType<typeof anonClient>, 'rpc'>;
let f: Fixture;
let client: ReturnType<typeof anonClient>;
/** The workspace of the approved client. */
let home: string;

/** As a colour was published before Appearance: only the branding record knows it. */
const oldWay = async (workspace: string, color: string) => {
  const id = randomUUID();
  await db`insert into app_private.branding_published_versions (workspace_id, id, sequence, fields)
    values (${workspace}, ${id}, 1, ${db.json({ name: { ar: '', en: 'Old way' }, color, bannerAlt: { ar: '', en: '' } })})`;
  await db`insert into app_private.branding_current_publications (workspace_id, version_id) values (${workspace}, ${id})`;
};
const read = async (who: Client, workspace: string) =>
  (
    await who.rpc('workspace_theme_current_read', {
      workspace_id: workspace,
    })
  ).data;
const stored = async (workspace: string) =>
  (
    await db`select * from app_private.po_theme_publications where workspace_id = ${workspace}`
  ).length;
const NOTHING = {
  published: false,
  presetId: 'lifter',
  color: '#0071E3',
  cornerStyle: 'standard',
  backgroundTone: 'neutral',
};
const earlier = (color: string) => ({
  ...NOTHING,
  published: true,
  presetId: 'custom',
  color,
});

beforeAll(async () => {
  f = await twoWorkspaceFixture();
  const context = await clientContext();
  home = context.p.offer.workspace_id;
  const email = `colour-client-${randomUUID()}@example.test`;
  const password = `Colour-${randomUUID()}!`;
  const { data } = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  await db.begin(async (tx) => {
    const row = await pending(tx, context, {}, data.user!.id);
    await tx`set local session_replication_role = replica`;
    await tx`update public.clients set approval_state='approved' where id=${row.id}`;
  });
  client = anonClient();
  expect(
    (await client.auth.signInWithPassword({ email, password })).error,
  ).toBeNull();
});
afterAll(() => db.end());

describe('the colour of a workspace', () => {
  it('without one: LIFTER’s, for everybody', async () => {
    for (const who of [f.po, f.woA, f.trainerA])
      expect(await read(who.client, f.wsA.id)).toEqual(NOTHING);
    expect(await read(client, home)).toEqual(NOTHING);
  });

  it('published the old way: the platform, its team and its client see it, and nothing is stored', async () => {
    await oldWay(f.wsA.id, '#7a3e9d');
    await oldWay(home, '#7a3e9d');
    for (const who of [f.po, f.woA, f.trainerA])
      expect(await read(who.client, f.wsA.id)).toEqual(earlier('#7A3E9D'));
    expect(await read(client, home)).toEqual(earlier('#7A3E9D'));
    // The client's app asks its own function: the same colour, corners and background.
    const own = (await client.rpc('client_workspace_look_read')).data;
    expect({ ...own, color: own.color.toUpperCase() }).toMatchObject({
      color: '#7A3E9D',
      cornerStyle: 'standard',
      backgroundTone: 'neutral',
    });
    expect([await stored(f.wsA.id), await stored(home)]).toEqual([0, 0]);
  });

  it('is still nobody else’s to read', async () => {
    for (const who of [f.trainerB.client, client])
      expect(await read(who, f.wsA.id)).toEqual({ status: 'not_permitted' });
    expect(
      (
        await anonClient().rpc('workspace_theme_current_read', {
          workspace_id: f.wsA.id,
        })
      ).error?.code,
    ).toBe('42501');
  });

  it('gives way to what is published now, also when only the corners were', async () => {
    const change = (workspace: string, changes: object) =>
      f.po.client.rpc('po_workspace_look_change', {
        p_workspace_id: workspace,
        p_changes: changes,
        p_seen: {},
      });
    // The first publication from Appearance keeps the old colour.
    expect((await change(f.wsA.id, { corners: 'soft' })).data).toMatchObject({
      status: 'ok',
    });
    expect(await read(f.po.client, f.wsA.id)).toMatchObject({
      published: true,
      color: '#7A3E9D',
      cornerStyle: 'soft',
    });
    await change(home, { colour: '#0F766E', tone: 'warm' });
    for (const who of [f.po.client, client])
      expect(await read(who, home)).toMatchObject({
        published: true,
        color: '#0F766E',
        backgroundTone: 'warm',
      });
  });

  it('a colour that is none is no colour', async () => {
    await oldWay(f.wsB.id, 'blue');
    expect(await read(f.trainerB.client, f.wsB.id)).toEqual(NOTHING);
  });
});
