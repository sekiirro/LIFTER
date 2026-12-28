import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandScope } from '../../components/ui/BrandScope';
import { mapPlanRpcError } from '../../lib/plans/client-contract';
import {
  OFFERED_PRESETS,
  SURFACE_TINT,
  THEME_PRESETS,
  parsePublishedTheme,
} from '../../lib/platform-owner/themes';
import {
  parseClientStats,
  parseHistory,
  parseRoom,
} from '../../lib/platform-owner/workspace-studio';
import {
  changesFrom,
  lookFrom,
  publishersOf,
  sectionFrom,
  seenFrom,
  yearFrom,
} from '../../lib/platform-owner/workspace-studio-model';
import { signupResult } from '../../lib/client-accounts/results';
import { mapRegistrationError } from '../../lib/registration-links/results';
import { deriveBrand, contrastRatio } from '../../lib/design/color';

describe('Workspace Studio contract', () => {
  it('says a full workspace is full, never that the link may exist', () => {
    expect(
      mapRegistrationError({ code: 'P0001', message: 'workspace_full' }),
    ).toEqual({ status: 'workspace_full' });
    expect(mapRegistrationError({ code: 'P0001', message: 'x' })).toEqual({
      status: 'unavailable',
    });
  });

  it('tells the coach that a start was refused for lack of a seat', () => {
    expect(
      mapPlanRpcError({ code: 'P0001', message: 'capacity_reached' }),
    ).toEqual({ status: 'capacity_reached' });
  });

  it('paints the background tone behind the cards, not on them', () => {
    const style = renderToStaticMarkup(
      <BrandScope backgroundTone="warm">page</BrandScope>,
    );
    expect(style).toContain('--bg-grouped:');
    expect(style).toContain(SURFACE_TINT.warm.light);
    expect(style).not.toContain('--bg-grouped-secondary');
    expect(style).not.toContain('--bg-secondary');
  });

  it('keeps every saved preset valid and offers ten that read clearly', () => {
    for (const preset of THEME_PRESETS)
      expect(
        parsePublishedTheme({
          presetId: preset.id,
          color: preset.color,
          cornerStyle: 'soft',
          backgroundTone: 'warm',
        }).presetId,
      ).toBe(preset.id);
    expect(OFFERED_PRESETS).toHaveLength(10);
    for (const id of OFFERED_PRESETS) {
      const color = THEME_PRESETS.find((p) => p.id === id)!.color;
      const brand = deriveBrand(color as `#${string}`);
      for (const mode of ['light', 'dark'] as const)
        expect(
          contrastRatio(brand[mode].fill, brand[mode].onFill),
          `${id} ${mode}`,
        ).toBeGreaterThanOrEqual(4.5);
    }
  });

  const none = {
    clients: 0,
    active: 0,
    expiring: 0,
    frozen: 0,
    expired: 0,
    awaiting_activation: 0,
    pending_approval: 0,
    other: 0,
  };
  const stats = {
    status: 'ok',
    as_of: '2026-12-24T10:00:00Z',
    totals: { ...none, clients: 3, active: 3 },
    coaches: [
      {
        user_id: 'a',
        name: 'Salma',
        counts: { ...none, clients: 2, active: 2 },
      },
    ],
    without_coach: { ...none, clients: 1, active: 1 },
    ending_days: [],
    seats: { limit: 3, used: 3, free: 0, full: true },
  };

  it('refuses figures that do not add up', () => {
    expect(parseClientStats(stats)?.coaches[0]?.counts.clients).toBe(2);
    expect(parseClientStats({ ...stats, without_coach: none })).toBeNull();
    expect(
      parseClientStats({ ...stats, totals: { ...stats.totals, frozen: 1 } }),
    ).toBeNull();
  });

  it('keeps a change without an author as it is', () => {
    const row = {
      id: 7,
      at: '2026-12-24T10:00:00Z',
      action: 'workspace_limits.changed',
      actor: null,
      subject: null,
      details: {},
    };
    expect(
      parseHistory({ status: 'ok', rows: [row], more: false, months: null })
        ?.rows[0]?.actor,
    ).toBeNull();
    expect(
      parseHistory({ status: 'ok', rows: [{ ...row, at: 1 }], more: false }),
    ).toBeNull();
  });

  it('reads the room in a workspace, limited or not', () => {
    const room = {
      status: 'ok',
      limit: null,
      used: 4,
      free: null,
      full: false,
      waiting: 1,
      open_links: 2,
    };
    expect(parseRoom(room)).toMatchObject({
      limit: null,
      full: false,
      openLinks: 2,
    });
    expect(parseRoom({ ...room, full: 'no' })).toBeNull();
  });

  it('tells somebody with a good link that the workspace is full, in both languages', () => {
    const en = signupResult('workspace_full', 'en').message;
    const ar = signupResult('workspace_full', 'ar').message;
    expect(en).toMatch(/contact your coach/i);
    expect(ar).toContain('الكوتش');
    expect(en).not.toBe(signupResult('invalid', 'en').message);
  });

  it('opens the right section from addresses written before this page', () => {
    expect(sectionFrom('capacity')).toBe('seats');
    expect(sectionFrom('people')).toBe('team');
    expect(sectionFrom('appearance')).toBe('appearance');
    expect(sectionFrom(null)).toBe('overview');
    expect(sectionFrom('x')).toBe('overview');
  });

  const month = (over: object = {}) => ({
    month: '2026-12',
    open: true,
    joined: 3,
    egp_minor: '12550',
    apart: [],
    payments: 0,
    rates: 0,
    ...over,
  });
  const year = (last: object) => ({
    status: 'ok',
    as_of: '2026-12-24T10:00:00Z',
    today: '2026-12-24',
    months: [
      ...Array.from({ length: 11 }, () =>
        month({ open: false, joined: 0, egp_minor: '0' }),
      ),
      last,
    ],
    same_point: null,
  });

  it('keeps money without a rate apart, and months before the opening empty', () => {
    const got = yearFrom(
      year(
        month({
          apart: [{ currency: 'USD', amount_minor: '1889900' }],
          payments: 11,
          rates: 1,
        }),
      ),
    )!;
    expect(got.months[0]!.joined).toBeNull();
    expect(got.months[11]).toMatchObject({
      joined: 3,
      egp: 125.5,
      apart: { money: ['18,899 USD'], payments: 11, rates: 1 },
    });
    expect(got.same).toBeNull();
  });

  it('refuses a year that is not exactly twelve whole months', () => {
    expect(yearFrom({ ...year(month()), months: [month()] })).toBeNull();
    expect(yearFrom(year(month({ egp_minor: '1.5' })))).toBeNull();
    expect(yearFrom(year(month({ joined: -1 })))).toBeNull();
  });

  const row = (id: number, action: string, at: string, details = {}) => ({
    id,
    at,
    action,
    actor: { id: 'a', name: 'Mariam' },
    subject: null,
    details,
  });

  it('tells one publish as one change, and two as two', () => {
    const theme = {
      before: { color: '#0071E3', corner_style: 'standard' },
      after: { color: '#0F766E', corner_style: 'soft' },
    };
    const got = changesFrom([
      row(9, 'po_login.published', '2026-12-24T10:00:02Z', { style: 'coach' }),
      row(8, 'po_assets.published', '2026-12-24T10:00:01Z', {
        added: ['mascot'],
        replaced: [],
        removed: ['chef-ready'],
      }),
      row(7, 'po_theme.published', '2026-12-24T10:00:01Z', theme),
      row(6, 'branding.published', '2026-12-24T10:00:00Z'),
      row(5, 'po_theme.published', '2026-12-24T09:59:00Z', theme),
    ]);
    expect(got).toHaveLength(2);
    expect(got[0]!.what).toEqual({
      on: 'look',
      colour: { from: null, to: '#0F766E' },
      corners: { from: 'standard', to: 'rounded' },
      images: 2,
      signin: 'coach',
    });
  });

  it('says how many accounts a lower limit deleted, and skips records of nothing', () => {
    const got = changesFrom([
      row(3, 'workspace_limits.changed', '2026-12-24T10:00:00Z', {
        before: { max_clients: 9, max_trainers: null, max_sales: 2 },
        after: { max_clients: 7, max_trainers: null, max_sales: 3 },
        deleted_clients: 2,
      }),
      row(2, 'workspace_features.changed', '2026-12-24T09:00:00Z', {
        before: { refunds: true, freezes: true },
        after: { refunds: true, freezes: false },
      }),
    ]);
    expect(got.map((c) => c.what)).toEqual([
      { on: 'seats', kind: 'clients', from: 9, to: 7, deleted: 2 },
      { on: 'seats', kind: 'sales', from: 2, to: 3 },
      { on: 'feature', id: 'freezes', to: false },
    ]);
  });

  it('reads the published look, and hands the server back only what it compares', () => {
    const raw = {
      status: 'ok',
      theme: {
        color: '#0F766E',
        corner_style: 'soft',
        background_tone: 'warm',
      },
      brand_color: '#0F766E',
      names: { en: 'Nile', ar: '' },
      alt: { en: 'A gym', ar: '' },
      parts: {
        colour: { v: 3, at: '2026-12-26T10:00:00Z', by: 'owner-1' },
        tone: { v: 1, at: '2026-12-25T10:00:00Z', by: null },
        broken: { v: 'x' },
      },
      login: 'smoke',
      images: {
        logo: { stamp: 'aaa', object: 'secret/path' },
        mascot: { stamp: 'bbb', object: 'secret/path' },
        unknown: { stamp: 'ccc' },
      },
    };
    expect(publishersOf(raw)).toEqual(['owner-1']);
    expect(
      lookFrom(
        raw,
        (slot, stamp) => `${slot}-${stamp}`,
        (id) => `name of ${id}`,
      ),
    ).toEqual({
      names: { en: 'Nile', ar: '' },
      alt: { en: 'A gym', ar: '' },
      /* Only what somebody else published carries a name. Every part carries its version. */
      by: { colour: { name: 'name of owner-1', at: '2026-12-26T10:00:00Z' } },
      rev: { colour: 3, tone: 1 },
      colour: '#0F766E',
      corners: 'rounded',
      tone: 'warm',
      signin: 'smoke',
      images: { logo: 'logo-aaa', mascot: 'mascot-bbb' },
    });
    const seen = seenFrom({ ...raw, images: { mascot: raw.images.mascot } })!;
    expect(seen.images).toEqual({ mascot: 'bbb' });
    expect(JSON.stringify(seen)).not.toContain('secret');
  });
});
