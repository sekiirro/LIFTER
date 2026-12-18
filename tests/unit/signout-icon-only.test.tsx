import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('../../app/(app)/actions', () => ({ signOut: vi.fn() }));

import { SignOutForm } from '../../components/auth/SignOutForm';

describe('collapsed sidebar sign out', () => {
  it('keeps the control icon-only and exposes its accessible label', () => {
    const html = renderToStaticMarkup(
      <SignOutForm
        label="Sign out"
        failureLabel="Something went wrong"
        pendingLabel="Loading"
        iconOnly
      />,
    );

    expect(html).toContain('aria-label="Sign out"');
    expect(html).toContain('title="Sign out"');
    expect(html).toContain('sr-only">Sign out</span>');
    expect(html).toContain('<svg');
  });
});
