import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomInt, randomUUID } from 'node:crypto';
import type { Context } from './registration-approval-operations-fixture';
import { clientContext } from './registration-approval-operations-fixture';
import { sql } from './harness';

const db = sql();
let f: Context;
beforeAll(async () => {
  f = await clientContext();
});
afterAll(async () => {
  try {
    await db.unsafe(
      'drop trigger if exists w6_manual_client_unknown_unique on auth.users',
    );
    await db.unsafe(
      'drop function if exists app_private.w6_manual_client_unknown_unique()',
    );
    // Fixture clients stay: their audit trail lives on governance tables that
    // forbid deletes, and every integration stack is disposable.
  } finally {
    await db.end();
  }
});

function fields(tag: string) {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const email = `w6-${tag}-${suffix}@example.test`;
  return {
    name: 'W6 Manual Client',
    date_of_birth: '1990-04-12',
    username: `w6_${suffix}`,
    telegram_username: '',
    email,
    phone: `+2010${String(randomInt(0, 100_000_000)).padStart(8, '0')}`,
    password: 'Manual9!SyntheticPassword',
  };
}

async function create(inputFields: ReturnType<typeof fields>) {
  const result = await f.po.client.rpc('manual_client_create', {
    request: {
      workspace_id: f.wsA.id,
      package_version_id: f.p.versionId,
      fields: inputFields,
      installments: null,
    },
  });
  expect(result.error).toBeNull();
  return result.data as { status: string; field?: string };
}

describe('manual_client_create duplicate field result', () => {
  it.each(['email', 'phone', 'username'] as const)(
    'reports %s for its recognized unique constraint',
    async (field) => {
      const original = fields(`original-${field}`);
      expect(await create(original)).toMatchObject({ status: 'ok' });
      const duplicate = fields(`duplicate-${field}`);
      duplicate[field] = original[field];
      expect(await create(duplicate)).toEqual({ status: 'duplicate', field });
    },
  );

  it('keeps an unrecognized unique violation on the bare duplicate response', async () => {
    try {
      await db.unsafe(`
        create or replace function app_private.w6_manual_client_unknown_unique()
        returns trigger language plpgsql security definer set search_path = '' as $$
        begin
          if new.email like 'w6-unknown-%@example.test' then
            raise unique_violation using message = 'W6 synthetic unique violation', constraint = 'w6_unknown_constraint';
          end if;
          return new;
        end $$;
        create trigger w6_manual_client_unknown_unique
          before insert on auth.users for each row
          execute function app_private.w6_manual_client_unknown_unique();
      `);
      expect(await create(fields('unknown'))).toEqual({ status: 'duplicate' });
    } finally {
      await db.unsafe(
        'drop trigger if exists w6_manual_client_unknown_unique on auth.users',
      );
      await db.unsafe(
        'drop function if exists app_private.w6_manual_client_unknown_unique()',
      );
    }
  });
});
