import { afterEach, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  captureStorageDefinitions,
  prepareStorageBackup,
  restoreStorageDefinitions,
} from '../../scripts/backup/lib/storage.mjs';
import {
  FILES,
  buildManifest,
  verifyManifest,
} from '../../scripts/backup/lib/manifest.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

function fakeSql({
  objects = 0,
  buckets = [],
}: { objects?: number; buckets?: Record<string, unknown>[] } = {}) {
  const rows = [...buckets];
  const sql = vi.fn(async (parts: TemplateStringsArray, value?: string) => {
    const query = parts.join(' ').toLowerCase();
    if (query.includes('from storage.objects'))
      return [{ count: String(objects) }];
    if (query.includes('from storage.buckets'))
      return rows.map((definition) => ({ definition }));
    if (query.includes('jsonb_populate_record')) {
      rows.push(JSON.parse(value || 'null') as Record<string, unknown>);
      return [];
    }
    throw new Error(`Unexpected query: ${query}`);
  });
  return Object.assign(sql, { rows });
}

const bucket = (id: string) => ({
  id,
  name: id,
  public: false,
  file_size_limit: 1048576,
  allowed_mime_types: ['image/png'],
  owner: null,
  owner_id: null,
});

it('captures an empty definition set when there are no buckets', async () => {
  expect(await captureStorageDefinitions(fakeSql() as never)).toEqual([]);
});

it('captures N empty bucket definitions and owner fields when present', async () => {
  const expected: Record<string, unknown>[] = [
    bucket('branding-staging'),
    bucket('branding-validated'),
  ];
  expected[0]!.owner_id = 'user-1';
  expect(
    await captureStorageDefinitions(fakeSql({ buckets: expected }) as never),
  ).toEqual(expected);
});

it('fails closed with the fixed code when any object exists, before reading buckets', async () => {
  const sql = fakeSql({ objects: 1, buckets: [bucket('one')] });
  await expect(captureStorageDefinitions(sql as never)).rejects.toMatchObject({
    code: 'STORAGE_OBJECTS_UNSUPPORTED',
  });
  expect(sql).toHaveBeenCalledTimes(1);
});

it('creates no backup output path when any Storage object exists', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'backup-storage-no-output-'));
  roots.push(parent);
  const root = join(parent, 'backups');
  await expect(
    prepareStorageBackup(
      fakeSql({ objects: 1 }) as never,
      root,
      join(root, 'backup-id'),
    ),
  ).rejects.toMatchObject({ code: 'STORAGE_OBJECTS_UNSUPPORTED' });
  await expect(readFile(root)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('recreates definitions and rejects restored definition mismatches', async () => {
  const definitions = [bucket('branding-staging')];
  const sql = fakeSql();
  await expect(
    restoreStorageDefinitions(sql as never, definitions),
  ).resolves.toEqual(definitions);
  expect(sql.rows).toEqual(definitions);

  const mismatch = fakeSql({
    buckets: [{ ...definitions[0], file_size_limit: 7 }],
  });
  await expect(
    restoreStorageDefinitions(mismatch as never, definitions),
  ).rejects.toMatchObject({
    code: 'STORAGE_BUCKETS_MISMATCH',
  });
});

it('fails restore-test when a captured definition is mutated after manifest creation', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'backup-storage-mutation-'));
  roots.push(parent);
  const id = '2026-11-29T01-02-03-004Z';
  const root = join(parent, id);
  await mkdir(root);
  for (const name of FILES)
    await writeFile(join(root, name), Buffer.from(name));
  const manifest = await buildManifest(root, id, '2026-11-29T01:02:03.004Z');
  await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest));
  const captured = join(root, 'storage-buckets.json.age');
  const bytes = await readFile(captured);
  bytes[0] = (bytes[0] ?? 0) ^ 1;
  await writeFile(captured, bytes);
  await expect(verifyManifest(root)).rejects.toThrow('HASH_MISMATCH');
});
