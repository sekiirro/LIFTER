/** The owner of a workspace publishes its look by the same rule as the platform: seven parts, their own workspace, their own draft. */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { validateBrandingImage } from '../../lib/branding/image-validation';
import { brandingValidatedObjectName } from '../../lib/branding/object-path';
import { bannerPng } from './branding-banner-fixture';
import { credential } from './branding-security-fixture';
import {
  admin,
  anonClient,
  createStaff,
  sql,
  twoWorkspaceFixture,
} from './harness';

type Json = Record<string, unknown>;
type Part = { v: number; by: string | null };
type Answer = {
  status: string;
  kept?: { part: string; by: string | null }[];
  parts?: { part: string; by: string | null }[];
};
type Opened = {
  status: string;
  theme: Json | null;
  brand_color: string | null;
  names: { en: string; ar: string };
  login: string;
  parts: Record<string, Part>;
  images: Record<string, { stamp: string; object: string }>;
  draft: Record<string, { to: string | null; seen: number }>;
};
type Who = { client: ReturnType<typeof anonClient>; userId: string };

const db = sql();
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
let second: Awaited<ReturnType<typeof createStaff>>;
const join = async (who: Who, workspace: string) => {
  const { error } = await admin().from('workspace_memberships').insert({
    workspace_id: workspace,
    user_id: who.userId,
    granted_by: f.po.userId,
  });
  expect(error).toBeNull();
};
const takeAway = async (who: Who) => {
  const gone =
    await db`update public.workspace_memberships set revoked_at = now(), revoked_by = ${f.po.userId}
      where workspace_id = ${f.wsA.id} and user_id = ${who.userId} returning id`;
  expect(gone).toHaveLength(1);
};
beforeEach(async () => {
  f = await twoWorkspaceFixture();
  second = await createStaff('workspace_owner', 'wo-second');
  await join(second, f.wsA.id);
});
afterAll(() => db.end());

const ask = (who: Who, name: string, args: Json = {}, ws = f.wsA.id) =>
  who.client.rpc(name, { p_workspace_id: ws, ...args });
const open = async (who: Who = f.woA, ws?: string) => {
  const { data, error } = await ask(who, 'workspace_look_open', {}, ws);
  expect(error).toBeNull();
  return data as Opened;
};
const seenBy = async (who: Who = f.woA) =>
  Object.fromEntries(
    Object.entries((await open(who)).parts).map(([p, { v }]) => [p, v]),
  );
const change = async (changes: Json, seen: Json, who: Who = f.woA) => {
  const { data, error } = await ask(who, 'workspace_look_change', {
    p_changes: changes,
    p_seen: seen,
  });
  expect(error).toBeNull();
  return data as Answer;
};
const keep = async (changes: Json, seen: Json = {}, who: Who = f.woA) => {
  const { data, error } = await ask(who, 'workspace_look_keep', {
    p_changes: changes,
    p_seen: seen,
  });
  expect(error).toBeNull();
  return data as Answer;
};
const platform = async (changes: Json) => {
  const seen = await seenBy();
  const { data, error } = await ask(f.po, 'po_workspace_look_change', {
    p_changes: changes,
    p_seen: seen,
  });
  expect(error).toBeNull();
  return data as Answer;
};

/** A picture on the way every picture takes: sent, checked, attached to this person's own draft. */
async function picture(who: Who, role: 'logo' | 'banner', width = 316) {
  const bytes = bannerPng(width, role === 'logo' ? width : width / 2);
  const { data: now } = await ask(who, 'branding_draft_open');
  const revision = (now as { revision: number }).revision;
  const begun = await who.client.rpc('branding_upload_begin', {
    workspace_id: f.wsA.id,
    role,
    expected_revision: revision,
  });
  expect(begun.error).toBeNull();
  const id = begun.data as string;
  const staged = `${f.wsA.id}/staging/${id}`;
  const put = await who.client.storage
    .from('branding-staging')
    .upload(staged, bytes, { contentType: 'image/png' });
  expect(put.error).toBeNull();
  const validator = await credential(db, 'branding_validator');
  const done = validateBrandingImage(bytes, { role });
  const path = brandingValidatedObjectName(
    f.wsA.id,
    role,
    done.contentHash,
    id,
    done.mediaType,
  );
  const claims = JSON.stringify(validator.claims);
  await db.begin(async (tx) => {
    await tx`set local role branding_validator`;
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`select app_private.branding_validation_prepare(${id})`;
  });
  const promoted = await validator.client.storage
    .from('branding-validated')
    .upload(path, done.bytes, { contentType: done.mediaType });
  expect(promoted.error).toBeNull();
  await db.begin(async (tx) => {
    await tx`set local role branding_validator`;
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`select app_private.branding_validation_complete(${id}, ${staged}, 'branding-validated', ${path},
      ${done.contentHash}, ${done.bytes.byteLength}, ${done.mediaType})`;
  });
  const attached = await who.client.rpc('branding_asset_attach', {
    upload_id: id,
    expected_revision: revision,
  });
  expect(attached.error).toBeNull();
  return path;
}
const reads = async (who: { client: Who['client'] }, path: string) =>
  !(await who.client.storage.from('branding-validated').download(path)).error;

describe('publishing', () => {
  it('sends only the part that was changed and leaves everything else as it is', async () => {
    await platform({ colour: '#C8263A', corners: 'tight', tone: 'warm' });
    expect(await change({ colour: '#2E7D4F' }, await seenBy())).toEqual({
      status: 'ok',
      kept: [],
    });
    const now = await open();
    expect(now.brand_color).toBe('#2E7D4F');
    expect(now.theme).toEqual({
      color: '#2E7D4F',
      corner_style: 'tight',
      background_tone: 'warm',
    });
    expect(now.parts.colour!.by).toBeNull();
  });

  it('gives a name to a workspace that would be left without one', async () => {
    expect((await change({ colour: '#2E7D4F' }, {})).status).toBe('ok');
    expect(
      (await change({ nameEn: '', nameAr: ' ' }, await seenBy())).status,
    ).toBe('ok');
    expect((await open()).names).toEqual({ en: f.wsA.name, ar: f.wsA.name });
  });

  it('asks when the platform published the same part since, and calls it only the platform', async () => {
    await change({ colour: '#2E7D4F' }, {});
    const old = await seenBy();
    await platform({ colour: '#C8263A', corners: 'soft' });
    const met = await change({ colour: '#0F766E', nameEn: 'Mine' }, old);
    expect(met).toMatchObject({
      status: 'clash',
      parts: [{ part: 'colour', by: 'platform' }],
    });
    expect(JSON.stringify([met, await open()])).not.toContain(f.po.userId);
    expect((await open()).names.en).not.toBe('Mine');
    expect((await change({ colour: '#0F766E' }, await seenBy())).status).toBe(
      'ok',
    );
    expect((await open()).brand_color).toBe('#0F766E');
  });

  it('names a colleague, and says what they changed beside an own change', async () => {
    const old = await seenBy();
    await change({ nameEn: 'Theirs' }, old, second);
    expect(await change({ colour: '#2E7D4F' }, old)).toMatchObject({
      status: 'ok',
      kept: [{ part: 'nameEn', by: second.userId }],
    });
  });

  it('lets one of two owners win when both publish the same part at the same moment', async () => {
    const old = await seenBy();
    const got = await Promise.all([
      change({ colour: '#2E7D4F' }, old),
      change({ colour: '#533AFD' }, old, second),
    ]);
    expect(got.map((g) => g.status).sort()).toEqual(['clash', 'ok']);
    const won = got[0]!.status === 'ok' ? '#2E7D4F' : '#533AFD';
    expect((await open()).brand_color).toBe(won);
  });

  it('writes once when the same answer is asked for again', async () => {
    const old = await seenBy();
    expect((await change({ colour: '#2E7D4F' }, old)).status).toBe('ok');
    const { v } = (await open()).parts.colour!;
    expect((await change({ colour: '#2E7D4F' }, old)).status).toBe('ok');
    expect((await open()).parts.colour!.v).toBe(v);
  });
});

describe('a draft', () => {
  it('is kept part by part, comes back, and is gone once it is published', async () => {
    await change({ colour: '#2E7D4F' }, {});
    const seen = await seenBy();
    expect(
      (await keep({ colour: '#533AFD', nameAr: 'النيل' }, seen)).status,
    ).toBe('ok');
    expect((await open()).draft).toEqual({
      colour: { to: '#533AFD', seen: seen.colour },
      nameAr: { to: 'النيل', seen: seen.nameAr ?? 0 },
    });
    expect((await open()).brand_color).toBe('#2E7D4F');
    expect((await keep({ nameAr: 'النيل' }, seen)).status).toBe('ok');
    expect(Object.keys((await open()).draft)).toEqual(['nameAr']);
    await change({ nameAr: 'النيل' }, seen);
    expect((await open()).draft).toEqual({});
    await keep({ colour: '#533AFD' }, await seenBy());
    await keep({});
    expect((await open()).draft).toEqual({});
  });

  it('is never shown to anybody else, the other owner and the platform included', async () => {
    await keep({ colour: '#533AFD', nameEn: 'Private name' });
    for (const who of [second, f.po]) {
      const got = JSON.stringify(await open(who));
      expect(got).not.toContain('533AFD');
      expect(got).not.toContain('Private name');
    }
    await change({ nameAr: 'النيل' }, {}, second);
    expect((await open()).draft).toMatchObject({ colour: { to: '#533AFD' } });
    expect((await open()).brand_color).not.toBe('#533AFD');
  });

  it('remembers the version it was changed over, so a later publication is still asked about', async () => {
    await change({ colour: '#2E7D4F' }, {});
    const seen = await seenBy();
    await keep({ colour: '#533AFD' }, seen);
    await platform({ colour: '#C8263A' });
    const now = await open();
    expect(now.parts.colour!.v).toBeGreaterThan(now.draft.colour!.seen);
    expect(now.parts.colour!.by).toBe('platform');
    expect((await change({ colour: '#533AFD' }, seen)).status).toBe('clash');
  });

  it('works before anything was ever published', async () => {
    expect((await keep({ nameEn: 'First' })).status).toBe('ok');
    const now = await open();
    expect(now.draft).toEqual({ nameEn: { to: 'First', seen: 0 } });
    expect(now.brand_color).toBeNull();
  });
});

describe('pictures', () => {
  it('publishes only what this person sent and had checked', async () => {
    expect((await change({ 'img:logo': 'put' }, {})).status).toBe(
      'missing_picture',
    );
    expect((await keep({ 'img:logo': 'put' })).status).toBe('missing_picture');
    const path = await picture(second, 'logo');
    expect((await change({ 'img:logo': 'put' }, {})).status).toBe(
      'missing_picture',
    );
    expect(await reads(f.woA, path)).toBe(false);
    expect((await keep({ 'img:logo': 'put' }, {}, second)).status).toBe('ok');
    expect((await open(second)).draft['img:logo']!.to).toMatch(
      /^[0-9a-f]{12}$/,
    );
    expect((await open()).draft).toEqual({});
    expect((await change({ 'img:logo': 'put' }, {}, second)).status).toBe('ok');
    expect((await open()).images.logo).toMatchObject({ object: path });
  });

  /* The banner: a workspace's logo is also read by its coaches, through the plan books' own rule (book_logo_read_allowed). */
  it('shows the published one to who may change it, and to nobody else', async () => {
    const path = await picture(second, 'banner');
    await change({ 'img:banner': 'put', altEn: 'The gym floor' }, {}, second);
    const elsewhere = await createStaff('workspace_owner', 'wo-elsewhere');
    await join(elsewhere, f.wsB.id);
    for (const who of [f.woA, second, f.po])
      expect(await reads(who, path)).toBe(true);
    for (const [name, who] of Object.entries({
      trainer: f.trainerA,
      sales: f.salesA,
      otherTrainer: f.trainerB,
      otherOwner: elsewhere,
    }))
      expect(await reads(who, path), name).toBe(false);
    expect(await reads({ client: anonClient() }, path)).toBe(false);
    const listed = await elsewhere.client.storage
      .from('branding-validated')
      .list(`${f.wsA.id}/validated/banner`);
    expect(listed.data ?? []).toEqual([]);
    /* Replaced, it is no longer anybody's to read; an unpublished one never was. */
    const next = await picture(second, 'banner', 320);
    expect(await reads(f.woA, next)).toBe(false);
    await change({ 'img:banner': 'put' }, await seenBy(second), second);
    expect(await reads(f.woA, next)).toBe(true);
    expect(await reads(f.woA, path)).toBe(false);
    await takeAway(f.woA);
    expect(await reads(f.woA, next)).toBe(false);
  });

  it('will not publish a banner nobody described', async () => {
    await picture(f.woA, 'banner');
    expect((await change({ 'img:banner': 'put' }, {})).status).toBe(
      'branding_banner_alt_required',
    );
    expect((await open()).images.banner).toBeUndefined();
    expect(
      (await change({ 'img:banner': 'put', altEn: 'The gym floor' }, {}))
        .status,
    ).toBe('ok');
  });
});

describe('who may', () => {
  const calls = [
    ['workspace_look_open', {}],
    ['workspace_look_change', { p_changes: { colour: '#2E7D4F' }, p_seen: {} }],
    ['workspace_look_keep', { p_changes: { colour: '#2E7D4F' }, p_seen: {} }],
  ] as const;
  const refused = async (who: { client: Who['client'] }, ws?: string) => {
    const said = [];
    for (const [name, args] of calls) {
      const { data, error } = await who.client.rpc(name, {
        p_workspace_id: ws ?? f.wsA.id,
        ...args,
      });
      expect(data).toBeNull();
      expect(error?.code, name).toBe('42501');
      said.push(error?.message);
    }
    return said;
  };
  it('refuses everybody but its owners and the platform, and says the same about a workspace that does not exist', async () => {
    for (const who of [
      f.trainerA,
      f.salesA,
      f.trainerB,
      { client: anonClient() },
    ])
      await refused(who);
    const foreign = await refused(f.woA, f.wsB.id);
    const nowhere = await refused(
      f.woA,
      '00000000-0000-4000-8000-000000000001',
    );
    expect(nowhere).toEqual(foreign);
  });
  it('refuses an owner whose access was taken away, and one whose workspace is suspended', async () => {
    await db`update public.workspaces set suspended_at = now() where id = ${f.wsA.id}`;
    await refused(f.woA);
    await db`update public.workspaces set suspended_at = null where id = ${f.wsA.id}`;
    await takeAway(f.woA);
    await refused(f.woA);
  });
  it.each([
    'corners',
    'tone',
    'signin',
    'img:mascot',
    'img:login-coach',
    'owner',
  ])(
    'refuses the platform’s own part %s, with nothing else written',
    async (part) => {
      for (const name of ['workspace_look_change', 'workspace_look_keep']) {
        const { error } = await ask(f.woA, name, {
          p_changes: { colour: '#2E7D4F', [part]: 'tight' },
          p_seen: {},
        });
        expect(error?.code, name).toBe('42501');
      }
      const now = await open();
      expect(now.brand_color).toBeNull();
      expect(now.draft).toEqual({});
    },
  );
  it('leaves the shared rule itself out of reach', async () => {
    const rows = await db<{ name: string; may: boolean }[]>`
      select p.oid::regprocedure::text as name, has_function_privilege('authenticated', p.oid, 'execute')
        or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute') as may
      from pg_proc p where p.pronamespace = 'app_private'::regnamespace and p.proname in ('look_read','look_change','look_write','look_by','look_own_parts')`;
    expect(rows).toHaveLength(5);
    expect(rows.filter((r) => r.may)).toEqual([]);
  });
  it.each([
    [{ colour: 'red' }],
    [{ nameEn: 5 }],
    [{ nameEn: 'x'.repeat(1001) }],
    [{ 'img:logo': 'https://elsewhere/x.png' }],
  ])('refuses %j', async (changes) => {
    expect((await change(changes, {})).status).toBe('invalid_input');
    expect((await keep(changes)).status).toBe('invalid_input');
  });
});
