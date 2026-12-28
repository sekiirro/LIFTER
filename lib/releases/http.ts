import { NextResponse } from 'next/server';

export const say = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });

/** Only pages of this app may ask for something to be changed. Every browser in use says where a request comes from. */
export function fromThisApp(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  try {
    return (
      origin !== null && new URL(origin).host === request.headers.get('host')
    );
  } catch {
    return false;
  }
}

export async function bodyOf(
  request: Request,
  most: number,
): Promise<Record<string, unknown> | null> {
  const text = await request.text().catch(() => '');
  if (!text || text.length > most) return null;
  try {
    const body: unknown = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
