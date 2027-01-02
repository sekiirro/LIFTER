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
      'authenticated', 'authenticated', ${email},
      crypt('SeedPass!2027', gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
      now(), now()
    )
  `;
  if (role) {
    await tx`
      insert into public.staff_profiles (user_id, role, display_name, email_normalized, active)
      values (${id}::uuid, ${role}::public.staff_role, ${displayName}, ${email.toLowerCase()}, true)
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
      'CI Seed Trainer 1',
    );
    const tr2Id = await createAuthUser(
      tx,
      'seed-tr2@lifter-ci.invalid',
      'trainer',
      'CI Seed Trainer 2',
    );
    const salesId = await createAuthUser(
      tx,
      'seed-sales@lifter-ci.invalid',
      'sales',
      'CI Seed Sales',
    );

    const wsActive = randomUUID();
    const wsSecond = randomUUID();
    const wsSuspended = randomUUID();

    for (const [id, name, slug, status] of [
      [wsActive, 'CI Seed Active Gym', 'ci-seed-active', 'active'],
      [wsSecond, 'CI Seed Second Gym', 'ci-seed-second', 'active'],
      [wsSuspended, 'CI Seed Suspended Gym', 'ci-seed-suspended', 'suspended'],
    ]) {
      await tx`
        insert into public.workspaces (id, name, slug, status, created_at)
        values (${id}::uuid, ${name}, ${slug}, ${status}::public.workspace_status, '2026-06-01T00:00:00Z'::timestamptz)
      `;
    }

    for (const [ws, uid] of [
      [wsActive, poId],
      [wsActive, woId],
      [wsActive, tr1Id],
      [wsActive, tr2Id],
      [wsActive, salesId],
      [wsSecond, poId],
      [wsSecond, tr1Id],
      [wsSuspended, poId],
      [wsSuspended, woId],
      [wsSuspended, tr1Id],
    ]) {
      await tx`
        insert into public.workspace_memberships (workspace_id, user_id, granted_by, granted_at)
        values (${ws}::uuid, ${uid}::uuid, ${poId}::uuid, '2026-06-02T00:00:00Z'::timestamptz)
      `;
    }

    // Packages + versions + registration links for active & second workspaces
    const pkgByWs = new Map();
    for (const ws of [wsActive, wsSecond]) {
      const pkgId = randomUUID();
      const verId = randomUUID();
      const linkId = randomUUID();
      await tx`
        insert into public.packages (id, workspace_id, created_by)
        values (${pkgId}::uuid, ${ws}::uuid, ${woId}::uuid)
      `;
      await tx`
        insert into public.package_versions (
          id, workspace_id, package_id, version_number, name_en, name_ar,
          duration_days, price_minor, currency, created_by
        ) values (
          ${verId}::uuid, ${ws}::uuid, ${pkgId}::uuid, 1,
          'Seed 90D Plan', 'باقة 90 يوم', 90, 300000, 'EGP', ${woId}::uuid
        )
      `;
      await tx`
        update public.packages set current_version_id = ${verId}::uuid where id = ${pkgId}::uuid
      `;
      await tx`
        insert into public.registration_links (
          id, workspace_id, token_hash, created_by
        ) values (
          ${linkId}::uuid, ${ws}::uuid, encode(sha256(${`seed-link-${ws}`}::bytea), 'hex'), ${woId}::uuid
        )
      `;
      pkgByWs.set(ws, { pkgId, verId, linkId });
    }

    // Seed 60 synthetic clients (50 in wsActive, 10 in wsSecond) with subscriptions & assignments
    let clientsSeeded = 0;
    const states = [
      'active',
      'active',
      'active',
      'expired',
      'pending_approval',
    ];
    for (let i = 1; i <= 60; i++) {
      const ws = i <= 50 ? wsActive : wsSecond;
      const { verId, linkId } = pkgByWs.get(ws);
      const authId = await createAuthUser(
        tx,
        `seed-client-${i}@lifter-ci.invalid`,
        null,
        null,
      );
      const clientId = randomUUID();
      const trainerId = i % 2 === 0 ? tr1Id : tr2Id;
      const phone = `+201599${String(100000 + i).slice(-6)}`;
      await tx`
        insert into public.clients (
          id, workspace_id, auth_user_id, registration_link_id, package_version_id,
          email_normalized, phone_e164, name, username
        ) values (
          ${clientId}::uuid, ${ws}::uuid, ${authId}::uuid, ${linkId}::uuid, ${verId}::uuid,
          ${`seed-client-${i}@lifter-ci.invalid`}, ${phone},
          ${`Seed Client ${i}`}, ${`seedclient${i}`}
        )
      `;
      await tx`
        insert into public.client_trainer_assignments (
          workspace_id, client_id, trainer_user_id, assigned_by, assigned_at
        ) values (
          ${ws}::uuid, ${clientId}::uuid, ${trainerId}::uuid, ${woId}::uuid,
          '2026-09-01T00:00:00Z'::timestamptz
        )
      `;
      const st = states[i % states.length];
      if (st !== 'pending_approval') {
        const startOffset = st === 'expired' ? -120 : -20;
        const endOffset = st === 'expired' ? -10 : 70;
        await tx`
          insert into public.subscriptions (
            workspace_id, client_id, package_version_id, status,
            starts_on, ends_on
          ) values (
            ${ws}::uuid, ${clientId}::uuid, ${verId}::uuid,
            ${st}::public.subscription_status,
            (current_date + ${startOffset} * interval '1 day')::date,
            (current_date + ${endOffset} * interval '1 day')::date
          )
        `;
      }
      clientsSeeded++;
    }

    return {
      workspaces: 3,
      staff: 5,
      clients: clientsSeeded,
    };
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
