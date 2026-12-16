// Catalog snapshot of everything a test can mutate, and restore back to it.
import type postgres from 'postgres';

export type CatalogEntry = {
  /** Restore order (ascending). */
  rank: number;
  table: string | null;
  create: string[];
  drop: string[];
  owner?: string;
};
export type Catalog = Record<string, CatalogEntry>;

const SCHEMAS = `('public', 'app_private')`;
const TABLES = `(n.nspname in ${SCHEMAS} or (n.nspname = 'storage' and c.relname = 'objects'))`;
const TRIGGER_TABLES = `(n.nspname in ('public', 'app_private', 'auth') or (n.nspname = 'storage' and c.relname = 'objects'))`;
const TABLE_NAME = `format('%I.%I', n.nspname, c.relname)`;
const ROLE = (oid: string) =>
  `case when ${oid} = 0 then 'public' else quote_ident(pg_get_userbyid(${oid})) end`;
const NOT_EXTENSION = (oid: string) =>
  `not exists (select 1 from pg_depend d where d.objid = ${oid} and d.deptype = 'e')`;

type Row = Record<string, string | boolean | null>;

export async function takeCatalog(db: postgres.Sql): Promise<Catalog> {
  const catalog: Catalog = {};
  const query = async (text: string) =>
    (await db.unsafe(text)) as unknown as Row[];
  const put = (key: string, entry: CatalogEntry) => (catalog[key] = entry);

  // Deparse with a fixed search_path so definitions compare textually.
  await db.unsafe('set search_path to pg_catalog');
  try {
    for (const r of await query(`
      select p.oid::regprocedure::text as name, pg_get_functiondef(p.oid) as def,
        pg_get_userbyid(p.proowner) as owner
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ${SCHEMAS} and p.prokind in ('f', 'p')
        and ${NOT_EXTENSION('p.oid')}`))
      put(`function|${r.name}`, {
        rank: 2,
        table: null,
        create: [r.def as string],
        drop: [`drop function if exists ${r.name}`],
        owner: r.owner as string,
      });

    for (const r of await query(`
      select ${TABLE_NAME} as tbl, quote_ident(t.tgname) as name,
        pg_get_triggerdef(t.oid) as def, t.tgenabled::text as enabled
      from pg_trigger t join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
      where not t.tgisinternal and ${TRIGGER_TABLES}`)) {
      const state =
        r.enabled === 'D'
          ? 'disable'
          : r.enabled === 'A'
            ? 'enable always'
            : r.enabled === 'R'
              ? 'enable replica'
              : 'enable';
      put(`trigger|${r.tbl}|${r.name}`, {
        rank: 6,
        table: r.tbl as string,
        create: [
          r.def as string,
          `alter table ${r.tbl} ${state} trigger ${r.name}`,
        ],
        drop: [`drop trigger if exists ${r.name} on ${r.tbl}`],
      });
    }

    for (const r of await query(`
      select ${TABLE_NAME} as tbl, quote_ident(p.polname) as name,
        p.polpermissive as permissive, p.polcmd::text as cmd,
        (select string_agg(${ROLE('r')}, ', ' order by 1)
          from unnest(p.polroles) r) as roles,
        pg_get_expr(p.polqual, p.polrelid) as qual,
        pg_get_expr(p.polwithcheck, p.polrelid) as check
      from pg_policy p join pg_class c on c.oid = p.polrelid
        join pg_namespace n on n.oid = c.relnamespace
      where ${TABLES}`)) {
      const command = {
        r: 'select',
        a: 'insert',
        w: 'update',
        d: 'delete',
        '*': 'all',
      }[r.cmd as 'r'];
      put(`policy|${r.tbl}|${r.name}`, {
        rank: 7,
        table: r.tbl as string,
        create: [
          `create policy ${r.name} on ${r.tbl} as ${r.permissive ? 'permissive' : 'restrictive'} for ${command} to ${r.roles}` +
            (r.qual ? ` using (${r.qual})` : '') +
            (r.check ? ` with check (${r.check})` : ''),
        ],
        drop: [`drop policy if exists ${r.name} on ${r.tbl}`],
      });
    }

    for (const r of await query(`
      select ${TABLE_NAME} as tbl, c.relrowsecurity as rls,
        c.relforcerowsecurity as force
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and ${TABLES}`))
      put(`rls|${r.tbl}`, {
        rank: 8,
        table: r.tbl as string,
        create: [
          `alter table ${r.tbl} ${r.rls ? 'enable' : 'disable'} row level security`,
          `alter table ${r.tbl} ${r.force ? 'force' : 'no force'} row level security`,
        ],
        drop: [],
      });

    for (const r of await query(`
      select ${TABLE_NAME} as tbl, quote_ident(k.conname) as name,
        pg_get_constraintdef(k.oid) as def, k.contype::text as type
      from pg_constraint k join pg_class c on c.oid = k.conrelid
        join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ${SCHEMAS} and k.contype <> 't'`))
      put(`constraint|${r.tbl}|${r.name}`, {
        rank: r.type === 'f' ? 5 : 3,
        table: r.tbl as string,
        create: [`alter table ${r.tbl} add constraint ${r.name} ${r.def}`],
        drop: [`alter table ${r.tbl} drop constraint if exists ${r.name}`],
      });

    for (const r of await query(`
      select ${TABLE_NAME} as tbl, i.indexrelid::regclass::text as name,
        pg_get_indexdef(i.indexrelid) as def
      from pg_index i join pg_class c on c.oid = i.indrelid
        join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ${SCHEMAS} and not exists (
        select 1 from pg_constraint k where k.conindid = i.indexrelid)`))
      put(`index|${r.name}`, {
        rank: 4,
        table: r.tbl as string,
        create: [r.def as string],
        drop: [`drop index if exists ${r.name}`],
      });

    for (const r of await query(`
      select ${TABLE_NAME} as tbl, quote_ident(a.attname) as name,
        a.attnotnull as required
      from pg_attribute a join pg_class c on c.oid = a.attrelid
        join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and n.nspname in ${SCHEMAS}
        and a.attnum > 0 and not a.attisdropped`))
      put(`notnull|${r.tbl}|${r.name}`, {
        rank: 1,
        table: r.tbl as string,
        create: [
          `alter table ${r.tbl} alter column ${r.name} ${r.required ? 'set' : 'drop'} not null`,
        ],
        drop: [],
      });

    // Privileges: one entry per (object, grantee, privilege).
    const grants = await query(`
      select 'table' as kind, ${TABLE_NAME} as tbl, ${TABLE_NAME} as object,
        null as col, ${ROLE('x.grantee')} as grantee,
        x.privilege_type as privilege, x.is_grantable as grantable
      from pg_class c join pg_namespace n on n.oid = c.relnamespace,
        aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x
      where c.relkind in ('r', 'p', 'v', 'm') and ${TABLES}
      union all
      select 'column', ${TABLE_NAME}, ${TABLE_NAME}, quote_ident(a.attname),
        ${ROLE('x.grantee')}, x.privilege_type, x.is_grantable
      from pg_attribute a join pg_class c on c.oid = a.attrelid
        join pg_namespace n on n.oid = c.relnamespace,
        aclexplode(a.attacl) x
      where ${TABLES} and not a.attisdropped
      union all
      select 'function', null, p.oid::regprocedure::text, null,
        ${ROLE('x.grantee')}, x.privilege_type, x.is_grantable
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
        aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
      where n.nspname in ${SCHEMAS} and p.prokind in ('f', 'p')
        and ${NOT_EXTENSION('p.oid')}
      union all
      select 'schema', null, quote_ident(n.nspname), null,
        ${ROLE('x.grantee')}, x.privilege_type, x.is_grantable
      from pg_namespace n,
        aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) x
      where n.nspname in ('public', 'app_private', 'storage', 'cron')`);
    for (const r of grants) {
      const privilege = r.col ? `${r.privilege} (${r.col})` : r.privilege;
      const target = `${r.kind === 'column' ? 'table' : r.kind} ${r.object}`;
      put(
        `acl|${r.kind}|${r.object}|${r.col ?? ''}|${r.grantee}|${r.privilege}`,
        {
          rank: 9,
          table: r.tbl as string | null,
          create: [
            `grant ${privilege} on ${target} to ${r.grantee}${r.grantable ? ' with grant option' : ''}`,
          ],
          drop: [`revoke ${privilege} on ${target} from ${r.grantee}`],
        },
      );
    }

    for (const r of await query(`
      select quote_ident(pg_get_userbyid(m.roleid)) as role,
        quote_ident(pg_get_userbyid(m.member)) as member,
        quote_ident(pg_get_userbyid(m.grantor)) as grantor
      from pg_auth_members m
      where pg_get_userbyid(m.member) in
        ('postgres', 'authenticator', 'anon', 'authenticated', 'service_role')`))
      put(`member|${r.role}|${r.member}|${r.grantor}`, {
        rank: 9,
        table: null,
        create: [`grant ${r.role} to ${r.member}`],
        drop: [`revoke ${r.role} from ${r.member} granted by ${r.grantor}`],
      });
  } finally {
    await db.unsafe('reset search_path');
  }
  return catalog;
}

export type Change = {
  key: string;
  kind: 'added' | 'removed' | 'changed';
  expected?: CatalogEntry;
  actual?: CatalogEntry;
};

/** Differences worth restoring. Objects on tables created by a test are ignored. */
export function diffCatalog(expected: Catalog, actual: Catalog): Change[] {
  const knownTables = new Set(
    Object.values(expected).map((entry) => entry.table),
  );
  const changes: Change[] = [];
  for (const [key, entry] of Object.entries(actual)) {
    const base = expected[key];
    if (!base) {
      if (entry.table !== null && !knownTables.has(entry.table)) continue;
      // A new function brings its default grants; dropping it removes them.
      if (key.startsWith('acl|function|')) {
        if (!expected[`function|${key.split('|')[2]}`]) continue;
      }
      changes.push({ key, kind: 'added', actual: entry });
    } else if (base.create.join(';') !== entry.create.join(';')) {
      changes.push({ key, kind: 'changed', expected: base, actual: entry });
    }
  }
  for (const [key, entry] of Object.entries(expected))
    if (!actual[key]) changes.push({ key, kind: 'removed', expected: entry });
  return changes.sort(
    (a, b) => (a.expected ?? a.actual)!.rank - (b.expected ?? b.actual)!.rank,
  );
}

type Apply = (owner: string, definition: string) => Promise<void>;

/**
 * Restore the database to `expected`. Returns the restored keys; throws if
 * anything still differs afterwards.
 */
export async function restoreCatalog(
  db: postgres.Sql,
  expected: Catalog,
  applyFunction: Apply,
): Promise<string[]> {
  const restored = new Set<string>();
  const failures = new Map<string, string>();
  // A second pass repairs grants on objects the first pass re-created.
  for (let pass = 0; pass < 3; pass++) {
    const changes = diffCatalog(expected, await takeCatalog(db));
    if (!changes.length) return [...restored];
    failures.clear();
    // Extra objects go first (dependents before the functions they call).
    const ordered = [
      ...changes.filter((c) => c.kind === 'added').reverse(),
      ...changes.filter((c) => c.kind !== 'added'),
    ];
    for (const change of ordered) {
      try {
        if (change.key.startsWith('function|') && change.expected) {
          await applyFunction(
            change.expected.owner!,
            change.expected.create[0]!,
          );
        } else {
          if (change.actual && !change.key.startsWith('function|')) {
            const replacesInPlace = /^(rls|notnull|acl)\|/.test(change.key);
            if (change.kind === 'added' || !replacesInPlace)
              for (const statement of change.actual.drop)
                await db.unsafe(statement);
          }
          for (const statement of (change.expected ?? { create: [] }).create)
            await db.unsafe(statement);
          if (change.key.startsWith('function|') && !change.expected)
            await db.unsafe(change.actual!.drop[0]!);
        }
        restored.add(`${change.kind} ${change.key}`);
      } catch (error) {
        failures.set(change.key, (error as Error).message);
      }
    }
  }
  const remaining = diffCatalog(expected, await takeCatalog(db));
  if (remaining.length)
    throw new Error(
      `SCHEMA DRIFT NOT RESTORED: ${remaining
        .map((c) => `${c.kind} ${c.key} (${failures.get(c.key) ?? 'differs'})`)
        .join('; ')}`,
    );
  return [...restored];
}
