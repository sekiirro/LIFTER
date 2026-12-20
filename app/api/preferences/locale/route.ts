import { NextResponse } from 'next/server';
import { createSessionClient } from '../../../../lib/supabase/server';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'invalid_json' },
      { status: 400 },
    );
  }

  const locale =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as { locale?: unknown }).locale
      : undefined;

  if (locale !== 'en' && locale !== 'ar') {
    return NextResponse.json(
      { ok: false, error: 'invalid_locale' },
      { status: 400 },
    );
  }

  try {
    const client = await createSessionClient();
    if (!client) {
      return NextResponse.json({ ok: true, persisted: false });
    }
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ ok: true, persisted: false });
    }
    const updated = await client.auth.updateUser({ data: { locale } });
    return NextResponse.json({ ok: true, persisted: !updated.error });
  } catch {
    return NextResponse.json({ ok: true, persisted: false });
  }
}
