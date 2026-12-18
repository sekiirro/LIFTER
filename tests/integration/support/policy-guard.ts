// Policies that tests mutate, compared against their committed migrations.
import { readdir, readFile } from 'node:fs/promises';
import type postgres from 'postgres';

export const guardedPolicies = [
  ['public.audit_events', 'audit_events_select_scoped'],
  ['public.audit_events', 'po_export_audit_po_only'],
  ['storage.objects', 'po_export_artifacts_no_authenticated_read'],
  ['storage.objects', 'po_export_artifacts_no_authenticated_write'],
  ['storage.objects', 'branding_owner_staging_insert'],
  ['storage.objects', 'branding_gc_definer_read'],
  ['storage.objects', 'branding_validator_insert_validated'],
  ['public.workout_global_templates', 'workout_global_templates_po_read'],
  [
    'public.workout_workspace_templates',
    'workout_workspace_templates_staff_read',
  ],
  [
    'public.workout_template_assignment_runs',
    'workout_template_assignment_runs_po_read',
  ],
  [
    'public.plan_revision_contributors',
    'plan_revision_contributors_staff_read',
  ],
  ['public.progress_measurements', 'progress_measurements_staff_read'],
  ['public.progress_measurements', 'progress_measurements_client_read'],
  ['app_private.form_alert_inbox', 'form_alert_inbox_recipient_only'],
  ['public.forms', 'forms_workspace_scope'],
  ['public.client_table_preferences', 'client_table_preferences_read_own'],
  ['public.exercises', 'exercises_global_read'],
  ['public.workspace_exercises', 'workspace_exercises_scope_read'],
] as const;

/**
 * The statements that define a policy today: the last `create policy` plus any
 * later `alter policy`, reading migrations in order.
 */
export function policyStatements(
  migrations: readonly string[],
  table: string,
  policy: string,
): string[] {
  const [schema, name] = table.split('.');
  const target = `(?:"?${schema}"?\\.)${schema === 'public' ? '?' : ''}"?${name}"?`;
  const expression = new RegExp(
    `\\b(create|alter|drop)\\s+policy\\s+(?:if\\s+exists\\s+)?"?${policy}"?\\s+on\\s+${target}(?![\\w.])[^;]*;`,
    'gi',
  );
  let statements: string[] = [];
  for (const sql of migrations) {
    const code = sql.replace(/--.*$/gm, '');
    for (const match of code.matchAll(expression)) {
      const verb = match[1]!.toLowerCase();
      if (verb === 'create') statements = [match[0]];
      else if (verb === 'drop') statements = [];
      else if (statements.length) statements.push(match[0]);
    }
  }
  return statements;
}

async function readPolicy(tx: postgres.TransactionSql, t: string, p: string) {
  const [schema, table] = t.split('.');
  const [row] = await tx`
    select permissive, roles::text, cmd, qual, with_check from pg_policies
    where schemaname=${schema!} and tablename=${table!} and policyname=${p}`;
  return row ? JSON.stringify(row) : null;
}

/** Re-applies each migration policy in a transaction; commits only on drift. */
export async function restorePolicyDrift(
  db: postgres.Sql,
  directory = 'supabase/migrations',
): Promise<string[]> {
  const files = (await readdir(directory))
    .filter((file) => file.endsWith('.sql'))
    .sort();
  const migrations = await Promise.all(
    files.map((file) => readFile(`${directory}/${file}`, 'utf8')),
  );
  const drift: string[] = [];
  const unchanged = new Error('policy matches its migrations');
  for (const [table, policy] of guardedPolicies) {
    const statements = policyStatements(migrations, table, policy);
    if (!statements.length)
      throw new Error(`No migration source for policy ${policy} on ${table}`);
    try {
      await db.begin(async (tx) => {
        const before = await readPolicy(tx, table, policy);
        await tx.unsafe(`drop policy if exists ${policy} on ${table}`);
        for (const statement of statements) await tx.unsafe(statement);
        if ((await readPolicy(tx, table, policy)) === before) throw unchanged;
        drift.push(`policy ${policy} on ${table}`);
      });
    } catch (error) {
      if (error !== unchanged) throw error;
    }
  }
  return drift;
}
