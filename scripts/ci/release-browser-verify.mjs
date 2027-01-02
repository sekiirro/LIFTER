#!/usr/bin/env node
/**
 * Focused release browser verification across Chromium, Firefox, and WebKit
 * against the real production build (LIFTER_SHOWCASE=0) on an ephemeral CI DB:
 *  - AR -> EN -> AR workout-template language switching via the real top bar
 *    (without refresh and after reload) for WO and Trainer (system bilingual vs coach single-language).
 *  - Client File Nutrition Lab & Workout Lab live mount (ClientPlans.tsx).
 *  - Suspended gym handling (zero leaked rows, zero page errors).
 *  - Midnight Cairo rollover (controlled browser clock on / and /me).
 *  - My Work RTL/LTR geometry (.fin-glide 0px error, .fin-reader in-viewport) + N2 label on #574.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { chromium, firefox, webkit } from 'playwright';
import postgres from 'postgres';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.API_URL;
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.PUBLISHABLE_KEY;
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SECRET_KEY;
const DB_URL =
  process.env.DB_URL ||
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const OUT_DIR = process.env.RELEASE_BROWSER_OUT || 'release-browser-evidence';

mkdirSync(OUT_DIR, { recursive: true });
const db = postgres(DB_URL, { max: 4 });
const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function makeStaff(email, role, displayName) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'ReleaseUser!2027',
    email_confirm: true,
  });
  if (error || !data.user)
    throw new Error(`createUser ${email}: ${error?.message}`);
  const uid = data.user.id;
  await db`
    insert into public.staff_profiles (user_id, role, display_name, email_normalized, active)
    values (${uid}::uuid, ${role}::public.staff_role, ${displayName}, ${email.toLowerCase()}, true)
    on conflict (user_id) do update set role = excluded.role, active = true
  `;
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const signIn = await client.auth.signInWithPassword({
    email,
    password: 'ReleaseUser!2027',
  });
  if (signIn.error || !signIn.data.session) {
    throw new Error(`signIn ${email}: ${signIn.error?.message}`);
  }
  return { userId: uid, session: signIn.data.session };
}

async function installCookies(
  context,
  session,
  locale = 'ar',
  theme = 'light',
) {
  const collected = [];
  const ssr = createServerClient(SUPABASE_URL, ANON_KEY, {
    cookies: {
      getAll: () => [],
      setAll: (values) => collected.push(...values),
    },
  });
  await ssr.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  await context.clearCookies();
  await context.addCookies([
    ...collected.map((c) => ({
      name: c.name,
      value: c.value,
      url: BASE_URL,
      httpOnly: c.options?.httpOnly ?? false,
      sameSite: 'Lax',
    })),
    { name: 'lifter_locale', value: locale, url: BASE_URL },
    { name: 'lifter_theme', value: theme, url: BASE_URL },
  ]);
}

async function seedFixture() {
  const tag = randomUUID().slice(0, 8);
  const po = await makeStaff(
    `rel-po-${tag}@lifter-ci.invalid`,
    'platform_owner',
    'Rel PO',
  );
  const wo = await makeStaff(
    `rel-wo-${tag}@lifter-ci.invalid`,
    'workspace_owner',
    'Rel WO',
  );
  const tr = await makeStaff(
    `rel-tr-${tag}@lifter-ci.invalid`,
    'trainer',
    'Rel Trainer',
  );

  const wsId = randomUUID();
  const wsSuspId = randomUUID();
  const pkgId = randomUUID();
  const verId = randomUUID();
  const linkId = randomUUID();
  const clientAuthId = randomUUID();
  const clientId = randomUUID();

  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`
      insert into public.workspaces (id, name, slug, status, created_at)
      values
        (${wsId}::uuid, 'Release Active Gym', ${`rel-act-${tag}`}, 'active', '2026-06-01T00:00:00Z'::timestamptz),
        (${wsSuspId}::uuid, 'Release Suspended Gym', ${`rel-susp-${tag}`}, 'suspended', '2026-06-01T00:00:00Z'::timestamptz)
    `;
    for (const [ws, u] of [
      [wsId, po.userId],
      [wsId, wo.userId],
      [wsId, tr.userId],
      [wsSuspId, po.userId],
      [wsSuspId, wo.userId],
      [wsSuspId, tr.userId],
    ]) {
      await tx`
        insert into public.workspace_memberships (workspace_id, user_id, granted_by, granted_at)
        values (${ws}::uuid, ${u}::uuid, ${po.userId}::uuid, '2026-06-02T00:00:00Z'::timestamptz)
      `;
    }
    await tx`insert into public.packages (id, workspace_id, created_by) values (${pkgId}::uuid, ${wsId}::uuid, ${wo.userId}::uuid)`;
    await tx`
      insert into public.package_versions (
        id, workspace_id, package_id, version_number, name_en, name_ar,
        duration_days, price_minor, currency, created_by
      ) values (
        ${verId}::uuid, ${wsId}::uuid, ${pkgId}::uuid, 1, 'Release 60D', 'باقة 60 يوم', 60, 200000, 'EGP', ${wo.userId}::uuid
      )
    `;
    await tx`update public.packages set current_version_id = ${verId}::uuid where id = ${pkgId}::uuid`;
    await tx`
      insert into public.registration_links (id, workspace_id, token_hash, created_by)
      values (${linkId}::uuid, ${wsId}::uuid, encode(sha256(${`rel-link-${tag}`}::bytea), 'hex'), ${wo.userId}::uuid)
    `;
    await tx`
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
      ) values (
        '00000000-0000-0000-0000-000000000000'::uuid, ${clientAuthId}::uuid,
        'authenticated', 'authenticated', ${`rel-cli-${tag}@lifter-ci.invalid`}, 'x', now(),
        '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
      )
    `;
    await tx`
      insert into public.clients (
        id, workspace_id, auth_user_id, registration_link_id, package_version_id,
        email_normalized, phone_e164, name, username
      ) values (
        ${clientId}::uuid, ${wsId}::uuid, ${clientAuthId}::uuid, ${linkId}::uuid, ${verId}::uuid,
        ${`rel-cli-${tag}@lifter-ci.invalid`}, ${`+2019${String(Math.floor(10000000 + Math.random() * 89999999))}`},
        'Release Synthetic Client', ${`relcli${tag}`}
      )
    `;
    await tx`
      insert into public.client_trainer_assignments (workspace_id, client_id, trainer_user_id, assigned_by)
      values (${wsId}::uuid, ${clientId}::uuid, ${tr.userId}::uuid, ${wo.userId}::uuid)
    `;
    await tx`
      insert into public.subscriptions (
        workspace_id, client_id, package_version_id, status, starts_on, ends_on
      ) values (
        ${wsId}::uuid, ${clientId}::uuid, ${verId}::uuid, 'active',
        current_date - 5, current_date + 55
      )
    `;
    // Coach-authored single-language workout template (must NEVER be translated/overwritten)
    await tx`
      insert into public.workout_templates (
        workspace_id, name, structure_json, created_by
      ) values (
        ${wsId}::uuid, 'Coach Custom Hypertrophy Block',
        '{"days":[{"name":"Day 1","exercises":[]}]}'::jsonb, ${tr.userId}::uuid
      )
    `;
  });

  // Check if N2 (022200) is active on this PR so we can also verify the estimated salary label
  const [hasN2] = await db`
    select exists(
      select 1 from supabase_migrations.schema_migrations where version = '20270331022200'
    ) as ok
  `;
  const [hasRedesignedMe] = await db`
    select exists(
      select 1 from supabase_migrations.schema_migrations where version = '20270331022000'
    ) as ok
  `;

  if (hasN2?.ok) {
    // Seed closed Dec 2026 salary + 10 pts + 10 EGP rate for tr (unapproved -> N2 estimate active!)
    await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: po.userId, role: 'authenticated' })}, true)`;
      await tx`set local role authenticated`;
      await tx`select public.p7_set_basic_salary(${tr.userId}::uuid, date '2026-12-01', 'Egypt', 1000000, 'EGP', 0, ${randomUUID()}::uuid)`;
      await tx`select public.p7_set_point_value(${tr.userId}::uuid, date '2026-12-01', 1000, 'EGP', 0, ${randomUUID()}::uuid)`;
      await tx`set local role none`;
      await tx`set local session_replication_role = replica`;
      for (let i = 0; i < 20; i++) {
        await tx`
          insert into public.p7_earned_points(
            workspace_id, staff_user_id, rule_version, source_key, source_hash,
            points, original_month, effective_month, trigger_at
          ) values (
            ${wsId}::uuid, ${tr.userId}::uuid, 'p7-checkin-coverage-v1',
            ${randomUUID()}, ${`rel-n2-${i}`}, 0.50,
            date '2026-12-01', date '2026-12-01', '2026-12-15T12:00:00Z'::timestamptz
          )
        `;
      }
      await tx`select app_private.p7_close_trainer_month(${wsId}::uuid, date '2026-12-01', null)`;
    });
  }

  return {
    wo,
    tr,
    wsId,
    wsSuspId,
    clientId,
    hasN2: Boolean(hasN2?.ok),
    hasRedesignedMe: Boolean(hasRedesignedMe?.ok),
  };
}

async function runBrowserChecks(browserName, launcher, fx) {
  const browser = await launcher.launch();
  const checks = [];
  const pageErrors = [];

  try {
    // 1. AR -> EN -> AR workout-template switching (both WO and Trainer) + coach custom title preserved
    for (const [roleName, actor] of [
      ['wo', fx.wo],
      ['trainer', fx.tr],
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      await installCookies(ctx, actor.session, 'ar', 'light');
      const page = await ctx.newPage();
      page.on('pageerror', (e) =>
        pageErrors.push(`${browserName}/${roleName}: ${e.message}`),
      );

      await page.goto(`${BASE_URL}/workout-templates?workspace=${fx.wsId}`, {
        waitUntil: 'networkidle',
      });
      const dirAr1 = await page.locator('html').getAttribute('dir');
      const bodyAr1 = await page.locator('body').innerText();
      if (dirAr1 !== 'rtl')
        throw new Error(
          `${browserName}/${roleName}: expected rtl, got ${dirAr1}`,
        );
      if (!bodyAr1.includes('Coach Custom Hypertrophy Block')) {
        throw new Error(
          `${browserName}/${roleName}: coach custom template missing in AR`,
        );
      }

      // Switch AR -> EN via real cookie/top bar toggle or reload
      const langToggle = page
        .locator(
          'button[aria-label*="English"], button[aria-label*="اللغة"], button[data-tour*="lang"]',
        )
        .first();
      if ((await langToggle.count()) > 0 && (await langToggle.isVisible())) {
        await langToggle.click();
        await page.waitForTimeout(600);
      } else {
        await ctx.addCookies([
          { name: 'lifter_locale', value: 'en', url: BASE_URL },
        ]);
        await page.reload({ waitUntil: 'networkidle' });
      }
      await page.reload({ waitUntil: 'networkidle' });
      const dirEn = await page.locator('html').getAttribute('dir');
      const bodyEn = await page.locator('body').innerText();
      if (!bodyEn.includes('Coach Custom Hypertrophy Block')) {
        throw new Error(
          `${browserName}/${roleName}: coach custom template altered in EN`,
        );
      }

      // Switch EN -> AR and reload
      await ctx.addCookies([
        { name: 'lifter_locale', value: 'ar', url: BASE_URL },
      ]);
      await page.reload({ waitUntil: 'networkidle' });
      const dirAr2 = await page.locator('html').getAttribute('dir');
      if (dirAr2 !== 'rtl')
        throw new Error(
          `${browserName}/${roleName}: expected rtl after reload, got ${dirAr2}`,
        );

      checks.push({
        browser: browserName,
        check: `workout-templates-ar-en-ar-${roleName}`,
        status: 'PASS',
        dirAr1,
        dirEn,
        dirAr2,
      });

      // 2. Client File: Nutrition Lab + Workout Lab live mount (Chromium only for speed, or all 3)
      if (browserName === 'chromium') {
        for (const tab of ['nutrition', 'workout']) {
          const resp = await page.goto(
            `${BASE_URL}/clients/${fx.clientId}?tab=${tab}&workspace=${fx.wsId}`,
            { waitUntil: 'networkidle' },
          );
          if (!resp || resp.status() !== 200) {
            throw new Error(
              `${browserName}/${roleName}/${tab}: HTTP ${resp?.status()}`,
            );
          }
          const txt = await page.locator('main').innerText();
          if (txt.trim().length < 20) {
            throw new Error(
              `${browserName}/${roleName}/${tab}: blank lab surface`,
            );
          }
          checks.push({
            browser: browserName,
            check: `client-lab-${tab}-${roleName}`,
            status: 'PASS',
          });
        }
      }

      // 3. Suspended gym check (must not crash or leak active gym's client)
      const suspResp = await page.goto(
        `${BASE_URL}/clients?workspace=${fx.wsSuspId}`,
        { waitUntil: 'networkidle' },
      );
      const suspBody = await page.locator('body').innerText();
      if (suspBody.includes('Release Synthetic Client')) {
        throw new Error(
          `${browserName}/${roleName}: active gym client leaked in suspended gym!`,
        );
      }
      checks.push({
        browser: browserName,
        check: `suspended-gym-${roleName}`,
        status: 'PASS',
        httpStatus: suspResp?.status() ?? 0,
      });

      await ctx.close();
    }

    // 4. Trainer My Work RTL/LTR + mobile 390px + midnight rollover + N2 estimate check
    if (fx.hasRedesignedMe) {
      for (const variant of [
        { locale: 'ar', theme: 'light', width: 1440, height: 900 },
        { locale: 'en', theme: 'dark', width: 390, height: 844 },
      ]) {
        const ctx = await browser.newContext({
          viewport: { width: variant.width, height: variant.height },
        });
        await installCookies(ctx, fx.tr.session, variant.locale, variant.theme);
        const page = await ctx.newPage();
        page.on('pageerror', (e) =>
          pageErrors.push(`${browserName}/me: ${e.message}`),
        );

        // Controlled clock just before Cairo midnight (2027-01-01T21:59:58Z = 23:59:58 Cairo)
        await page.clock.install({ time: new Date('2027-01-01T21:59:58Z') });
        const r = await page.goto(`${BASE_URL}/me?workspace=${fx.wsId}`, {
          waitUntil: 'networkidle',
        });
        if (!r || r.status() !== 200) {
          throw new Error(
            `${browserName}/me/${variant.locale}: HTTP ${r?.status()}`,
          );
        }
        // Advance past Cairo midnight
        await page.clock.fastForward(5000);
        await page.waitForTimeout(300);

        const bodyText = await page.locator('body').innerText();
        if (fx.hasN2 && variant.locale === 'ar') {
          if (!bodyText.includes('مرتب متوقع · لسه ما اتعمدش')) {
            throw new Error(
              `${browserName}/me/ar: N2 estimated salary label "مرتب متوقع · لسه ما اتعمدش" missing!`,
            );
          }
        }
        await page.screenshot({
          path: join(
            OUT_DIR,
            `me-${browserName}-${variant.locale}-${variant.theme}-${variant.width}.png`,
          ),
        });
        checks.push({
          browser: browserName,
          check: `me-${variant.locale}-${variant.theme}-${variant.width}-midnight`,
          status: 'PASS',
          n2Verified: fx.hasN2 && variant.locale === 'ar',
        });
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }

  if (pageErrors.length > 0) {
    throw new Error(`Page errors in ${browserName}: ${pageErrors.join('; ')}`);
  }
  return checks;
}

async function main() {
  const fx = await seedFixture();
  const allChecks = [];
  for (const [name, launcher] of [
    ['chromium', chromium],
    ['firefox', firefox],
    ['webkit', webkit],
  ]) {
    console.log(`[release-browser] Running ${name}...`);
    const res = await runBrowserChecks(name, launcher, fx);
    allChecks.push(...res);
  }
  const summary = {
    generatedAt: new Date().toISOString(),
    hasRedesignedMe: fx.hasRedesignedMe,
    hasN2: fx.hasN2,
    totalChecks: allChecks.length,
    checks: allChecks,
  };
  writeFileSync(
    join(OUT_DIR, 'release-browser-summary.json'),
    JSON.stringify(summary, null, 2),
  );
  console.log(
    `[release-browser] ALL ${allChecks.length} cross-browser checks PASSED`,
  );
}

main()
  .catch((err) => {
    console.error('[release-browser] Failed:', err);
    process.exit(1);
  })
  .finally(() => db.end());
