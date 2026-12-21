// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../../app/(app)/packages/actions', () => ({
  publishPackageVersion: vi.fn(),
  setPackageOfferAvailable: vi.fn(),
  initializePackageCategories: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock('../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ locale: 'en', dir: 'ltr' }),
}));

import { PackagesStudio } from '../../components/po/packages/PackagesStudio';
import type { PackageStudioData } from '../../lib/platform-owner/packages';

const sampleData: PackageStudioData = {
  workspaceId: 'w1',
  workspaceName: 'WS',
  categories: [{ id: 'c1', market: 'Egypt', type: 'Year-round' }],
  offers: [],
  versions: [],
  tierNames: {
    1: { ar: 'أساسي', en: 'Basic' },
    2: { ar: 'متقدم', en: 'Plus' },
    3: { ar: 'احترافي', en: 'Pro' },
  },
};

describe('PackagesStudio initial render visibility', () => {
  it('renders SSR markup visible without inline opacity:0', () => {
    const html = renderToStaticMarkup(<PackagesStudio data={sampleData} />);
    expect(html).toContain('data-packages-page=""');
    expect(html).not.toMatch(/opacity\s*:\s*0/i);
  });

  it('renders client initial mount visible without inline opacity:0 or transform', () => {
    const { container } = render(<PackagesStudio data={sampleData} />);
    const main = container.querySelector('main[data-packages-page]');
    expect(main).not.toBeNull();
    expect(main?.getAttribute('style') ?? '').not.toMatch(/opacity\s*:\s*0/i);
    expect(window.getComputedStyle(main!).opacity).not.toBe('0');
  });

  it('uses a CSS-only entrance animation that respects prefers-reduced-motion', () => {
    const css = readFileSync(
      resolve(process.cwd(), 'components/po/packages/packages.css'),
      'utf8',
    );
    expect(css).toContain('@keyframes po-pk-enter');
    expect(css).toMatch(
      /\.po-pk\s*\{[^}]*animation:\s*po-pk-enter\s+200ms\s+cubic-bezier\(0\.22,\s*1,\s*0\.36,\s*1\);/s,
    );
    expect(css).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.po-pk\s*\{[^}]*animation:\s*none;/s,
    );
  });
});
