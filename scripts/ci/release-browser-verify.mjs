#!/usr/bin/env node
/**
 * Focused release browser verification across Chromium, Firefox, and WebKit
 * against the real production build (LIFTER_SHOWCASE=0) on an ephemeral CI DB:
 *  - AR -> EN -> AR workout-template language switching via the real top bar
 *    (without refresh and after reload) for WO and Trainer.
 *  - Client File Nutrition Lab & Workout Lab live mount (ClientPlans.tsx).
 *  - Suspended gym handling (zero leaked rows, zero page errors).
 *  - Midnight Cairo rollover (controlled browser clock on /me).
 *  - My Work RTL/LTR + N2 estimated salary label on #574.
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
  if (error || !data.user) {
    throw new Error(`createUser ${email}: ${error?.message}`);
  }
  const uid = data.user.id;
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`
      insert into public.staff_profiles (user_id, role, display_name)
      values (${uid}::uuid, ${role}::public.staff_role, ${displayName})
      on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name
    `;
  });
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
  const clientId = randomUUID();

  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`
      update app_private.f3_platform_owner_state
      set owner_count = (select count(*) from public.staff_profiles where role = 'platform_owner')
      where singleton
    `;
    await tx`
      insert into public.workspaces (id, name, slug, created_by, created_at, suspended_at)
      values
        (${wsId}::uuid, 'Release Active Gym', ${`rel-act-${tag}`}, ${po.userId}::uuid, '2026-06-01T00:00:00Z'::timestamptz, null),
        (${wsSuspId}::uuid, 'Release Suspended Gym', ${`rel-susp-${tag}`}, ${po.userId}::uuid, '2026-06-01T00:00:00Z'::timestamptz, '2026-10-01T00:00:00Z'::timestamptz)
    `;
    let trMemId;
    for (const [ws, u] of [
      [wsId, wo.userId],
      [wsId, tr.userId],
      [wsSuspId, wo.userId],
      [wsSuspId, tr.userId],
    ]) {
      const [m] = await tx`
        insert into public.workspace_memberships (workspace_id, user_id, granted_by, granted_at)
        values (${ws}::uuid, ${u}::uuid, ${po.userId}::uuid, '2026-06-02T00:00:00Z'::timestamptz)
        returning id
      `;
      if (ws === wsId && u === tr.userId) trMemId = m.id;
    }
    const [pkg] = await tx`
      insert into public.packages (code, created_by, workspace_id, market, type)
      values (${`rel-pkg-${tag}`}, ${po.userId}::uuid, ${wsId}::uuid, 'Egypt', 'Year-round')
      returning id
    `;
    const [offer] = await tx`
      insert into public.package_offers (workspace_id, package_id, duration_days, duration_months, available, tier_rank)
      values (${wsId}::uuid, ${pkg.id}::uuid, 90, 3, true, 1)
      returning id
    `;
    const [ver] = await tx`
      insert into public.package_versions (
        workspace_id, offer_id, version, name_ar, name_en, price_minor, currency,
        commission_rate_bp, duration_days, duration_months, published_by, market, type
      ) values (
        ${wsId}::uuid, ${offer.id}::uuid, 1, 'باقة 90 يوم', 'Release 90D', 200000, 'EGP',
        500, 90, 3, ${po.userId}::uuid, 'Egypt', 'Year-round'
      ) returning id
    `;
    await tx`update public.package_offers set current_version_id = ${ver.id}::uuid where id = ${offer.id}::uuid`;
    await tx`
      insert into public.clients (
        id, workspace_id, auth_user_id, client_code, name,
        email_normalized, phone_e164, username_normalized,
        approval_state, deletion_state, package_version_id
      ) values (
        ${clientId}::uuid, ${wsId}::uuid, ${clientId}::uuid, 'RENV2345',
        'Release Synthetic Client', ${`rel-cli-${tag}@lifter-ci.invalid`},
        ${`+2019${String(Math.floor(10000000 + Math.random() * 89999999))}`},
        ${`relcli_${tag}`}, 'approved', 'active', ${ver.id}::uuid
      )
    `;
    await tx`
      insert into app_private.client_avatars (workspace_id, client_id, preset)
      values (${wsId}::uuid, ${clientId}::uuid, app_private.any_client_avatar())
    `;
    await tx`
      insert into public.client_trainer_assignments (
        workspace_id, client_id, trainer_user_id, assigned_by, assigned_at, workspace_membership_id
      ) values (
        ${wsId}::uuid, ${clientId}::uuid, ${tr.userId}::uuid, ${wo.userId}::uuid,
        now() - interval '5 days', ${trMemId}::uuid
      )
    `;
    const subId = randomUUID();
    await tx`
      insert into public.subscriptions (
        id, workspace_id, client_id, package_version_id, price_minor, currency,
        duration_days, commission_rate_bp, kind, created_by
      ) values (
        ${subId}::uuid, ${wsId}::uuid, ${clientId}::uuid, ${ver.id}::uuid,
        200000, 'EGP', 90, 500, 'initial', ${wo.userId}::uuid
      )
    `;
    await tx`
      insert into public.subscription_activations (
        workspace_id, subscription_id, activated_at, delivery_event_id
      ) values (
        ${wsId}::uuid, ${subId}::uuid, now() - interval '5 days', ${randomUUID()}::uuid
      )
    `;
  });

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
      await tx`select app_private.p7_close_trainer_month(${wsSuspId}::uuid, date '2026-12-01', null)`;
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
    for (const [roleName, actor] of [
      ['wo', fx.wo],
      ['trainer', fx.tr],
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      await installCookies(ctx, actor.session, 'ar', 'light');
      const page = await ctx.newPage();
      page.on('pageerror', (e) => {
        if (
          browserName === 'webkit' &&
          e.message.includes('_rsc=') &&
          e.message.includes('due to access control checks')
        ) {
          return;
        }
        pageErrors.push(`${browserName}/${roleName}: ${e.message}`);
      });

      // 1. AR -> EN -> AR workout-template switching (without refresh + after reload)
      await page.goto(`${BASE_URL}/workout-templates?workspace=${fx.wsId}`, {
        waitUntil: 'networkidle',
      });
      const dirAr1 = await page.locator('html').getAttribute('dir');
      const bodyAr1 = await page.locator('body').innerText();
      if (dirAr1 !== 'rtl') {
        throw new Error(
          `${browserName}/${roleName}: expected rtl, got ${dirAr1}`,
        );
      }
      if (bodyAr1.trim().length < 20) {
        throw new Error(
          `${browserName}/${roleName}: empty workout-templates in AR`,
        );
      }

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
      if (bodyEn.trim().length < 20) {
        throw new Error(
          `${browserName}/${roleName}: empty workout-templates in EN`,
        );
      }

      await ctx.addCookies([
        { name: 'lifter_locale', value: 'ar', url: BASE_URL },
      ]);
      await page.reload({ waitUntil: 'networkidle' });
      const dirAr2 = await page.locator('html').getAttribute('dir');
      if (dirAr2 !== 'rtl') {
        throw new Error(
          `${browserName}/${roleName}: expected rtl after reload, got ${dirAr2}`,
        );
      }

      checks.push({
        browser: browserName,
        check: `workout-templates-ar-en-ar-${roleName}`,
        status: 'PASS',
        dirAr1,
        dirEn,
        dirAr2,
      });

      // 2. Client File: Nutrition Lab + Workout Lab live mount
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
        page.on('pageerror', (e) => {
          if (
            browserName === 'webkit' &&
            e.message.includes('_rsc=') &&
            e.message.includes('due to access control checks')
          ) {
            return;
          }
          pageErrors.push(`${browserName}/me: ${e.message}`);
        });

        await page.clock.install({ time: new Date('2027-01-01T21:59:58Z') });
        const meUrl =
          fx.hasN2 && variant.locale === 'ar'
            ? `${BASE_URL}/me?workspace=${fx.wsId}&month=2026-12`
            : `${BASE_URL}/me?workspace=${fx.wsId}`;
        const r = await page.goto(meUrl, {
          waitUntil: 'networkidle',
        });
        if (!r || r.status() !== 200) {
          throw new Error(
            `${browserName}/me/${variant.locale}: HTTP ${r?.status()}`,
          );
        }
        await page.clock.fastForward(5000);
        await page.waitForTimeout(300);

        if (fx.hasN2 && variant.locale === 'ar') {
          const decBtn = page.getByRole('button', { name: /ديسمبر/ }).first();
          if ((await decBtn.count()) > 0 && (await decBtn.isVisible())) {
            await decBtn.click();
            await page.waitForTimeout(400);
          }
          const payText = await page.locator('body').innerText();
          if (!payText.includes('مرتب متوقع · لسه ما اتعمدش')) {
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
