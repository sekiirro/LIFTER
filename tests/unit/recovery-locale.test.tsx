import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cookieValue = vi.hoisted(() => ({ locale: 'ar' }));

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: cookieValue.locale }) }),
}));
vi.mock('../../components/auth/SmokeAuthPreferences', () => ({
  SmokeAuthPreferences: () => null,
}));
vi.mock('../../app/auth/recovery/RecoveryForm', () => ({
  RecoveryForm: () => null,
}));

import { LocaleProvider } from '../../lib/i18n/LocaleProvider';
import RecoveryPage from '../../app/auth/recovery/page';

describe('recovery link locale', () => {
  beforeEach(() => {
    cookieValue.locale = 'ar';
  });

  it('uses the link locale over the root locale provider initialized from the cookie', async () => {
    const page = await RecoveryPage({
      searchParams: Promise.resolve({ locale: 'en' }),
    });
    const html = renderToStaticMarkup(
      <LocaleProvider initialLocale="ar">{page}</LocaleProvider>,
    );

    expect(html).toContain('data-lifter-brand="" dir="ltr"');
    expect(html).toContain('Where Champions Are Built.');
  });
});
