import type { Sql, TransactionSql } from 'postgres';

type Query = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<{ version: string }[]>;

/** Select the app's current terms policy, creating a stable baseline only on a fresh DB. */
export async function currentTermsPolicyVersion(
  sql: Sql | TransactionSql,
): Promise<string> {
  const query = sql as unknown as Query;
  let [current] = await query`
    select version from app_private.terms_policy_versions
    where policy_kind = 'terms' and status = 'published'
    order by created_at desc, version desc limit 1
  `;
  if (!current) {
    await query`
      insert into app_private.terms_policy_versions(version,policy_kind,status)
      values ('ci-baseline-terms','terms','published') on conflict do nothing
    `;
    [current] = await query`
      select version from app_private.terms_policy_versions
      where policy_kind = 'terms' and status = 'published'
      order by created_at desc, version desc limit 1
    `;
  }
  if (!current) throw new Error('Failed to establish a published terms policy');
  return current.version;
}
