#!/usr/bin/env node
/**
 * Idempotent food catalogue importer for the local Lab databases.
 *
 * Hard guard: writes only to a local container that is named in TARGETS and bound to its own port.
 *
 * Usage:
 *   node scripts/nutrition/import-foods.mjs [--file <path>] [--dry-run] [--target nutri|lab|clone] [--actor-id <uuid>]
 *     [--adopt old=new]  a food already in plans takes the library's slug; a second copy is hidden
 *     [--hide-missing]   foods the library no longer lists stop being offered (plans keep them)
 *
 * What was corrected, checked, hidden or removed in the app stays as it is there: such foods are counted as "kept" and
 * listed. Foods that were added in the app were never in the file, so they are neither missing nor hidden.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/* Local databases only, each by its own container and port. A hosted database cannot be named here. */
const TARGETS = {
  nutri: { port: '28461', container: 'supabase_db_lifter-stack-nutri' },
  lab: { port: '26461', container: 'supabase_db_lifter-stack-lab' },
  clone: { port: '30501', container: 'lifter-nlb-db' },
};
const asked = process.argv.indexOf('--target');
const target = TARGETS[asked > 0 ? process.argv[asked + 1] : 'nutri'];
if (!target)
  throw new Error(`--target must be one of ${Object.keys(TARGETS).join(', ')}`);
const ALLOWED_PORT = target.port;
const CONTAINER_NAME = target.container;
const DEFAULT_CATALOGUE =
  'C:/Users/NEW LAP/.lifter/nutrition-lab/food-library/library/foods.json';

function parseArgs(argv) {
  const opts = {
    file: DEFAULT_CATALOGUE,
    dryRun: false,
    port: null,
    actorId: null,
    adopt: [],
    hideMissing: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--target') {
      opts.port = ALLOWED_PORT;
      i++;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--hide-missing') {
      opts.hideMissing = true;
    } else if (arg === '--adopt' && argv[i + 1]) {
      const pair = argv[++i].split('=');
      if (pair.length !== 2 || !pair.every((s) => /^[a-z0-9-]+$/.test(s)))
        throw new Error(`Bad --adopt pair: ${argv[i]}`);
      opts.adopt.push(pair);
    } else if (arg === '--file' && argv[i + 1]) {
      opts.file = argv[++i];
    } else if (arg === '--port' && argv[i + 1]) {
      opts.port = argv[++i];
    } else if (arg === '--actor-id' && argv[i + 1]) {
      opts.actorId = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function detectTargetPort(explicitPort) {
  if (explicitPort) return String(explicitPort);
  if (process.env.DATABASE_URL) {
    try {
      const url = new URL(process.env.DATABASE_URL);
      if (url.port) return url.port;
    } catch {
      // ignore malformed URL; guard will fail below
    }
  }
  if (process.env.PGPORT) return String(process.env.PGPORT);
  const envPath = resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) {
    const envText = readFileSync(envPath, 'utf8');
    const dbMatch = /^DATABASE_URL=(.+)$/m.exec(envText);
    if (dbMatch) {
      try {
        const u = new URL(dbMatch[1].trim().replace(/^["']|["']$/g, ''));
        if (u.port) return u.port;
      } catch {
        // fall through
      }
    }
    const apiMatch = /^(?:NEXT_PUBLIC_)?SUPABASE_URL=(.+)$/m.exec(envText);
    if (apiMatch && apiMatch[1].includes('28460')) {
      return ALLOWED_PORT;
    }
  }
  return null;
}

function runPsql(sql) {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER_NAME,
      'psql',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-t',
      '-A',
    ],
    {
      input: sql,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const targetPort = detectTargetPort(opts.port);
  if (targetPort !== ALLOWED_PORT) {
    throw new Error(
      `Refusing to run: target port must be ${ALLOWED_PORT}, got ${targetPort ?? 'unknown'}.`,
    );
  }

  // Confirm container is actually bound to host port 28461 before writing anything.
  const portCheck = execFileSync(
    'docker',
    ['port', CONTAINER_NAME, '5432/tcp'],
    { encoding: 'utf8' },
  ).trim();
  if (!portCheck.includes(`:${ALLOWED_PORT}`)) {
    throw new Error(
      `Refusing to run: container ${CONTAINER_NAME} is not bound to port ${ALLOWED_PORT} (got "${portCheck}").`,
    );
  }

  const filePath = resolve(opts.file);
  if (!existsSync(filePath)) {
    throw new Error(`Catalogue file not found: ${filePath}`);
  }
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  if (!raw || !Array.isArray(raw.foods)) {
    throw new Error('Catalogue JSON must contain a "foods" array.');
  }

  const foods = raw.foods;
  if (foods.length === 0) {
    throw new Error('Catalogue JSON "foods" array is empty.');
  }

  // Resolve actor id for imported food provenance (platform owner on disposable stack).
  let actorId = opts.actorId;
  if (!actorId) {
    const out = runPsql(
      `select user_id from public.staff_profiles where role = 'platform_owner' order by user_id limit 1;`,
    ).trim();
    if (!out) {
      throw new Error(
        'Could not resolve a platform_owner user_id; pass --actor-id <uuid>.',
      );
    }
    actorId = out;
  }

  // Collect SQL statements inside a single transaction (ROLLBACK when --dry-run).
  // Use dollar-quoted JSON literals with a unique tag to avoid escaping issues with Arabic/quotes.
  const lines = ['BEGIN;'];
  lines.push(
    `CREATE TEMP TABLE _import_results (result jsonb) ON COMMIT DROP;`,
  );
  const quote = (s) => `'${s.replaceAll("'", "''")}'`;
  for (const [from, to] of opts.adopt) {
    const pending = `EXISTS (SELECT 1 FROM public.food_catalogue_details WHERE slug = ${quote(from)})`;
    lines.push(
      // The copy gives its reserved name back, or the kept food could not take it.
      `UPDATE public.catalog_food_name_keys SET active = false WHERE active AND ${pending} AND food_id = (SELECT food_id FROM public.food_catalogue_details WHERE slug = ${quote(to)});`,
      `UPDATE public.food_catalogue_details SET slug = slug || '-copy', trust = 'hidden', updated_at = clock_timestamp() WHERE slug = ${quote(to)} AND ${pending};`,
      `UPDATE public.food_catalogue_details SET slug = ${quote(to)} WHERE slug = ${quote(from)};`,
    );
  }
  const incomingSlugs = [];
  for (let i = 0; i < foods.length; i++) {
    const food = foods[i];
    if (!food || typeof food.id !== 'string' || !food.id.trim()) {
      throw new Error(`Food at index ${i} is missing a valid string "id".`);
    }
    incomingSlugs.push(food.id);
    const json = JSON.stringify(food);
    const tag = `FOOD_${i}_${Math.abs(json.length)}Z`;
    if (json.includes(`$${tag}$`)) {
      throw new Error(`Unexpected delimiter collision for ${food.id}`);
    }
    lines.push(
      `INSERT INTO _import_results (result) VALUES (app_private.nutrition_lab_import_food($${tag}$${json}$${tag}$::jsonb, '${actorId}'::uuid));`,
    );
  }

  // Query disappeared slugs (present in food_catalogue_details, absent from incoming file).
  const slugList = incomingSlugs.map(quote).join(',');
  // Read through the row, so a database from before the food library's migration answers the same way.
  const fromFile = `coalesce(source->>'added', 'false') <> 'true' AND slug NOT LIKE 'app-%'`;
  const untouched = `(SELECT to_jsonb(d)->>'corrected_version' FROM public.food_catalogue_details d WHERE d.food_id = food_catalogue_details.food_id) IS NULL`;
  if (opts.hideMissing)
    lines.push(
      `UPDATE public.food_catalogue_details SET trust = 'hidden', updated_at = clock_timestamp() WHERE trust <> 'hidden' AND slug NOT IN (${slugList}) AND ${fromFile} AND ${untouched};`,
    );
  lines.push(
    `SELECT jsonb_build_object(
       'results', coalesce((SELECT jsonb_agg(result) FROM _import_results), '[]'::jsonb),
       'disappeared', coalesce((SELECT jsonb_agg(slug ORDER BY slug) FROM public.food_catalogue_details WHERE slug NOT IN (${slugList}) AND ${fromFile}), '[]'::jsonb)
     )::text;`,
  );
  lines.push(opts.dryRun ? 'ROLLBACK;' : 'COMMIT;');

  const rawOutput = runPsql(lines.join('\n'));
  const jsonLine = rawOutput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(
      (l) => l.startsWith('{"results":') || l.startsWith('{"disappeared":'),
    );
  if (!jsonLine) {
    throw new Error(`Unexpected psql output:\n${rawOutput}`);
  }
  const parsed = JSON.parse(jsonLine);
  const counts = {
    created: 0,
    versioned: 0,
    details_updated: 0,
    unchanged: 0,
    kept: 0,
  };
  const kept = parsed.results
    .filter((r) => r.action === 'kept')
    .map((r) => ({ slug: r.slug, why: r.why }));
  for (const r of parsed.results) {
    if (r.action in counts) counts[r.action] += 1;
  }

  const summary = {
    mode: opts.dryRun ? 'dry-run' : 'apply',
    sourceVersion: raw.version ?? null,
    file: filePath,
    port: Number(targetPort),
    totalInput: foods.length,
    ...counts,
    // Changed by a person in the app: compare with the file by hand when the file has something new to say.
    keptFoods: kept,
    disappeared: parsed.disappeared,
  };

  console.log(JSON.stringify(summary, null, 2));
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
