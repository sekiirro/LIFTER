import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clientContext,
  sql,
  type ClientContext,
} from './client-accounts-fixture';
import { cleanupAllowed } from './support/safety';

const CAIRO_WORKSPACE_ID = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
let f: ClientContext;
let installedByTest = false;

beforeAll(async () => {
  f = await clientContext();
  const stack = process.env.LIFTER_SUPABASE_STACK;
  if (stack === 'c' || !cleanupAllowed(process.env)) {
    throw new Error(
      'BE16 fixture install requires a disposable non-C local stack',
    );
  }

  const db = sql();
  try {
    const [row] = await db`
      select pg_catalog.to_regprocedure(
        'public.be16_fixture_backdate_cairo_checkin(uuid,uuid,integer)'
      ) is not null as installed`;
    if (row?.installed) return;

    const fixture = readFileSync(
      path.resolve(process.cwd(), 'supabase/fixtures/be16-cairo-fixture.sql'),
      'utf8',
    );
    await db.unsafe(fixture);
    installedByTest = true;
  } finally {
    await db.end();
  }
});

afterAll(async () => {
  if (!installedByTest) return;
  const db = sql();
  try {
    await db`drop function if exists public.be16_fixture_backdate_cairo_checkin(uuid,uuid,integer)`;
  } finally {
    await db.end();
  }
});

describe('BE-16 Cairo late fixture guard', () => {
  it('denies an authenticated non-fixture caller on the fixture workspace', async () => {
    const db = sql();
    let code: string | undefined;
    try {
      await db.begin(async (tx) => {
        await tx`select set_config(
          'request.jwt.claims',
          ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},
          true
        )`;
        await tx`set local role authenticated`;
        try {
          await tx.savepoint(async (sp) => {
            await sp`
              select public.be16_fixture_backdate_cairo_checkin(
                ${CAIRO_WORKSPACE_ID}::uuid,
                ${randomUUID()}::uuid,
                26
              )`;
          });
        } catch (error) {
          code = (error as { code?: string }).code;
        }
      });
    } finally {
      await db.end();
    }

    expect(code).toBe('42501');
  });
});
