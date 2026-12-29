import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const actor = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({
  getActor: async () => actor.current,
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));

import {
  chooseMessageAction,
  createLinkAction,
  saveMessageAction,
} from '../../app/(app)/po-registration-links';
import { GET } from '../../app/api/owner-offers/route';
import { POST } from '../../app/api/po-registration-links/route';
import { ownerOffersFrom } from '../../lib/packages/owner-offers';
import {
  bodyFrom,
  EVERYTHING,
  parseLinksQuery,
  tidy,
} from '../../lib/platform-owner/registration-links';

const ID = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'aB3_-'.repeat(8) + 'xyz';
const PO = { userId: ID, role: 'platform_owner', activeWorkspaceIds: [] };
const SOLD = {
  status: 'ok',
  today: '2026-12-29',
  levels: [],
  offers: [
    {
      id: 'now-on-sale',
      group: ID,
      tier: 2,
      ar: 'عرض',
      en: 'Offer',
      gets_ar: '',
      gets_en: 'A plan',
      market: 'Egypt',
      seasonal: true,
      last: '2027-01-03',
      days: 90,
      months: 3,
      minor: '315000',
      currency: 'EGP',
      bp: 1000,
    },
  ],
};
const input = {
  workspaceId: ID,
  versionId: ID,
  installments: null,
  note: ' Mona ',
  requestKey: ID,
};
beforeEach(() => {
  rpc.mockReset();
  actor.current = PO;
  vi.stubEnv('APP_ORIGIN', 'https://app.example.test');
});

describe('client messages never keep an address', () => {
  it('turns a typed or pasted address, or its secret half, into the Link detail', () => {
    for (const text of [
      `https://app.example.test/register/${TOKEN}`,
      `localhost:3600/register/${TOKEN}`,
      `other-site.test/register/${TOKEN}`,
      TOKEN,
    ])
      expect(tidy([`Hi ${text} now`]), text).toEqual([
        'Hi ',
        { v: 'link' },
        ' now',
      ]);
  });
  it('finds a secret cut into neighbouring pieces', () => {
    const clean = JSON.stringify(
      bodyFrom([TOKEN.slice(0, 20), TOKEN.slice(20), { v: 'link' }]),
    );
    expect(clean).not.toContain(TOKEN.slice(0, 20));
  });
  it('leaves ordinary words, prices and Arabic alone', () => {
    const body = [
      'أهلًا، السعر 1,450 EGP: ',
      { v: 'plan' as const },
      '\n',
      { v: 'link' as const },
    ];
    expect(bodyFrom(body)).toEqual(body);
  });
  it('refuses unknown details, other shapes and a message without the link', () => {
    for (const bad of [
      null,
      'Hi',
      [],
      ['Hi'],
      [{ v: 'commission' }, { v: 'link' }],
      [{ v: 'link', more: 1 }],
      [1, { v: 'link' }],
    ])
      expect(bodyFrom(bad)).toBeNull();
  });
  it('saves only what was cleaned', async () => {
    rpc.mockResolvedValue({ data: 'ok', error: null });
    expect(
      await saveMessageAction({
        id: ID,
        name: 'Mine',
        ar: [TOKEN],
        en: ['x ', TOKEN],
      }),
    ).toBe('ok');
    expect(rpc.mock.calls[0]![1]).toEqual({
      p_id: ID,
      p_name: 'Mine',
      p_ar: [{ v: 'link' }],
      p_en: ['x ', { v: 'link' }],
    });
  });
});

describe('making a link', () => {
  it('sends a hash, and gives the address back once', async () => {
    rpc.mockResolvedValue({ data: { id: ID }, error: null });
    const r = await createLinkAction(input);
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.address).toMatch(
      /^https:\/\/app\.example\.test\/register\/[\w-]{43}$/,
    );
    const sent = JSON.stringify(rpc.mock.calls[0]);
    expect(sent).not.toContain(r.address.slice(-43));
    expect(rpc.mock.calls[0]![1].p_token_hash).toMatch(/^[0-9a-f]{64}$/);
  });
  it.each([
    [{ code: 'P0001', message: 'workspace_full' }, 'full'],
    [{ code: 'P0001', message: 'daily_limit' }, 'daily'],
    [{ code: 'P0001', message: 'unavailable' }, 'unsure'],
    [{ code: '22023', message: 'duplicate_request' }, 'duplicate'],
    [{ code: '22023', message: 'invalid_input' }, 'invalid'],
    [{ code: '42501', message: 'not_permitted' }, 'denied'],
    [{ code: '57014', message: 'timeout' }, 'unsure'],
  ])('reads %j as %s', async (error, status) => {
    rpc.mockResolvedValue({ data: null, error });
    expect(await createLinkAction(input)).toEqual({ status });
  });
  it('brings what is on sale now when the package changed', async () => {
    rpc.mockImplementation(async (name: string) =>
      name === 'owner_offers'
        ? { data: SOLD, error: null }
        : {
            data: null,
            error: { code: '22023', message: 'stale_terms' },
          },
    );
    expect(await createLinkAction(input)).toMatchObject({
      status: 'stale',
      offers: [
        {
          versionId: 'now-on-sale',
          priceMinor: '315000',
          durationMonths: 3,
          lastDay: '2027-01-03',
          tier: { ar: 'Gold', en: 'Gold' },
        },
      ],
    });
  });
  it('is unsure, never sure, when no answer comes', async () => {
    rpc.mockRejectedValue(new Error('gone'));
    expect(await createLinkAction(input)).toEqual({ status: 'unsure' });
  });
  it('asks nothing for bad input or for anyone else', async () => {
    for (const patch of [
      { note: 'x'.repeat(121) },
      { requestKey: 'x' },
      { versionId: null },
      { installments: [{ seq: 1 }] },
    ])
      expect(await createLinkAction({ ...input, ...patch })).toEqual({
        status: 'invalid',
      });
    for (const other of [
      null,
      { ...PO, role: 'trainer' },
      { ...PO, role: 'sales' },
      { ...PO, deleted: true },
      { ...PO, role: 'workspace_owner', deleted: true },
    ]) {
      actor.current = other;
      expect(await createLinkAction(input)).toEqual({ status: 'denied' });
      expect(await chooseMessageAction(null)).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('what is on sale', () => {
  const ask = (ws: string) =>
    GET(new Request(`http://x/api/owner-offers?workspace=${ws}`));
  it('is read for both owners, and for nobody else', async () => {
    rpc.mockResolvedValue({ data: SOLD, error: null });
    for (const role of ['platform_owner', 'workspace_owner']) {
      actor.current = { ...PO, role };
      const r = await ask(ID);
      expect(r.status).toBe(200);
      expect(r.headers.get('cache-control')).toBe('private, no-store');
    }
    rpc.mockClear();
    for (const role of ['sales', 'trainer']) {
      actor.current = { ...PO, role };
      expect((await ask(ID)).status).toBe(403);
    }
    expect(rpc).not.toHaveBeenCalled();
    expect((await ask('x')).status).toBe(400);
  });
  it('tells refused, broken and switched off apart', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    expect((await ask(ID)).status).toBe(403);
    rpc.mockResolvedValue({ data: null, error: { code: 'XX000' } });
    expect((await ask(ID)).status).toBe(503);
    rpc.mockResolvedValue({ data: { status: 'off' }, error: null });
    expect(await (await ask(ID)).json()).toEqual({ status: 'off' });
  });
  it('shows no range at all when one package cannot be read', () => {
    expect(ownerOffersFrom(SOLD)).toMatchObject({ status: 'ok' });
    for (const bad of [
      { minor: '12.5' },
      { minor: 315000 },
      { days: 0 },
      { tier: 4 },
      { last: 'soon' },
      { market: 'Mars' },
    ])
      expect(
        ownerOffersFrom({
          ...SOLD,
          offers: [SOLD.offers[0], { ...SOLD.offers[0], ...bad }],
        }),
        JSON.stringify(bad),
      ).toBeNull();
    for (const bad of [null, 'x', {}, { ...SOLD, today: 'now' }])
      expect(ownerOffersFrom(bad)).toBeNull();
  });
  it('keeps a level’s given name, and LIFTER’s own in Latin letters', () => {
    const all = ownerOffersFrom({
      ...SOLD,
      levels: [
        { tier: 3, locale: 'ar', name: 'النخبة' },
        { tier: 3, locale: 'en', name: null },
      ],
    });
    expect(all).toMatchObject({
      levels: {
        2: { ar: 'Gold', en: 'Gold' },
        3: { ar: 'النخبة', en: 'Platinum' },
      },
    });
  });
});

describe('reading the list', () => {
  const ask = (body: unknown) =>
    POST(
      new Request('http://x/api/po-registration-links', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    );
  it('accepts only the questions the page asks', () => {
    expect(parseLinksQuery(EVERYTHING)).toEqual(EVERYTHING);
    for (const patch of [
      { tab: 'valid' },
      { search: 'x'.repeat(101) },
      { currency: 'usd' },
      { duration: 0 },
      { createdOn: '2026-02-31' },
      { createdOn: '2026-13-01' },
      { page: 0 },
      { sort: 'price' },
    ])
      expect(
        parseLinksQuery({ ...EVERYTHING, ...patch }),
        JSON.stringify(patch),
      ).toBeNull();
  });
  it('finds a market by its Arabic name', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'x' } });
    await ask({ workspaceId: ID, query: { ...EVERYTHING, search: 'مصر' } });
    expect(rpc.mock.calls[0]![1].p_markets).toEqual(['Egypt']);
  });
  it('says no to others, to nonsense, and when it could not read', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'x' } });
    expect((await ask({ workspaceId: ID, query: EVERYTHING })).status).toBe(
      503,
    );
    expect((await ask({ workspaceId: 'x', query: EVERYTHING })).status).toBe(
      400,
    );
    expect((await ask(null)).status).toBe(400);
    actor.current = { ...PO, role: 'trainer' };
    const no = await ask({ workspaceId: ID, query: EVERYTHING });
    expect(no.status).toBe(403);
    expect(no.headers.get('cache-control')).toContain('no-store');
  });
});
