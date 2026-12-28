import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Release,
  StoredRelease,
} from '../../../lib/platform-owner/releases';
import { rowsFor, TOURS } from '../../../components/po/releases-desk/samples';

const mocks = vi.hoisted(() => ({
  actor: null as { role: string; deleted?: boolean } | null,
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  download: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({
  getActor: async () => mocks.actor,
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({
    rpc: mocks.rpc,
    storage: {
      from: () => ({
        upload: mocks.upload,
        remove: mocks.remove,
        download: mocks.download,
      }),
    },
  }),
}));

import { GET as media } from '../../../app/api/release-media/[name]/route';
import { POST as desk } from '../../../app/api/platform-releases/route';
import { POST as picture } from '../../../app/api/platform-releases/picture/route';
import { GET as read, POST as keep } from '../../../app/api/whats-new/route';
import {
  publishRelease,
  removeRelease,
  savePicture,
  validReleasePayload,
} from '../../../lib/platform-owner/releases.server';
import { fromShown, toShown } from '../../../lib/releases/media';
import { forPeople } from '../../../lib/releases/model';

const FILE = '11111111-1111-4111-8111-111111111111.png';
const KEY = '22222222-2222-4222-8222-222222222222';
const hand = { revision: 3, writer: KEY, seq: 4 };
const ready = (): Release => {
  const r = structuredClone(rowsFor('day').find((x) => x.id.endsWith('02'))!);
  delete r.attempt;
  return { ...r, version: '3.0' };
};
const withPicture = (src: string): Release => {
  const r = ready();
  const b = r.screens[0]!.blocks.find((x) => x.type === 'image')!;
  if (b.type === 'image') b.src = src;
  return r;
};
const catalog = (releases: Partial<StoredRelease>[] = []) =>
  mocks.rpc.mockImplementation(async (fn: string) => ({
    data:
      fn === 'po_release_catalog'
        ? {
            status: 'ok',
            releases,
            tours: TOURS.map((t) => ({ ...t, revision: 1, draft: null })),
          }
        : { status: 'ok' },
    error: null,
  }));
const ask = (
  body: unknown,
  headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' },
) =>
  new Request('http://app.test/api', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

beforeEach(() => {
  mocks.actor = { role: 'platform_owner' };
  for (const f of [mocks.rpc, mocks.upload, mocks.remove, mocks.download])
    f.mockReset();
  catalog();
});

describe('what the server lets out', () => {
  it('checks everything again, against the tours and pages there are now', async () => {
    expect(await publishRelease(ready(), hand, KEY, null)).toMatchObject({
      status: 'ok',
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      'po_publish_release',
      expect.objectContaining({
        p_key: KEY,
        p_at: null,
        p_revision: 3,
        p_targets: [{ portal: 'workspace_owner', workspaceId: null }],
      }),
    );
    const wrong: [string, Release][] = [
      ['half translated', { ...ready(), title: { en: 'x', ar: '' } }],
      [
        'a page clients do not have',
        { ...ready(), portals: ['workspace_owner', 'client'] },
      ],
      ['nobody', { ...ready(), portals: [] }],
      [
        'no workspace chosen',
        {
          ...ready(),
          audience: { scope: 'workspaces', workspaceIds: [], labels: {} },
        },
      ],
    ];
    for (const [why, r] of wrong) {
      mocks.rpc.mockClear();
      expect((await publishRelease(r, hand, KEY, null)).status, why).toBe(
        'blocked',
      );
      expect(
        mocks.rpc.mock.calls.map((c) => c[0]),
        why,
      ).toEqual(['po_release_catalog']);
    }
    expect(
      (await publishRelease(ready(), hand, KEY, '2020-01-01T00:00:00Z')).status,
    ).toBe('blocked');
  });

  it('reads the tours from the buttons, whatever the update says about them', async () => {
    const r = { ...ready(), portals: ['trainer' as const], tourIds: [KEY] };
    const b = r.screens[0]!.blocks.find((x) => x.type === 'buttons')!;
    if (b.type === 'buttons')
      b.primary.action = { kind: 'tour', tourId: TOURS[0]!.id };
    await publishRelease(r, hand, KEY, null);
    expect(mocks.rpc.mock.calls.at(-1)![1].p_release.tourIds).toEqual([
      TOURS[0]!.id,
    ]);
  });

  it('keeps pictures in the app and out of the update itself', () => {
    expect(validReleasePayload(withPicture(`/api/release-media/${FILE}`))).toBe(
      true,
    );
    for (const bad of [
      'https://elsewhere.example/a.png',
      'data:image/png;base64,AAAA',
      '//elsewhere.example/a.png',
      `/api/release-media/../x`.replace('/api', 'x'),
    ])
      expect(validReleasePayload(withPicture(bad)), bad).toBe(false);
    const stored = fromShown(withPicture(`/api/release-media/${FILE}`));
    expect(JSON.stringify(stored)).toContain(
      `storage://po-release-media/${FILE}`,
    );
    expect(JSON.stringify(toShown(stored))).toContain(
      `/api/release-media/${FILE}`,
    );
  });

  it('deletes only the pictures nothing else shows', async () => {
    const other = '33333333-3333-4333-8333-333333333333.png';
    const a = { ...withPicture(`storage://po-release-media/${FILE}`), id: KEY };
    const twin = {
      ...withPicture(`storage://po-release-media/${FILE}`),
      id: '44444444-4444-4444-8444-444444444444',
    };
    mocks.remove.mockResolvedValue({});
    catalog([a, twin] as never);
    await removeRelease(KEY);
    expect(mocks.remove).not.toHaveBeenCalled();
    catalog([
      { ...withPicture(`storage://po-release-media/${other}`), id: KEY },
      twin,
    ] as never);
    await removeRelease(KEY);
    expect(mocks.remove).toHaveBeenCalledWith([other]);
  });

  it('takes pictures by what they are, not by what they say they are', async () => {
    mocks.upload.mockResolvedValue({ error: null });
    expect(
      await savePicture(Buffer.from('<svg onload=alert(1)>')),
    ).toMatchObject({ status: 'invalid' });
    expect(
      await savePicture(
        Buffer.concat([
          Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
          Buffer.alloc(2 * 1024 * 1024),
        ]),
      ),
    ).toMatchObject({ status: 'invalid' });
    const ok = await savePicture(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]),
    );
    expect(ok).toMatchObject({
      status: 'ok',
      src: expect.stringMatching(/^\/api\/release-media\/[\w-]+\.png$/),
    });
    expect(mocks.upload.mock.calls[0]![2]).toMatchObject({
      contentType: 'image/png',
      upsert: false,
    });
  });
});

describe('the addresses', () => {
  it('refuse everybody but the platform owner, and pages of other sites', async () => {
    for (const role of ['workspace_owner', 'trainer', 'sales']) {
      mocks.actor = { role };
      for (const body of [
        { do: 'load' },
        { do: 'save', release: ready(), ...hand },
        { do: 'publish', release: ready(), ...hand, key: KEY, at: null },
        { do: 'check', id: KEY, key: KEY, ...hand },
        { do: 'move', id: KEY, to: 'archived', revision: 1 },
        { do: 'remove', id: KEY },
        { do: 'audience', workspaces: null },
        { do: 'history', id: KEY },
      ]) {
        const r = await desk(ask(body));
        expect(r.status, `${role} ${body.do}`).toBe(403);
      }
      expect(
        (
          await picture(
            new Request('http://app.test/p', {
              method: 'POST',
              headers: { 'sec-fetch-site': 'same-origin' },
              body: 'x',
            }),
          )
        ).status,
      ).toBe(403);
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.actor = { role: 'platform_owner' };
    for (const headers of [
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site' },
      { origin: 'https://evil.example', host: 'app.test' },
      {},
    ] as Record<string, string>[])
      expect((await desk(ask({ do: 'load' }, headers))).status).toBe(403);
    expect(
      (
        await keep(
          ask({ id: KEY, event: 'seen' }, { 'sec-fetch-site': 'cross-site' }),
        )
      ).status,
    ).toBe(403);
    expect((await desk(ask({ do: 'anything' }))).status).toBe(200);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('give one answer for every picture that is not to be had', async () => {
    const get = (name: string) =>
      media(new Request('http://app.test'), {
        params: Promise.resolve({ name }),
      });
    for (const bad of ['../secret.png', 'a.svg', 'a.png/../b', ''])
      expect((await get(bad)).status).toBe(404);
    expect(mocks.download).not.toHaveBeenCalled();
    mocks.download.mockResolvedValueOnce({
      data: null,
      error: { message: 'not allowed' },
    });
    expect((await get(FILE)).status).toBe(404);
    mocks.download.mockResolvedValueOnce({
      data: new Blob(['x']),
      error: null,
    });
    const ok = await get(FILE);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toMatch(/^private/);
    expect(ok.headers.get('vary')).toBe('Cookie');
  });

  it('tell a switched-off workspace, a refusal and a failure apart', async () => {
    const get = () =>
      read(new Request('http://app.test/api/whats-new?app=client'));
    mocks.rpc.mockResolvedValueOnce({ data: { status: 'off' }, error: null });
    expect(await (await get()).json()).toEqual({ state: 'off' });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    expect((await get()).status).toBe(403);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000' } });
    expect((await get()).status).toBe(503);
  });
});

it('closes instead of doing nothing when a page or a tour went away', () => {
  const r = rowsFor('day').find((x) => x.id.endsWith('04'))!;
  const buttons = (x: Release) =>
    x.screens[0]!.blocks.find((b) => b.type === 'buttons')!;
  expect(buttons(forPeople(r, 'trainer', TOURS))).toMatchObject({
    primary: { action: { kind: 'tour' } },
  });
  expect(buttons(forPeople(r, 'trainer', []))).toMatchObject({
    primary: { action: { kind: 'close' } },
  });
});
