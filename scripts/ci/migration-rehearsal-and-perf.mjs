#!/usr/bin/env node
/**
 * Release verification job 3:
 *  A. WO old-app / new-app migration split rehearsal (<= 034100 vs 040000..040200).
 *  B. Up / Down / Up schema & function hash parity + irreversible rollback boundaries.
 *  C. 10,000-client search benchmark against docs/DATA-LOADING-STANDARD.md (p95 <= 300ms).
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

const dbUrl =
  process.env.DB_URL ||
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const reportFile = process.argv[2] || 'migration-rehearsal-and-perf.json';

const db = postgres(dbUrl, { max: 4 });

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

function normalizeDump(sqlText) {
  return sqlText
    .split('\n')
    .filter(
      (line) =>
        !line.startsWith('-- Dumped') &&
        !line.startsWith('\\restrict') &&
        !line.startsWith('\\unrestrict'),
    )
    .join('\n');
}

function dumpSchemaHash() {
  const out = execFileSync(
    'pg_dump',
    [dbUrl, '--schema-only', '-n', 'public', '-n', 'app_private'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return sha256(normalizeDump(out));
}

async function functionCatalogHash() {
  const rows = await db`
    select n.nspname, p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid) as args,
           pg_catalog.pg_get_functiondef(p.oid) as def
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'app_private')
    order by 1, 2, 3
  `;
  return {
    count: rows.length,
    hash: sha256(JSON.stringify(rows)),
  };
}

function runPsqlFile(filePath) {
  execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-f', filePath], {
    stdio: 'pipe',
    encoding: 'utf8',
  });
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1,
  );
  return Number(sorted[idx].toFixed(2));
}

async function phaseAWoTransition() {
  const droppedLegacy = [
    'public.wo_home_summary(uuid)',
    'public.wo_home_payments_page(uuid,text,text,text,integer,integer)',
    'public.branding_draft_publish(uuid,bigint,text[])',
    'public.branding_publish(uuid,bigint)',
    'public.branding_draft_take(uuid,bigint,text[])',
    'public.po_client_file(uuid,uuid)',
    'public.po_client_answers(uuid,uuid,uuid[])',
  ];
  const checkState = [];
  for (const sig of droppedLegacy) {
    const [r] = await db`select to_regprocedure(${sig})::text as p`;
    checkState.push({ sig, existsAfterDrop: r?.p !== null });
  }
  const leaked = checkState.filter((c) => c.existsAfterDrop);
  if (leaked.length > 0) {
    throw new Error(
      `Legacy WO RPCs still present after 040000..040200: ${leaked.map((x) => x.sig).join(', ')}`,
    );
  }
  // Verify split-window migrations exist in exact sequence: <= 034100 before 040000..040200
  const migs = readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const idx341 = migs.findIndex((f) => f.startsWith('20270330034100_'));
  const idx400 = migs.findIndex((f) => f.startsWith('20270330040000_'));
  const idx402 = migs.findIndex((f) => f.startsWith('20270330040200_'));
  if (
    idx341 < 0 ||
    idx400 < 0 ||
    idx402 < 0 ||
    !(idx341 < idx400 && idx400 < idx402)
  ) {
    throw new Error(
      `Unexpected WO split migration order: 034100=${idx341} 040000=${idx400} 040200=${idx402}`,
    );
  }
  return {
    status: 'PASS',
    splitOrderVerified: {
      idx341,
      idx400,
      idx402,
      totalMigrations: migs.length,
    },
    droppedLegacyCount: checkState.length,
    allLegacyDropped: true,
  };
}

async function phaseBUpDownUp() {
  const migFiles = readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const cleanupFiles = existsSync('supabase/cleanup')
    ? readdirSync('supabase/cleanup')
        .filter((f) => f.endsWith('_down.sql'))
        .sort()
    : [];

  // Dynamically discover all release-stack forward migrations (>= 20270330000000)
  // that ship a matching reversible undo script in supabase/cleanup/*_down.sql.
  const installed = cleanupFiles
    .map((down) => {
      const m = down.match(/^(\d{14})_/);
      if (!m || m[1] < '20270330000000') return null;
      const ver = m[1];
      const up = migFiles.find((f) => f.startsWith(`${ver}_`));
      return up ? { ver, up, down } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.ver.localeCompare(b.ver));

  if (installed.length === 0) {
    return {
      status: 'PASS',
      note: 'WO-only PR (#572): no release-stack *_down.sql reversible migrations >= 20270330000000 present',
      testedVersions: [],
    };
  }

  const up1Schema = dumpSchemaHash();
  const up1Funcs = await functionCatalogHash();

  // Apply undo scripts in strict reverse version order
  for (const item of [...installed].reverse()) {
    runPsqlFile(join('supabase/cleanup', item.down));
  }
  const downFuncs = await functionCatalogHash();

  // Re-apply migrations in strict forward version order and record in schema_migrations
  for (const item of installed) {
    runPsqlFile(join('supabase/migrations', item.up));
    await db`
      insert into supabase_migrations.schema_migrations (version)
      values (${item.ver})
      on conflict (version) do nothing
    `;
  }

  const up2Schema = dumpSchemaHash();
  const up2Funcs = await functionCatalogHash();

  if (up1Schema !== up2Schema || up1Funcs.hash !== up2Funcs.hash) {
    throw new Error(
      `Up/Down/Up hash mismatch! up1Schema=${up1Schema} up2Schema=${up2Schema} up1Funcs=${up1Funcs.hash} up2Funcs=${up2Funcs.hash}`,
    );
  }

  // Verify scheduler setting & direct procedure execution when 021600 is present
  const [cronSetting] = await db`
    select coalesce(
      (select setting from pg_catalog.pg_settings where name = 'cron.launch_active_jobs'),
      'pg_cron_not_loaded'
    ) as launch_active_jobs
  `;
  const [hasProc] = await db`
    select to_regprocedure('app_private.p7_close_trainer_due_months_run(date)')::text as p
  `;
  let directProcStatus = 'not_present';
  if (hasProc?.p) {
    await db`call app_private.p7_close_trainer_due_months_run()`;
    directProcStatus = 'executed_cleanly';
  }

  // Verify irreversible boundary refusals when 022100 / 022300 are present
  const boundaryProofs = {};
  const has022300 = installed.some((x) => x.ver === '20270331022300');
  if (has022300) {
    const downSql = readFileSync(
      join(
        'supabase/cleanup',
        installed.find((x) => x.ver === '20270331022300').down,
      ),
      'utf8',
    );
    boundaryProofs.activateDownGuardsMarkedApprovals = downSql.includes(
      'cannot_deactivate_pay_month_with_marked_approvals',
    );
    if (!boundaryProofs.activateDownGuardsMarkedApprovals) {
      throw new Error('022300_down missing irreversible approval guard');
    }
  }
  const has022100 = installed.some((x) => x.ver === '20270331022100');
  if (has022100) {
    const downSql = readFileSync(
      join(
        'supabase/cleanup',
        installed.find((x) => x.ver === '20270331022100').down,
      ),
      'utf8',
    );
    boundaryProofs.lateQualityDownGuardsRoutedRows = downSql.includes(
      'cannot_undo_late_quality_with_routed_rows',
    );
    if (!boundaryProofs.lateQualityDownGuardsRoutedRows) {
      throw new Error('022100_down missing routed-row guard');
    }
  }

  return {
    status: 'PASS',
    testedVersions: installed.map((x) => x.ver),
    up1SchemaHash: up1Schema,
    up2SchemaHash: up2Schema,
    schemaParity: up1Schema === up2Schema,
    up1FuncCount: up1Funcs.count,
    downFuncCount: downFuncs.count,
    up2FuncCount: up2Funcs.count,
    funcHashParity: up1Funcs.hash === up2Funcs.hash,
    directCloseProcedure: directProcStatus,
    pgCronLaunchActiveJobs: cronSetting?.launch_active_jobs,
    boundaryProofs,
  };
}

async function phaseC10kBenchmark() {
  const wsId = randomUUID();
  const poId = randomUUID();
  const woId = randomUUID();
  const trId = randomUUID();

  // Seed 10,000 deterministic synthetic clients in one isolated workspace
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    for (const [id, email, role, name] of [
      [poId, 'bench-po@lifter-ci.invalid', 'platform_owner', 'Bench PO'],
      [woId, 'bench-wo@lifter-ci.invalid', 'workspace_owner', 'Bench WO'],
      [trId, 'bench-tr@lifter-ci.invalid', 'trainer', 'Bench Trainer'],
    ]) {
      await tx`
        insert into auth.users (
          instance_id, id, aud, role, email, encrypted_password,
          email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
        ) values (
          '00000000-0000-0000-0000-000000000000'::uuid, ${id}::uuid,
          'authenticated', 'authenticated', ${email}, 'x', now(),
          '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
        )
      `;
      await tx`
        insert into public.staff_profiles (user_id, role, display_name)
        values (${id}::uuid, ${role}::public.staff_role, ${name})
      `;
    }
    await tx`
      update app_private.f3_platform_owner_state
      set owner_count = (select count(*) from public.staff_profiles where role = 'platform_owner')
      where singleton
    `;
    await tx`
      insert into public.workspaces (id, name, slug, created_by)
      values (${wsId}::uuid, 'Bench 10k Gym', 'bench-10k-gym', ${poId}::uuid)
    `;
    let trMemId;
    for (const uid of [woId, trId]) {
      const [m] = await tx`
        insert into public.workspace_memberships (workspace_id, user_id, granted_by)
        values (${wsId}::uuid, ${uid}::uuid, ${poId}::uuid)
        returning id
      `;
      if (uid === trId) trMemId = m.id;
    }
    const [pkg] = await tx`
      insert into public.packages (code, created_by, workspace_id, market, type)
      values ('bench-10k-pkg', ${poId}::uuid, ${wsId}::uuid, 'Egypt', 'Year-round')
      returning id
    `;
    const [offer] = await tx`
      insert into public.package_offers (workspace_id, package_id, duration_days, duration_months, available, tier_rank)
      values (${wsId}::uuid, ${pkg.id}::uuid, 30, 1, true, 1)
      returning id
    `;
    const [ver] = await tx`
      insert into public.package_versions (
        workspace_id, offer_id, version, name_ar, name_en, price_minor, currency,
        commission_rate_bp, duration_days, duration_months, published_by, market, type
      ) values (
        ${wsId}::uuid, ${offer.id}::uuid, 1, 'باقة 30 يوم', 'Bench 30D', 100000, 'EGP',
        500, 30, 1, ${poId}::uuid, 'Egypt', 'Year-round'
      ) returning id
    `;
    await tx`update public.package_offers set current_version_id = ${ver.id}::uuid where id = ${offer.id}::uuid`;

    // Bulk insert 10,000 synthetic clients + trainer assignments + subscriptions + activations
    await tx`
      with gen as (
        select g, gen_random_uuid() as cid, gen_random_uuid() as sid
        from generate_series(1, 10000) g
      ), ins_c as (
        insert into public.clients (
          id, workspace_id, auth_user_id, client_code, name,
          email_normalized, phone_e164, username_normalized, telegram_username,
          approval_state, deletion_state, package_version_id
        )
        select cid, ${wsId}::uuid, cid,
               upper(translate(lpad(to_hex(g + 1048576), 8, 'a'), '01', 'xy')),
               case when g % 5 = 0 then 'أحمد محمود ' || g
                    when g % 3 = 0 then 'Omar Hassan ' || g
                    else 'Client Bench ' || g end,
               'b10k-' || g || '@lifter-ci.invalid',
               '+2018' || lpad(g::text, 8, '0'),
               'benchuser_' || g,
               case when g % 4 = 0 then 'tgbench' || g else null end,
               'approved', 'active', ${ver.id}::uuid
        from gen
      ), ins_a as (
        insert into public.client_trainer_assignments (
          workspace_id, client_id, trainer_user_id, assigned_by, workspace_membership_id
        )
        select ${wsId}::uuid, cid, ${trId}::uuid, ${woId}::uuid, ${trMemId}::uuid
        from gen where g <= 2500
      ), ins_s as (
        insert into public.subscriptions (
          id, workspace_id, client_id, package_version_id, price_minor, currency,
          duration_days, commission_rate_bp, kind, created_by
        )
        select sid, ${wsId}::uuid, cid, ${ver.id}::uuid, 100000, 'EGP', 30, 500, 'initial', ${woId}::uuid
        from gen
      )
      insert into public.subscription_activations (
        workspace_id, subscription_id, activated_at, delivery_event_id
      )
      select ${wsId}::uuid, sid,
             now() - (case when g % 4 = 0 then 45 else 10 end * interval '1 day'),
             gen_random_uuid()
      from gen
    `;

    // Mirror the AFTER INSERT trigger on public.clients (bypassed by replica mode during bulk seeding).
    const [hasNameCache] = await tx`
      select to_regclass('app_private.client_name_search') is not null as ok
    `;
    if (hasNameCache?.ok) {
      await tx`
        insert into app_private.client_name_search (client_id, workspace_id, name_search_v2)
        select id, workspace_id, app_private.normalize_search_text_v2(name)
        from public.clients
        where workspace_id = ${wsId}::uuid and name is not null and deletion_state = 'active'
        on conflict (client_id) do update
          set workspace_id = excluded.workspace_id,
              name_search_v2 = excluded.name_search_v2
      `;
    }
  });

  await db`analyze public.clients`;
  await db`analyze public.subscriptions`;
  await db`analyze public.client_trainer_assignments`;
  const [hasCacheTable] = await db`
    select to_regclass('app_private.client_name_search') is not null as ok
  `;
  if (hasCacheTable?.ok) {
    await db`analyze app_private.client_name_search`;
  }

  const defaultSort = { field: 'urgency', direction: 'asc' };
  const queries = [
    {
      label: 'page1-default',
      q: {
        search_tokens: [],
        filters: {},
        sort: defaultSort,
        page: { limit: 25, cursor: null },
      },
    },
    {
      label: 'name-en-prefix',
      q: {
        search_tokens: ['Omar'],
        filters: {},
        sort: defaultSort,
        page: { limit: 25, cursor: null },
      },
    },
    {
      label: 'name-ar-prefix',
      q: {
        search_tokens: ['أحمد'],
        filters: {},
        sort: defaultSort,
        page: { limit: 25, cursor: null },
      },
    },
    {
      label: 'phone-lookup',
      q: {
        search_tokens: ['01800005000'],
        filters: {},
        sort: defaultSort,
        page: { limit: 25, cursor: null },
      },
    },
    {
      label: 'telegram-lookup',
      q: {
        search_tokens: ['tgbench400'],
        filters: {},
        sort: defaultSort,
        page: { limit: 25, cursor: null },
      },
    },
    {
      label: 'status-filter',
      q: {
        search_tokens: [],
        filters: { status: ['active'] },
        sort: defaultSort,
        page: { limit: 25, cursor: null },
      },
    },
  ];

  async function measureRpc(rpcName, actorId) {
    const times = [];
    // 5 warmup runs + 30 measured runs
    for (let i = 0; i < 35; i++) {
      const sample = queries[i % queries.length];
      const t0 = performance.now();
      await db.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: actorId, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;
        if (rpcName === 'wo_client_place') {
          const [r] =
            await tx`select public.wo_client_place(${wsId}::uuid, ${tx.json(sample.q)}, null, 1) as res`;
          if (r?.res?.status !== 'ok')
            throw new Error(
              `wo_client_place returned ${JSON.stringify(r?.res?.status)}`,
            );
        } else {
          const [r] =
            await tx`select public.coach_client_place(${wsId}::uuid, ${tx.json(sample.q)}, null, 1, true) as res`;
          if (r?.res?.status !== 'ok')
            throw new Error(
              `coach_client_place returned ${JSON.stringify(r?.res?.status)}`,
            );
        }
      });
      const dt = performance.now() - t0;
      if (i >= 5) times.push(dt);
    }
    times.sort((a, b) => a - b);
    const p50 = percentile(times, 50);
    const p95 = percentile(times, 95);
    const p99 = percentile(times, 99);
    const max = percentile(times, 100);
    return {
      rpc: rpcName,
      warmupRuns: 5,
      measuredRuns: times.length,
      p50Ms: p50,
      p95Ms: p95,
      p99Ms: p99,
      maxMs: max,
      budgetP95Ms: 300,
      withinBudget: p95 <= 300,
    };
  }

  const results = [];
  results.push(await measureRpc('wo_client_place', woId));

  const explainPlans = {};
  const [hasCoachPlace] = await db`
    select to_regprocedure('public.coach_client_place(uuid,jsonb,uuid,integer,boolean)')::text as p
  `;
  if (hasCoachPlace?.p) {
    results.push(await measureRpc('coach_client_place', trId));
    // Capture EXPLAIN (ANALYZE, BUFFERS) on the 10k dataset for the selective search query
    explainPlans.coach_client_match = await db.begin(async (tx) => {
      const rows = await tx`
        explain (analyze, buffers, format text)
        select * from app_private.coach_client_match(${wsId}::uuid, ${tx.json(queries[0].q.search_tokens)})
      `;
      return rows.map((r) => r['QUERY PLAN']);
    });
    const [hasForIds] = await db`
      select to_regprocedure('app_private.po_client_list_for_ids(jsonb,uuid,uuid[])')::text as p
    `;
    if (hasForIds?.p) {
      explainPlans.coach_list_place_for_ids = await db.begin(async (tx) => {
        const matched = await tx`
          select id from app_private.coach_client_match(${wsId}::uuid, ${tx.json(queries[0].q.search_tokens)})
        `;
        const ids = matched.map((r) => r.id);
        const qNoTokens = {
          ...queries[0].q,
          search_tokens: [],
          filters: { ...(queries[0].q.filters || {}), workspaceIds: [wsId] },
        };
        const rows = await tx`
          explain (analyze, buffers, format text)
          select * from app_private.po_client_list_for_ids(${tx.json(qNoTokens)}, ${wsId}::uuid, ${ids}::uuid[])
        `;
        return rows.map((r) => r['QUERY PLAN']);
      });
    }
  }

  const allWithinBudget = results.every((r) => r.withinBudget);
  return {
    status: allWithinBudget ? 'PASS' : 'FAIL',
    datasetClients: 10000,
    budgetSource:
      'docs/DATA-LOADING-STANDARD.md (Database read, p95 <= 300ms at 10,000 clients)',
    results,
    explainPlans,
  };
}

async function main() {
  const report = {
    generatedAt: new Date().toISOString(),
    phaseAWoTransition: await phaseAWoTransition(),
    phaseBUpDownUp: await phaseBUpDownUp(),
    phaseC10kBenchmark: await phaseC10kBenchmark(),
  };
  writeFileSync(reportFile, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (report.phaseC10kBenchmark.status !== 'PASS') {
    console.error(
      '[migration-rehearsal-and-perf] 10k benchmark exceeded 300ms p95 budget!',
    );
    process.exit(1);
  }
}

main()
  .catch((err) => {
    console.error('[migration-rehearsal-and-perf] Failed:', err);
    process.exit(1);
  })
  .finally(() => db.end());
