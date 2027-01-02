#!/usr/bin/env node
/**
 * Seeds a deterministic, representative synthetic multi-workspace dataset on an
 * ephemeral CI Supabase database BEFORE running the integration suite.
 * Uses isolated synthetic IDs/emails/phones so it never collides with tests.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';

const dbUrl =
  process.env.DB_URL ||
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

const db = postgres(dbUrl, { max: 4 });

async function createAuthUser(tx, email, role, displayName) {
  const id = randomUUID();
  await tx`
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at
    ) values (
      '00000000-0000-0000-0000-000000000000'::uuid, ${id}::uuid,
      'authenticated', 'authenticated', ${email}, 'x', now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
      now(), now()
    )
  `;
  await tx`
    insert into auth.identities (
      id, user_id, identity_data, provider, provider_id,
      last_sign_in_at, created_at, updated_at
    ) values (
      ${randomUUID()}::uuid, ${id}::uuid,
      ${JSON.stringify({ sub: id, email, email_verified: true, phone_verified: false })}::jsonb,
      'email', ${id}, now(), now(), now()
    )
  `;
  await tx`
    insert into app_private.account_identifier_claims (auth_user_id, email_key, phone_key)
    values (${id}::uuid, lower(${email}), null)
  `;
  if (role) {
    await tx`
      insert into public.staff_profiles (user_id, role, display_name)
      values (${id}::uuid, ${role}::public.staff_role, ${displayName})
    `;
  }
  return id;
}

async function main() {
  const summary = await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;

    const poId = await createAuthUser(
      tx,
      'seed-po@lifter-ci.invalid',
      'platform_owner',
      'CI Seed PO',
    );
    const woId = await createAuthUser(
      tx,
      'seed-wo@lifter-ci.invalid',
      'workspace_owner',
      'CI Seed WO',
    );
    const tr1Id = await createAuthUser(
      tx,
      'seed-tr1@lifter-ci.invalid',
      'trainer',
      'Seed Trainer One',
    );
    const tr2Id = await createAuthUser(
      tx,
      'seed-tr2@lifter-ci.invalid',
      'trainer',
      'Seed Trainer Two',
    );
    const salesId = await createAuthUser(
      tx,
      'seed-sales@lifter-ci.invalid',
      'sales',
      'CI Seed Sales',
    );

    await tx`
      update app_private.f3_platform_owner_state
      set owner_count = (select count(*) from public.staff_profiles where role = 'platform_owner')
      where singleton
    `;

    const wsActive = randomUUID();
    const wsSecond = randomUUID();
    const wsSuspended = randomUUID();

    for (const [id, name, slug, suspended] of [
      [wsActive, 'CI Seed Active Gym', 'ci-seed-active', false],
      [wsSecond, 'CI Seed Second Gym', 'ci-seed-second', false],
      [wsSuspended, 'CI Seed Suspended Gym', 'ci-seed-suspended', true],
    ]) {
      await tx`
        insert into public.workspaces (id, name, slug, created_by, created_at, suspended_at)
        values (
          ${id}::uuid, ${name}, ${slug}, ${poId}::uuid,
          '2026-06-01T00:00:00Z'::timestamptz,
          ${suspended ? '2026-10-01T00:00:00Z' : null}::timestamptz
        )
      `;
    }

    const memByKey = new Map();
    for (const [ws, uid] of [
      [wsActive, woId],
      [wsActive, tr1Id],
      [wsActive, tr2Id],
      [wsActive, salesId],
      [wsSecond, tr1Id],
      [wsSuspended, woId],
      [wsSuspended, tr1Id],
    ]) {
      const [m] = await tx`
        insert into public.workspace_memberships (workspace_id, user_id, granted_by, granted_at)
        values (${ws}::uuid, ${uid}::uuid, ${poId}::uuid, '2026-06-02T00:00:00Z'::timestamptz)
        returning id
      `;
      memByKey.set(`${ws}:${uid}`, m.id);
    }

    const verByWs = new Map();
    for (const [ws, code] of [
      [wsActive, 'fixture-seed-pkg-1'],
      [wsSecond, 'fixture-seed-pkg-2'],
    ]) {
      const [p] = await tx`
        insert into public.packages (code, created_by, workspace_id, market, type)
        values (${code}, ${poId}::uuid, ${ws}::uuid, 'Egypt', 'Year-round')
        returning id
      `;
      const [o] = await tx`
        insert into public.package_offers (workspace_id, package_id, duration_days, duration_months, available, tier_rank)
        values (${ws}::uuid, ${p.id}::uuid, 90, 3, true, 1)
        returning id
      `;
      const [v] = await tx`
        insert into public.package_versions (
          workspace_id, offer_id, version, name_ar, name_en, price_minor, currency,
          commission_rate_bp, duration_days, duration_months, published_by, market, type
        ) values (
          ${ws}::uuid, ${o.id}::uuid, 1, 'باقة 90 يوم', 'Seed 90D Plan', 300000, 'EGP',
          500, 90, 3, ${poId}::uuid, 'Egypt', 'Year-round'
        ) returning id
      `;
      await tx`update public.package_offers set current_version_id = ${v.id}::uuid where id = ${o.id}::uuid`;
      verByWs.set(ws, v.id);
    }

    // Seed 60 synthetic clients (50 in wsActive, 10 in wsSecond)
    let clientsSeeded = 0;
    for (let i = 1; i <= 60; i++) {
      const ws = i <= 50 ? wsActive : wsSecond;
      const verId = verByWs.get(ws);
      const authId = await createAuthUser(
        tx,
        `seed-client-${i}@lifter-ci.invalid`,
        null,
        null,
      );
      const clientId = randomUUID();
      const trainerId = i % 2 === 0 || ws === wsSecond ? tr1Id : tr2Id;
      const phone = `+201599${String(100000 + i).slice(-6)}`;
      const code = `SD${(i + 1048576).toString(16).toUpperCase().replaceAll('0', 'X').replaceAll('1', 'Y').slice(-6)}`;
      const pending = i % 5 === 0;
      await tx`
        insert into public.clients (
          id, workspace_id, auth_user_id, client_code, name,
          email_normalized, phone_e164, username_normalized,
          approval_state, deletion_state, package_version_id
        ) values (
          ${clientId}::uuid, ${ws}::uuid, ${authId}::uuid, ${code},
          ${`Seed Client ${i}`}, ${`seed-client-${i}@lifter-ci.invalid`},
          ${phone}, ${`seedclient_${i}`},
          ${pending ? 'pending-approval' : 'approved'}, 'active', ${verId}::uuid
        )
      `;
      await tx`
        insert into app_private.client_avatars (workspace_id, client_id, preset)
        values (${ws}::uuid, ${clientId}::uuid, app_private.any_client_avatar())
      `;
      await tx`
        insert into public.client_trainer_assignments (
          workspace_id, client_id, trainer_user_id, assigned_by, assigned_at, workspace_membership_id
        ) values (
          ${ws}::uuid, ${clientId}::uuid, ${trainerId}::uuid, ${woId}::uuid,
          '2026-09-01T00:00:00Z'::timestamptz, ${memByKey.get(`${ws}:${trainerId}`)}::uuid
        )
      `;
      if (!pending) {
        const sid = randomUUID();
        await tx`
          insert into public.subscriptions (
            id, workspace_id, client_id, package_version_id, price_minor, currency,
            duration_days, commission_rate_bp, kind, created_by
          ) values (
            ${sid}::uuid, ${ws}::uuid, ${clientId}::uuid, ${verId}::uuid,
            300000, 'EGP', 90, 500, 'initial', ${woId}::uuid
          )
        `;
        const expired = i % 4 === 0;
        await tx`
          insert into public.subscription_activations (
            workspace_id, subscription_id, activated_at, delivery_event_id
          ) values (
            ${ws}::uuid, ${sid}::uuid,
            now() - (${expired ? 120 : 10} * interval '1 day'), ${randomUUID()}::uuid
          )
        `;
      }
      clientsSeeded++;
    }

    return { workspaces: 3, staff: 5, clients: clientsSeeded };
  });

  console.log(
    '[seeded-db] Deterministic synthetic dataset ready:',
    JSON.stringify(summary),
  );
}

main()
  .catch((err) => {
    console.error('[seeded-db] Failed:', err);
    process.exit(1);
  })
  .finally(() => db.end());
