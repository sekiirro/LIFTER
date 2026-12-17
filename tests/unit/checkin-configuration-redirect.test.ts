import { beforeEach, describe, expect, it, vi } from 'vitest';

const redirectMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ redirect: redirectMock }));

import LegacyCheckinsRedirect from '../../app/(app)/(gated)/check-ins/page';

describe('S87-PO-11 C4 legacy check-ins route', () => {
  beforeEach(() => redirectMock.mockClear());

  it('redirects to Forms sending rules without rendering a second settings page', () => {
    LegacyCheckinsRedirect();

    expect(redirectMock).toHaveBeenCalledOnce();
    expect(redirectMock).toHaveBeenCalledWith('/forms?tab=rules');
  });
});
