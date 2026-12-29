import { beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const actor = vi.hoisted(() => ({
  userId: 'me',
  role: 'workspace_owner',
  deleted: false,
  activeWorkspaceIds: ['11111111-1111-4111-8111-111111111111'],
}));
const rpc = vi.hoisted(() => vi.fn());
const upload = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'en' }) }),
}));
vi.mock('../../../lib/auth/actor', () => ({ getActor: async () => actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));
vi.mock('../../../lib/staff/display-names', () => ({
  readStaffDisplayNames: async () => ({
    '33333333-3333-4333-8333-333333333333': 'Salma',
  }),
}));
vi.mock('../../../app/(dashboard)/branding/upload-actions', () => ({
  uploadBrandingAsset: upload,
}));
import {
  keepOwnLookAction,
  publishOwnLookAction,
  readOwnLookAction,
  uploadOwnPictureAction,
} from '../../../app/(app)/settings/look-actions';

const at = '2026-12-29T05:00:00.000Z';
beforeEach(() => {
  actor.role = 'workspace_owner';
  actor.deleted = false;
  rpc.mockReset();
  upload.mockReset();
});

describe('the look of an own workspace', () => {
  it('reads what is published and this person’s own draft, with the platform named only as LIFTER', async () => {
    rpc.mockResolvedValue({
      error: null,
      data: {
        status: 'ok',
        at,
        theme: {
          color: '#E4572E',
          corner_style: 'standard',
          background_tone: 'warm',
        },
        names: { en: 'Nile', ar: '' },
        alt: { en: '', ar: '' },
        login: 'smoke',
        images: { logo: { stamp: 'abc', object: 'secret/path' } },
        parts: {
          colour: { v: 3, at, by: 'platform' },
          nameEn: { v: 2, at, by: '33333333-3333-4333-8333-333333333333' },
          nameAr: { v: 1, at, by: null },
        },
        draft: {
          colour: { to: '#0F766E', seen: 2 },
          'img:logo': { to: 'f00', seen: 0 },
          corners: { to: 'tight', seen: 1 },
        },
      },
    });
    const got = (await readOwnLookAction(ID))!;
    expect(rpc).toHaveBeenCalledExactlyOnceWith('workspace_look_open', {
      p_workspace_id: ID,
    });
    expect(got.look).toMatchObject({
      colour: '#E4572E',
      tone: 'warm',
      by: { colour: { name: 'LIFTER' }, nameEn: { name: 'Salma' } },
      rev: { colour: 3, nameEn: 2, nameAr: 1 },
    });
    expect(got.kept).toEqual({
      colour: { to: '#0F766E', seen: 2 },
      'img:logo': {
        to: `/api/branding/draft-image?workspace=${ID}&role=logo&v=f00`,
        seen: 0,
      },
    });
    expect(JSON.stringify(got)).not.toContain('secret/path');
    expect(JSON.stringify(got)).not.toContain('33333333');
  });

  it.each(['corners', 'tone', 'signin', 'img:mascot', 'img:login-coach'])(
    'never sends the platform’s part %s, not even beside an own one',
    async (part) => {
      const changes = [
        { part: 'colour', to: '#2E7D4F', seen: 1 },
        { part, to: 'warm', seen: 1 },
      ];
      expect(await publishOwnLookAction(ID, changes, {})).toEqual({
        status: 'failed',
      });
      expect(await keepOwnLookAction(ID, changes)).toBe(false);
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it('refuses another workspace, another role, somebody removed and an id that is none', async () => {
    const change = [{ part: 'colour', to: '#2E7D4F', seen: 1 }];
    const all = async (id: string) => [
      await readOwnLookAction(id),
      await publishOwnLookAction(id, change, {}),
      await keepOwnLookAction(id, change),
      await uploadOwnPictureAction(id, 'logo', new File(['x'], 'x'), true),
    ];
    const no = [null, { status: 'failed' }, false, false];
    expect(await all(OTHER)).toEqual(no);
    expect(await all('x')).toEqual(no);
    for (const role of ['trainer', 'sales', 'platform_owner']) {
      actor.role = role;
      expect(await all(ID)).toEqual(no);
    }
    actor.role = 'workspace_owner';
    actor.deleted = true;
    expect(await all(ID)).toEqual(no);
    expect(rpc).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it('publishes only what was changed and says who else changed it', async () => {
    rpc.mockResolvedValue({
      error: null,
      data: {
        status: 'clash',
        parts: [{ part: 'colour', by: 'platform', at }],
      },
    });
    expect(
      await publishOwnLookAction(ID, [{ part: 'colour', to: null, seen: 4 }], {
        nameEn: 2,
      }),
    ).toEqual({
      status: 'clash',
      parts: [{ part: 'colour', name: 'LIFTER', at }],
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith('workspace_look_change', {
      p_workspace_id: ID,
      p_changes: { colour: '#0071E3' },
      p_seen: { nameEn: 2, colour: 4 },
    });
  });

  it('keeps a draft, forgets it with an empty list, and says when it could not', async () => {
    rpc.mockResolvedValue({ error: null, data: { status: 'ok' } });
    expect(await keepOwnLookAction(ID, [])).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith('workspace_look_keep', {
      p_workspace_id: ID,
      p_changes: {},
      p_seen: {},
    });
    rpc.mockResolvedValue({ error: null, data: { status: 'missing_picture' } });
    expect(
      await keepOwnLookAction(ID, [{ part: 'img:logo', to: 'put', seen: 0 }]),
    ).toBe(false);
    rpc.mockRejectedValue(new Error('gone'));
    expect(await keepOwnLookAction(ID, [])).toBe(false);
  });

  it('takes a logo or a banner only, and passes on whether somebody vouched for it', async () => {
    rpc.mockResolvedValue({ error: null, data: { revision: 7 } });
    upload.mockResolvedValue({ ok: false, code: 'forbidden' });
    const file = new File(['x'], 'x.webp');
    expect(await uploadOwnPictureAction(ID, 'mascot', file, true)).toBe(false);
    expect(upload).not.toHaveBeenCalled();
    expect(await uploadOwnPictureAction(ID, 'banner', file, false)).toBe(false);
    expect(upload).toHaveBeenCalledExactlyOnceWith({
      workspaceId: ID,
      expectedRevision: 7,
      assetRole: 'banner',
      file,
      identityOnlyConfirmed: false,
    });
  });
});
