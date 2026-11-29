const definitionFields = [
  'id',
  'name',
  'public',
  'file_size_limit',
  'allowed_mime_types',
];

function normalizeDefinition(value) {
  const source = value?.definition ?? value;
  if (!source || typeof source !== 'object')
    throw new Error('STORAGE_BUCKETS_INVALID');
  const definition = {};
  for (const key of definitionFields) {
    if (!Object.hasOwn(source, key)) throw new Error('STORAGE_BUCKETS_INVALID');
    definition[key] = source[key];
  }
  for (const key of ['owner', 'owner_id'])
    if (Object.hasOwn(source, key)) definition[key] = source[key];
  return definition;
}

async function objectCount(sql) {
  const [{ count }] =
    await sql`select count(*)::text as count from storage.objects`;
  const parsed = Number(count);
  if (!Number.isSafeInteger(parsed) || parsed < 0)
    throw new Error('STORAGE_OBJECT_COUNT_INVALID');
  return parsed;
}

async function readBucketDefinitions(sql) {
  const rows =
    await sql`select to_jsonb(b) as definition from storage.buckets b order by b.id`;
  return rows.map(normalizeDefinition).sort((a, b) => a.id.localeCompare(b.id));
}

function sameDefinitions(expected, actual) {
  return JSON.stringify(expected) === JSON.stringify(actual);
}

const policyFields = [
  'schemaname',
  'tablename',
  'policyname',
  'permissive',
  'roles',
  'cmd',
  'qual',
  'with_check',
];

function normalizePolicy(value) {
  if (!value || typeof value !== 'object')
    throw new Error('STORAGE_POLICIES_INVALID');
  const policy = {};
  for (const key of policyFields) {
    if (!Object.hasOwn(value, key)) throw new Error('STORAGE_POLICIES_INVALID');
    policy[key] = value[key];
  }
  if (
    policy.schemaname !== 'storage' ||
    ![policy.tablename, policy.policyname].every(
      (field) => typeof field === 'string' && field.length > 0,
    ) ||
    !['PERMISSIVE', 'RESTRICTIVE'].includes(policy.permissive) ||
    !Array.isArray(policy.roles) ||
    policy.roles.length === 0 ||
    !policy.roles.every((role) => typeof role === 'string') ||
    !['ALL', 'SELECT', 'INSERT', 'UPDATE', 'DELETE'].includes(policy.cmd) ||
    (policy.qual !== null && typeof policy.qual !== 'string') ||
    (policy.with_check !== null && typeof policy.with_check !== 'string')
  )
    throw new Error('STORAGE_POLICIES_INVALID');
  return policy;
}

function sortPolicies(policies) {
  return policies
    .map(normalizePolicy)
    .sort(
      (a, b) =>
        a.schemaname.localeCompare(b.schemaname) ||
        a.tablename.localeCompare(b.tablename) ||
        a.policyname.localeCompare(b.policyname),
    );
}

function samePolicies(expected, actual) {
  return JSON.stringify(expected) === JSON.stringify(actual);
}

function quoteIdentifier(value) {
  return `"${value.replaceAll('"', '""')}"`;
}

function policyStatement(policy) {
  const table = `${quoteIdentifier(policy.schemaname)}.${quoteIdentifier(policy.tablename)}`;
  const roles = policy.roles
    .map((role) =>
      role.toLowerCase() === 'public' ? 'PUBLIC' : quoteIdentifier(role),
    )
    .join(', ');
  const using = policy.qual === null ? '' : ` USING (${policy.qual})`;
  const check =
    policy.with_check === null ? '' : ` WITH CHECK (${policy.with_check})`;
  return `CREATE POLICY ${quoteIdentifier(policy.policyname)} ON ${table} AS ${policy.permissive} FOR ${policy.cmd} TO ${roles}${using}${check}`;
}

export async function captureStoragePolicies(sql) {
  const rows = await sql`
    select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    from pg_policies
    where schemaname = 'storage'
    order by schemaname, tablename, policyname
  `;
  return sortPolicies(rows);
}

export async function restoreStoragePolicies(sql, captured) {
  const expected = sortPolicies(captured);
  const existing = await captureStoragePolicies(sql);
  for (const policy of existing)
    await sql.unsafe(
      `DROP POLICY ${quoteIdentifier(policy.policyname)} ON ${quoteIdentifier(policy.schemaname)}.${quoteIdentifier(policy.tablename)}`,
    );
  for (const policy of expected) await sql.unsafe(policyStatement(policy));
  const actual = await captureStoragePolicies(sql);
  if (!samePolicies(expected, actual))
    throw Object.assign(new Error('STORAGE_POLICIES_MISMATCH'), {
      code: 'STORAGE_POLICIES_MISMATCH',
    });
  return actual;
}

export async function captureStorageDefinitions(sql) {
  if ((await objectCount(sql)) !== 0)
    throw Object.assign(new Error('STORAGE_OBJECTS_UNSUPPORTED'), {
      code: 'STORAGE_OBJECTS_UNSUPPORTED',
    });
  return readBucketDefinitions(sql);
}

export async function prepareStorageBackup(sql, root, target) {
  const definitions = await captureStorageDefinitions(sql);
  await mkdir(root, { recursive: true, mode: 0o700 });
  await mkdir(target, { mode: 0o700 });
  return definitions;
}

export async function restoreStorageDefinitions(sql, captured) {
  const expected = captured
    .map(normalizeDefinition)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (expected.some((bucket) => bucket.public !== false))
    throw Object.assign(new Error('STORAGE_BUCKET_NOT_PRIVATE'), {
      code: 'STORAGE_BUCKET_NOT_PRIVATE',
    });
  if ((await objectCount(sql)) !== 0)
    throw Object.assign(new Error('STORAGE_OBJECTS_PRESENT'), {
      code: 'STORAGE_OBJECTS_PRESENT',
    });

  const existing = await readBucketDefinitions(sql);
  if (existing.length === 0) {
    for (const definition of expected)
      await sql`insert into storage.buckets select (jsonb_populate_record(null::storage.buckets, ${JSON.stringify(definition)}::jsonb)).*`;
  } else if (!sameDefinitions(existing, expected)) {
    throw Object.assign(new Error('STORAGE_BUCKETS_MISMATCH'), {
      code: 'STORAGE_BUCKETS_MISMATCH',
    });
  }

  const actual = await readBucketDefinitions(sql);
  if (!sameDefinitions(expected, actual))
    throw Object.assign(new Error('STORAGE_BUCKETS_MISMATCH'), {
      code: 'STORAGE_BUCKETS_MISMATCH',
    });
  if (actual.some((bucket) => bucket.public !== false))
    throw Object.assign(new Error('STORAGE_BUCKET_NOT_PRIVATE'), {
      code: 'STORAGE_BUCKET_NOT_PRIVATE',
    });
  if ((await objectCount(sql)) !== 0)
    throw Object.assign(new Error('STORAGE_OBJECTS_PRESENT'), {
      code: 'STORAGE_OBJECTS_PRESENT',
    });
  return actual;
}
import { mkdir } from 'node:fs/promises';
