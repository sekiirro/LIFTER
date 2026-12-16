import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import type { EligibleEmployee } from './payroll';

export const PAYROLL_SEARCH_PAGE_SIZE = 50;
export const PAYROLL_SEARCH_MAX_TEXT = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PayrollEmployeeSearchResult =
  | { ok: true; items: EligibleEmployee[]; next: string | null }
  | { ok: false; code: 'denied' | 'invalid_input' | 'unavailable' };

export function encodePayrollCursor(displayName: string, userId: string) {
  return Buffer.from(JSON.stringify([displayName, userId])).toString(
    'base64url',
  );
}

export function decodePayrollCursor(
  cursor: string | null | undefined,
): { name: string; userId: string } | null | 'invalid' {
  if (cursor == null || cursor === '') return null;
  if (cursor.length > 2048) return 'invalid';
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string' &&
      UUID.test(parsed[1])
    ) {
      return { name: parsed[0], userId: parsed[1] };
    }
  } catch {
    // fall through
  }
  return 'invalid';
}

/** PO-only paged name search over trainer/sales staff. No salary data is read. */
export async function searchPayrollEmployees(input: {
  text?: string | null;
  cursor?: string | null;
}): Promise<PayrollEmployeeSearchResult> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') {
    return { ok: false, code: 'denied' };
  }
  const text = (input.text ?? '').trim();
  const cursor = decodePayrollCursor(input.cursor);
  if (text.length > PAYROLL_SEARCH_MAX_TEXT || cursor === 'invalid') {
    return { ok: false, code: 'invalid_input' };
  }
  const client = await createSessionClient();
  if (!client) return { ok: false, code: 'unavailable' };

  const { data, error } = await client.rpc('po_search_payroll_employees', {
    p_text: text || null,
    p_after_name: cursor ? cursor.name : null,
    p_after_user: cursor ? cursor.userId : null,
    p_limit: PAYROLL_SEARCH_PAGE_SIZE + 1,
  });
  if (error) {
    return {
      ok: false,
      code: error.code === '42501' ? 'denied' : 'unavailable',
    };
  }
  if (!Array.isArray(data)) return { ok: false, code: 'unavailable' };

  const rows = (
    data as { user_id: string; display_name: string; role: string }[]
  ).filter((r) => r.role === 'trainer' || r.role === 'sales');
  const page = rows.slice(0, PAYROLL_SEARCH_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    ok: true,
    items: page.map((r) => ({
      userId: r.user_id,
      displayName: r.display_name,
      role: r.role as 'trainer' | 'sales',
    })),
    next:
      rows.length > PAYROLL_SEARCH_PAGE_SIZE && last
        ? encodePayrollCursor(last.display_name, last.user_id)
        : null,
  };
}
