import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware } from '../../middleware';

describe('R-NOTFOUND-200 middleware forwards the request URL to the layout', () => {
  it('overwrites client-supplied gate headers with the real path and search', async () => {
    const request = new NextRequest(
      'http://localhost/api/health?workspace=bad',
      {
        headers: {
          'x-lifter-pathname': '/spoofed',
          'x-lifter-search': 'spoofed=1',
        },
      },
    );
    const response = await middleware(request);
    expect(response.headers.get('x-middleware-request-x-lifter-pathname')).toBe(
      '/api/health',
    );
    expect(response.headers.get('x-middleware-request-x-lifter-search')).toBe(
      'workspace=bad',
    );
  });
});
