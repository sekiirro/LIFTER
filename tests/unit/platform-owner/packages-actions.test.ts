import { beforeEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({
  actor: vi.fn(),
  session: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ getActor: m.actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: m.session,
}));
import {
  createPackageAction,
  levelNamesAction,
  packageDaysAction,
  publishPackageAction,
  readPackagesAction,
  sellPackageAction,
} from '../../../app/(app)/po-packages';

const ws = '00000000-0000-4000-8000-000000000001';
const offer = '00000000-0000-4000-8000-000000000002';
const seen = '00000000-0000-4000-8000-000000000003';
const terms = {
  en: 'Gold',
  ar: 'جولد',
  getsEn: '',
  getsAr: '',
  minor: 270000,
  currency: 'EGP',
  bp: 500,
};
const place = {
  market: 'Egypt',
  kind: 'Year-round',
  level: 2,
  days: 90,
  months: 3,
  onSale: true,
} as const;
const page = {
  status: 'ok',
  today: '2026-12-27',
  rate: 500,
  levels: [],
  groups: [],
  offers: [],
};
const answers = (write: unknown, read: unknown = { data: page, error: null }) =>
  m.rpc.mockImplementation(async (name: string) =>
    name === 'po_packages_page' ? read : write,
  );
beforeEach(() => {
  vi.resetAllMocks();
  m.actor.mockResolvedValue({
    userId: ws,
    role: 'platform_owner',
    activeWorkspaceIds: [],
  });
  m.session.mockResolvedValue({ rpc: m.rpc });
  answers({ data: { status: 'ok', offer }, error: null });
});
const writes = () => [
  publishPackageAction(ws, offer, seen, terms),
  createPackageAction(ws, place, terms),
  sellPackageAction(ws, offer, seen, true),
  packageDaysAction(ws, 'Egypt', { from: '2026-12-01', to: null }),
  levelNamesAction(ws, [{ tier: 1, locale: 'en', name: 'Start' }]),
];

describe('what the Platform Owner can change on Packages', () => {
  it.each(['workspace_owner', 'sales', 'trainer', null])(
    'stops %s before the database',
    async (role) => {
      m.actor.mockResolvedValue({ userId: ws, role, activeWorkspaceIds: [ws] });
      for (const r of await Promise.all(writes()))
        expect(r).toEqual({ ok: false, why: 'denied' });
      expect(await readPackagesAction(ws)).toBeNull();
      expect(m.session).not.toHaveBeenCalled();
    },
  );
  it('answers each change with the page as it is after it', async () => {
    for (const r of await Promise.all(writes()))
      expect(r).toMatchObject({
        ok: true,
        shop: { today: '2026-12-27', packs: [] },
      });
  });
  it('sends money as text and the version that was seen', async () => {
    await publishPackageAction(ws, offer, seen, {
      ...terms,
      minor: 999_999_999_900,
    });
    expect(m.rpc).toHaveBeenCalledWith('po_package_publish', {
      p_workspace_id: ws,
      p_offer_id: offer,
      p_seen: seen,
      p_terms: {
        en: 'Gold',
        ar: 'جولد',
        gets_en: '',
        gets_ar: '',
        minor: '999999999900',
        currency: 'EGP',
        bp: '500',
      },
    });
  });
  it('refuses what cannot be a change, without asking', async () => {
    const no = { ok: false, why: 'refused' };
    expect(await publishPackageAction('x', offer, seen, terms)).toEqual(no);
    expect(await publishPackageAction(ws, 'x', seen, terms)).toEqual(no);
    expect(
      await publishPackageAction(ws, offer, seen, { ...terms, minor: 1.5 }),
    ).toEqual(no);
    expect(await createPackageAction(ws, null as never, terms)).toEqual(no);
    expect(await sellPackageAction(ws, offer, seen, 'yes' as never)).toEqual(
      no,
    );
    expect(
      await packageDaysAction(ws, 'Egypt', { from: 'soon', to: null }),
    ).toEqual(no);
    expect(await levelNamesAction(ws, [])).toEqual(no);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it('tells apart a no, somebody else, and no answer at all', async () => {
    const go = () => publishPackageAction(ws, offer, seen, terms);
    answers({ data: { status: 'changed_elsewhere' }, error: null });
    expect(await go()).toMatchObject({
      ok: false,
      why: 'changed',
      shop: { packs: [] },
    });
    answers({ data: { status: 'invalid_input' }, error: null });
    expect(await go()).toMatchObject({ ok: false, why: 'refused' });
    answers({ data: null, error: { code: '42501' } });
    expect(await go()).toEqual({ ok: false, why: 'denied' });
    answers({ data: null, error: { code: '40001' } });
    expect(await go()).toEqual({ ok: false, why: 'failed' });
    answers({ data: null, error: { code: '', message: 'fetch failed' } });
    expect(await go()).toEqual({ ok: false, why: 'unsure' });
    /* It was written, and the page could not be read after it: never called a failure. */
    answers(
      { data: { status: 'ok' }, error: null },
      { data: null, error: { code: 'x' } },
    );
    expect(await go()).toEqual({ ok: false, why: 'unsure' });
  });
});
