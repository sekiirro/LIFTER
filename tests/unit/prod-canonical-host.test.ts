import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware } from '../../middleware';

describe('S96-PO-12 canonical production host', () => {
  it('permanently redirects www.lifterclub.io to the apex, keeping path and query', async () => {
    const response = await middleware(
      new NextRequest('https://www.lifterclub.io/register/abc?x=1'),
    );
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(
      'https://lifterclub.io/register/abc?x=1',
    );
  });

  it('does not redirect the apex or other hosts', async () => {
    for (const url of [
      'https://lifterclub.io/api/health',
      'http://localhost/api/health',
    ]) {
      const response = await middleware(new NextRequest(url));
      expect(response.headers.get('location')).toBeNull();
    }
  });
});
