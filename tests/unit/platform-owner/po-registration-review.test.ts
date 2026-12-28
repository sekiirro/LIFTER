// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aboutFrom,
  lookUp,
  pageFrom,
  roomFrom,
  type Query,
  type Reading,
  queryFrom,
} from '../../../lib/platform-owner/registration-approvals';
import {
  follow,
  listFrom,
  listHref,
  remember,
  reviewHref,
  takeBox,
  trail,
} from '../../../components/po/approval-detail/place';
import {
  visitTo,
  type ReviewPort,
} from '../../../components/po/approval-detail/visit';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const twin = {
  client_id: 'b',
  name: 'محمد أحمد',
  signup_time: '2026-12-20T08:00:00Z',
  approval_state: 'rejected',
  package_name: 'Transform 12',
  first_amount_minor: '150000',
  currency: 'EGP',
};
const about = (more = {}) => ({
  status: 'ok',
  twins: [twin],
  coach_state: null,
  coach_name: null,
  ...more,
});

describe('what is known about the person beside their registration', () => {
  it('reads who shares the name, and where they stand', () => {
    expect(aboutFrom(about())!.twins).toMatchObject([
      { id: 'b', tab: 'rejected' },
    ]);
  });

  it('never turns a damaged or refused answer into “nobody has this name”', () => {
    for (const bad of [
      null,
      {},
      { status: 'not_permitted' },
      about({ twins: undefined }),
      about({ twins: [{ ...twin, first_amount_minor: 1500 }] }),
      about({ twins: [{ ...twin, approval_state: 'unknown' }] }),
      about({ coach_state: 'maybe' }),
    ])
      expect(aboutFrom(bad), JSON.stringify(bad)).toBeNull();
  });

  it('tells apart a coach, a choice still being made, and nobody', () => {
    const coach = (state: string | null, name: string | null = null) =>
      aboutFrom(about({ coach_state: state, coach_name: name }))!.coach;
    expect(coach('assigned', 'Omar')).toEqual({
      state: 'assigned',
      name: 'Omar',
    });
    expect(coach('waiting')).toEqual({ state: 'waiting' });
    expect(coach('none')).toEqual({ state: 'none' });
    expect(coach(null)).toBeNull();
  });

  it('knows the seats only from whole numbers', () => {
    expect(roomFrom(null)).toBeNull();
    expect(roomFrom({ status: 'not_permitted' })).toBeNull();
  });
});

describe('the list', () => {
  const answer = (twins: unknown) => ({
    status: 'ok',
    tab: 'pending-approval',
    page: 1,
    matched: 0,
    totals: { pending: 0, approved: 0, rejected: 0 },
    packages: [],
    currencies: [],
    pending_first_payments: [],
    items: [],
    stories: [],
    twins,
  });
  it('takes the shared names from the database, not from the rows it shows', () => {
    expect(pageFrom(answer(['x']), 5)!.list.twins).toEqual(['x']);
  });
  it('looks one person up only when the address asks for nothing else', () => {
    const at = (q: string) => {
      const p = new URLSearchParams(q);
      return lookUp((k) => p.get(k));
    };
    expect(at('review=a')).toBe(true);
    expect(at('review=a&tab=approved')).toBe(true);
    for (const f of ['q=m', 'package=p', 'currency=USD', 'page=2'])
      expect(at(`review=a&${f}`), f).toBe(false);
  });
});

const filtered: Query = {
  tab: 'approved',
  q: 'محمد',
  pkg: 'Strength and Fitness',
  currency: 'EGP',
  sort: 'oldest',
  page: 3,
};
describe('the way there and back', () => {
  it('carries the whole list in the address, and returns to exactly that', () => {
    const p = new URL(reviewHref('w', 'a', filtered), 'http://x').searchParams;
    expect(listFrom((k) => p.get(k))).toEqual(filtered);
    const back = new URL(listHref('w', filtered, 'a'), 'http://x').searchParams;
    expect(back.get('review')).toBe('a');
    expect(back.get('package')).toBe('Strength and Fitness');
  });
  it('claims no place in a list for someone opened from elsewhere', () => {
    const p = new URL(reviewHref('w', 'a', null), 'http://x').searchParams;
    expect(listFrom((k) => p.get(k))).toBeNull();
  });
  it('comes back to whoever was looked at last', () => {
    document.body.innerHTML = '<ul><li><a id="go"></a></li></ul>';
    remember('a', document.getElementById('go')!);
    follow('b');
    expect(trail.left!.id).toBe('b');
    expect(takeBox()).not.toBeNull();
    expect(takeBox()).toBeNull();
  });
});

describe('one visit', () => {
  const reading = {
    list: { tab: filtered.tab, page: filtered.page },
    stories: [],
  } as unknown as Reading;
  const port = (): ReviewPort => ({
    ways: { resume: true, seats: true, correct: true },
    list: vi.fn(async () => reading),
    detail: vi.fn(async () => null),
    approve: vi.fn(async () => ({ status: 'ok' }) as never),
    reject: vi.fn(async () => ({ status: 'ok' }) as never),
    about: vi.fn(async () => null),
    room: vi.fn(async () => null),
  });
  let visit: ReturnType<typeof visitTo>;
  beforeEach(() => {
    visit = visitTo(port());
  });
  it('shows a list again at once, but only the very same list', async () => {
    await visit.port.list(filtered);
    expect(visit.list(filtered)).toBe(reading);
    expect(visit.list({ ...filtered, page: 1 })).toBeNull();
  });
  it('keeps the list that answered a link to one person as what it is, not as what was asked', async () => {
    const usual = queryFrom(() => null);
    visit.keep(usual, {
      ...reading,
      list: { tab: 'approved', page: 2 },
    } as unknown as Reading);
    expect(visit.list(usual)).toBeNull();
    expect(
      visit.list({ ...usual, tab: 'approved', sort: 'newest', page: 2 }),
    ).not.toBeNull();
  });
  it('forgets every list once a decision is sent', async () => {
    await visit.port.list(filtered);
    await visit.port.reject('a', 'k');
    expect(visit.list(filtered)).toBeNull();
  });
});
