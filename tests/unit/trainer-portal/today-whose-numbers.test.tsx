import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ query: '', locale: 'en' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh() {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(at.query),
}));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({
    locale: at.locale,
    dir: at.locale === 'ar' ? 'rtl' : 'ltr',
    m: {},
  }),
}));

import { TodayView } from '../../../components/tp/today/TodayView';
import { showcaseToday } from '../../../lib/trainer-portal/fixtures';
import type { TodayData } from '../../../lib/trainer-portal/model';

const summary = (data: TodayData) =>
  /<p class="tp-today-summary"[^>]*>(.*?)<\/p>/
    .exec(renderToStaticMarkup(<TodayView data={data} />))![1]!
    .replace(/<[^>]+>/g, '')
    .trim();

describe('whose numbers Today says', () => {
  beforeEach(() => Object.assign(at, { query: '', locale: 'en' }));
  const mine = showcaseToday('busy', 'en');

  it('a coach with clients reads their own', () => {
    expect(summary(mine)).toMatch(/^\d+ overdue/);
  });
  it('a coach without clients is told so, and the gym’s numbers are called the gym’s', () => {
    const none = {
      ...mine,
      hasAssignments: false,
      items: mine.items.map((i) => ({ ...i, mine: false })),
    };
    expect(summary(none)).toMatch(
      /^You have no clients in this gym yet\. In the whole gym: \d+ overdue/,
    );
    expect(renderToStaticMarkup(<TodayView data={none} />)).toContain(
      'The gym’s queue',
    );
    at.locale = 'ar';
    expect(summary(none)).toContain('لسه مفيش عملاء ليك');
    expect(summary(none)).toContain('في الجيم كله:');
  });
  it('the whole workspace chosen: the numbers are the gym’s', () => {
    at.query = 'scope=all';
    expect(summary(mine)).toMatch(/^In the whole gym: \d+ overdue/);
  });
});
