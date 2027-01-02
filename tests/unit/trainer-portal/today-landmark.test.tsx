import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ locale: 'ar', dir: 'rtl', m: {} }),
}));

import { TodayUnavailable } from '../../../components/tp/today/TodayStates';
import { TodayWaiting } from '../../../components/tp/today/TodayWaiting';

/** "Skip to content" and screen readers look for exactly one main part, also while Today waits or cannot be shown. */
describe('Today has one main part', () => {
  it.each([
    ['waiting', <TodayWaiting key="w" />],
    ['failed', <TodayUnavailable key="e" reason="error" />],
    ['no longer theirs', <TodayUnavailable key="r" reason="revoked" />],
    ['no gym', <TodayUnavailable key="n" reason="noWorkspace" />],
  ])('%s', (_, page) => {
    expect(renderToStaticMarkup(page).match(/<main\b/g)).toHaveLength(1);
  });
});
