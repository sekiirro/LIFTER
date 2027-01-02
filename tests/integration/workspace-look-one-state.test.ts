/** One published look per workspace, whoever changes it: the newest authorized publish of a part wins, and only of that part. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { publishDraft } from './publish-draft';
import { anonClient, sql, twoWorkspaceFixture } from './harness';

type Json = Record<string, unknown>;
const db = sql();
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
beforeEach(async () => {
  f = await twoWorkspaceFixture();
});
beforeAll(async () => void (await db`select 1`));
afterAll(() => db.end());

const change = async (changes: Json, seen: Json = {}, client = f.po.client) => {
  const { data, error } = await client.rpc('po_workspace_look_change', {
    p_workspace_id: f.wsA.id,
    p_changes: changes,
    p_seen: seen,
  });
  if (error) throw Object.assign(new Error(error.message), error);
  return data as { status: string; kept?: Json[]; parts?: Json[] };
};
const look = async () =>
  (await f.po.client.rpc('po_workspace_look', { p_workspace_id: f.wsA.id }))
    .data as {
    theme: Json;
    brand_color: string;
    names: Json;
    parts: Record<string, { v: number; by: string | null }>;
  };
const seenNow = async () =>
  Object.fromEntries(
    Object.entries((await look()).parts).map(([p, { v }]) => [p, v]),
  );
const open = async (who = f.woA) => {
  const { data, error } = await who.client.rpc('branding_draft_open', {
    p_workspace_id: f.wsA.id,
  });
  expect(error).toBeNull();
  return data as { revision: number; fields: Json; touched: string[] };
};
const save = async (color: string, name = 'Nile', who = f.woA) => {
  const { revision } = await open(who);
  const { data, error } = await who.client.rpc('branding_draft_save', {
    workspace_id: f.wsA.id,
    expected_revision: revision,
    fields: { name: { ar: '', en: name }, color },
  });
  expect(error).toBeNull();
  return data as number;
};
const publish = async (over: string[] = [], who = f.woA) => {
  const { status, clash } = await publishDraft(who.client, f.wsA.id, over);
  return { status, parts: clash };
};
/** The two places every page reads the colour from. */
const colours = async () => {
  const l = await look();
  return [l.theme?.color, l.brand_color];
};

describe('one published look', () => {
  it('keeps the owner’s green when the platform owner then changes only the corners', async () => {
    expect((await change({ colour: '#C8263A' })).status).toBe('ok');
    const old = await seenNow();
    await save('#2E7D4F');
    expect((await publish()).status).toBe('ok');
    expect(await colours()).toEqual(['#2E7D4F', '#2E7D4F']);
    const got = await change({ corners: 'tight' }, old);
    expect(got.status).toBe('ok');
    expect(got.kept).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ part: 'colour', by: f.woA.userId }),
      ]),
    );
    expect(await colours()).toEqual(['#2E7D4F', '#2E7D4F']);
    expect((await look()).theme.corner_style).toBe('tight');
  });

  it('writes nothing when the same part was published since, and says by whom', async () => {
    await change({ colour: '#C8263A' });
    const old = await seenNow();
    await save('#2E7D4F');
    await publish();
    const got = await change({ colour: '#0F766E', tone: 'warm' }, old);
    expect(got).toMatchObject({
      status: 'clash',
      parts: [{ part: 'colour', by: f.woA.userId }],
    });
    expect(await colours()).toEqual(['#2E7D4F', '#2E7D4F']);
    expect((await look()).theme.background_tone).toBe('neutral');
    expect((await change({ colour: '#0F766E' }, await seenNow())).status).toBe(
      'ok',
    );
    expect(await colours()).toEqual(['#0F766E', '#0F766E']);
  });

  it('is no conflict when both wanted the same thing', async () => {
    const old = await seenNow();
    await save('#2E7D4F');
    await publish();
    expect((await change({ colour: '#2e7d4f' }, old)).status).toBe('ok');
  });
});

describe('a draft belongs to one person', () => {
  it('is never shown to, published by or changed by somebody else', async () => {
    await save('#533AFD', 'Private name');
    expect(JSON.stringify(await look())).not.toContain('533AFD');
    expect((await open(f.po)).fields).not.toMatchObject({ color: '#533AFD' });
    await change({ tone: 'warm' });
    await change({ colour: '#C8263A' });
    expect(await colours()).toEqual(['#C8263A', '#C8263A']);
    expect((await open()).fields).toMatchObject({
      color: '#533AFD',
      name: { en: 'Private name' },
    });
  });

  it('asks its author about a part published since, then takes theirs or publishes over it', async () => {
    await save('#533AFD', 'Mine');
    await change({ colour: '#C8263A' });
    const met = await publish();
    expect(met).toMatchObject({
      status: 'clash',
      parts: [{ part: 'colour', by: 'platform' }],
    });
    expect((await look()).names).not.toMatchObject({ en: 'Mine' });
    /* Takes theirs: the draft keeps only the name. */
    await f.woA.client.rpc('workspace_look_keep', {
      p_workspace_id: f.wsA.id,
      p_changes: { nameEn: 'Mine' },
      p_seen: {},
    });
    expect((await open()).fields).toMatchObject({
      color: '#C8263A',
      name: { en: 'Mine' },
    });
    expect((await publish()).status).toBe('ok');
    expect((await look()).names).toMatchObject({ en: 'Mine' });
    expect(await colours()).toEqual(['#C8263A', '#C8263A']);

    await save('#0F766E', 'Mine');
    await change({ colour: '#8E3FB0' });
    expect((await publish()).status).toBe('clash');
    expect((await publish(['colour'])).status).toBe('ok');
    expect(await colours()).toEqual(['#0F766E', '#0F766E']);
  });

  it('follows what is published wherever its author changed nothing', async () => {
    await save('#533AFD', 'Mine');
    await change({ nameAr: 'النيل' });
    expect((await open()).fields).toMatchObject({
      color: '#533AFD',
      name: { ar: 'النيل', en: 'Mine' },
    });
  });
});

describe('who may', () => {
  it('lets only the platform owner list looks or change them by part', async () => {
    for (const client of [
      f.woA.client,
      f.trainerA.client,
      f.salesA.client,
      anonClient(),
    ]) {
      const listed = await client.rpc('po_workspace_look_list');
      expect(listed.error?.code).toBe('42501');
      await expect(change({ tone: 'warm' }, {}, client)).rejects.toMatchObject({
        code: '42501',
      });
    }
  });
  it('lets no one open, keep or publish a draft of a workspace that is not theirs', async () => {
    for (const who of [f.trainerA, f.salesA, f.trainerB]) {
      for (const [name, args] of [
        ['branding_draft_open', {}],
        ['workspace_look_open', {}],
        ['workspace_look_change', { p_changes: {}, p_seen: {} }],
        ['workspace_look_keep', { p_changes: {}, p_seen: {} }],
      ] as const) {
        const { error } = await who.client.rpc(name, {
          p_workspace_id: f.wsA.id,
          ...args,
        });
        expect(error?.code, name).toBe('42501');
      }
    }
  });
  it('keeps the versions table away from everybody', async () => {
    const { error } = await f.po.client
      .schema('app_private' as never)
      .from('workspace_look_parts')
      .select('*');
    expect(error).not.toBeNull();
  });
  it.each([
    [{}],
    [{ colour: 'red' }],
    [{ corners: 'round' }],
    [{ owner: 'x' }],
    [{ 'img:logo': 'https://elsewhere/x.png' }],
    [{ nameEn: 5 }],
  ])('refuses %j', async (changes) => {
    expect((await change(changes)).status).toBe('invalid_input');
  });
  it('does not take a picture nobody sent', async () => {
    expect((await change({ 'img:logo': 'put' })).status).toBe(
      'missing_picture',
    );
    expect((await change({ 'img:mascot': 'put' })).status).toBe(
      'missing_picture',
    );
  });
});

describe('the list in Settings', () => {
  const list = async (args: Json = {}) =>
    (await f.po.client.rpc('po_workspace_look_list', args)).data as {
      total: number;
      everything: number;
      rows: { id: string; last: Json | null }[];
    };
  it('leads with the workspace the person came from, then the newest change', async () => {
    await change({ colour: '#C8263A' });
    expect((await list()).rows[0]).toMatchObject({
      id: f.wsA.id,
      last: { part: 'colour', mine: true },
    });
    expect((await list({ p_first: f.wsB.id })).rows[0]!.id).toBe(f.wsB.id);
  });
  it('finds a workspace by any part of its name and pages through the rest', async () => {
    const found = await list({
      p_query: f.wsA.name.toUpperCase(),
      p_first: f.wsA.id,
    });
    expect(found.rows.map((r) => r.id)).toContain(f.wsA.id);
    expect(found.total).toBeLessThanOrEqual(found.everything);
    /* Every gym here is called "Fixture": only its own address name tells one from the others. */
    const alone = await list({ p_query: f.wsA.slug });
    expect(alone.rows.map((r) => r.id)).toEqual([f.wsA.id]);
    expect(alone.total).toBe(1);
    const one = await list({ p_limit: 1 });
    const two = await list({ p_limit: 1, p_offset: 1 });
    expect(one.rows).toHaveLength(1);
    expect(two.rows[0]!.id).not.toBe(one.rows[0]!.id);
    expect(await list({ p_query: 'no such place %_' })).toMatchObject({
      total: 0,
      rows: [],
    });
  });
});
