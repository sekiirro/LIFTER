import { sql } from './harness';

/**
 * The two gyms, the owner, the Platform Owner and the coaches that the tests of the owner's pages speak of by name.
 * The shared Lab has them already, and nothing is touched there. A database built from nothing gets them here, once: twenty-one
 * approved clients in every state of a subscription, five who wait for approval, paid instalments, coaches, a weekly check-in,
 * plans and notices. All of it is made up. Rows are written straight into the tables: their own rules are tested elsewhere.
 */
export const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
export const OTHER_GYM = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
/** A gym none of the coaches above works in, with one client of its own. */
export const FAR_GYM = '99990000-0000-4000-8000-000000010000';
export const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
export const PLATFORM_OWNER = '926bf3d6-d98e-4531-ac27-325aa4c04534';
export const COACH = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const COACHES = [
  COACH,
  '2bc0d8c9-180e-44ca-bb2b-49bb8d5c0218',
  'd5d79724-9a68-4c82-8efe-603f8694a811',
];

export async function ownerGym() {
  const db = sql();
  try {
    await db.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext('owner-gym-fixture'))`;
      const [there] =
        await tx`select 1 from public.workspaces where id = ${GYM}`;
      if (there) return;
      await tx`set local session_replication_role = replica`;
      const staff = [
        [PLATFORM_OWNER, 'platform_owner', 'Platform Owner'],
        [OWNER, 'workspace_owner', 'Gym Owner'],
        [COACHES[0]!, 'trainer', 'Karim Mahmoud'],
        [COACHES[1]!, 'trainer', 'Yasmin Ali'],
        [COACHES[2]!, 'trainer', 'Omar Hassan'],
      ] as const;
      for (const [id, role, name] of staff) {
        await tx`insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
          values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${`owner-gym-${id.slice(0, 8)}@example.test`}, '{}', '{}', now(), now())
          on conflict do nothing`;
        await tx`insert into public.staff_profiles (user_id, role, display_name) values (${id}, ${role}, ${name}) on conflict do nothing`;
      }
      /* The number of Platform Owners is kept beside them, by a trigger that sleeps here. */
      await tx`update app_private.f3_platform_owner_state set owner_count = (select count(*) from public.staff_profiles where role = 'platform_owner') where singleton`;
      await tx`insert into public.workspaces (id, name, slug, created_by) values
        (${GYM}, 'P9 Cairo Studio', 'owner-gym-cairo', ${PLATFORM_OWNER}), (${OTHER_GYM}, 'P9 Alexandria Studio', 'owner-gym-alexandria', ${PLATFORM_OWNER})`;
      await tx`insert into public.workspace_memberships (workspace_id, user_id, granted_by)
        select ${GYM}, u, ${PLATFORM_OWNER} from unnest(${[OWNER, ...COACHES]}::uuid[]) u`;

      const [pack] = await tx`
        with p as (insert into public.packages (code, created_by, workspace_id, market, type)
            values ('fixture-owner-gym', ${PLATFORM_OWNER}, ${GYM}, 'Egypt', 'Year-round') returning id),
          o as (insert into public.package_offers (workspace_id, package_id, duration_days, duration_months, available, tier_rank)
            select ${GYM}, p.id, 30, 1, true, 1 from p returning id),
          v as (insert into public.package_versions (workspace_id, offer_id, version, name_ar, name_en, price_minor, currency, commission_rate_bp,
              duration_days, duration_months, published_by, market, type)
            select ${GYM}, o.id, 1, 'باقة بداية الحركة', 'Move Better Starter', 84000, 'EGP', 500, 30, 1, ${PLATFORM_OWNER}, 'Egypt', 'Year-round' from o returning id, offer_id)
        select id, offer_id from v`;
      await tx`update public.package_offers set current_version_id = ${pack!.id} where id = ${pack!.offer_id}`;

      /* 1 to 21 are approved: seven run, three end within the week, six ended, five wait for their start. 22 to 26 wait for approval. */
      await tx`create temp table og on commit drop as
        select n, gen_random_uuid() as id, gen_random_uuid() as account, gen_random_uuid() as link, gen_random_uuid() as sub, gen_random_uuid() as step, gen_random_uuid() as paid,
          now() - interval '60 days' + n * interval '1 hour' as made, n <= 21 as approved,
          case when n <= 7 then 5 + n when n <= 10 then 16 + n when n <= 16 then 30 + n end as ago
        from generate_series(1, 26) n`;
      await tx`insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        select account, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner-gym-client-' || n || '@example.test', '{}', '{}', made, made from og`;
      await tx`insert into public.registration_links (workspace_id, id, package_version_id, token_hash, created_by, created_at, expires_at, consumed_at, price_minor, currency, duration_days, duration_months, commission_rate_bp)
        select ${GYM}, link, ${pack!.id}, encode(extensions.digest(link::text, 'sha256'), 'hex'), ${OWNER}, made - interval '1 hour', made + interval '23 hours', made, 84000, 'EGP', 30, 1, 500 from og`;
      await tx`insert into public.clients (id, workspace_id, auth_user_id, registration_link_id, package_version_id, email_normalized, phone_e164, name, approval_state, created_at, date_of_birth, username_normalized, client_code)
        select id, ${GYM}, account, link, ${pack!.id}, 'owner-gym-client-' || n || '@example.test', '+2010' || lpad(n::text, 8, '7'), case n when 3 then 'سلمى محمد' else (array['Mona','Omar','Salma','Karim','Nour','Adam'])[1 + n % 6] || ' Test ' || chr(64 + n) end,
          case when approved then 'approved' else 'pending-approval' end, case when approved then made else now() - n * interval '5 hours' end, '1994-05-06', 'ownergym' || n, translate(upper(lpad(to_hex(800000 + n), 8, '2')), '01', 'XY') from og`;
      await tx`insert into app_private.client_avatars (workspace_id, client_id, preset) select ${GYM}, id, app_private.any_client_avatar() from og on conflict do nothing`;
      await tx`insert into public.subscriptions (id, workspace_id, client_id, registration_link_id, package_version_id, price_minor, currency, commission_rate_bp, duration_days, duration_months, created_by, created_at)
        select sub, ${GYM}, id, link, ${pack!.id}, 84000, 'EGP', 500, 30, 1, ${OWNER}, made from og where approved`;
      await tx`insert into public.subscription_installments (id, workspace_id, subscription_id, seq, amount_minor, currency, issued_day_offset, source_kind)
        select step, ${GYM}, sub, 1, 84000, 'EGP', 0, 'single_payment' from og where approved`;
      await tx`insert into public.payment_events (id, workspace_id, subscription_id, obligation_id, installment_seq, revision, kind, amount_minor, currency, commission_minor, collected_on, effective_on, recorded_by, recorded_at, operation_id)
        select paid, ${GYM}, sub, step, 1, 1, 'collection', 84000, 'EGP', 4200, made::date, made::date, ${OWNER}, made, gen_random_uuid() from og where approved`;
      await tx`insert into app_private.registration_approval_events (workspace_id, client_id, subscription_id, approved_at) select ${GYM}, id, sub, made from og where approved`;
      await tx`insert into public.subscription_activations (workspace_id, subscription_id, activated_at, delivery_event_id)
        select ${GYM}, sub, now() - ago * interval '1 day', gen_random_uuid() from og where ago is not null`;
      /* Two have no coach. */
      await tx`insert into public.client_trainer_assignments (workspace_id, client_id, trainer_user_id, assignment_source, assigned_by, assigned_at, workspace_membership_id)
        select ${GYM}, og.id, m.user_id, 'po_manual', ${PLATFORM_OWNER}, og.made, m.id from og
        join public.workspace_memberships m on m.workspace_id = ${GYM} and m.user_id = (${COACHES}::uuid[])[1 + og.n % 3] where og.approved and og.n not in (7, 21)`;
      await tx`insert into public.plan_roots (workspace_id, client_id, plan_kind, created_by)
        select ${GYM}, id, k, ${COACH} from og cross join unnest(array['workout', 'nutrition']) k where ago is not null`;

      const [form] =
        await tx`insert into public.forms (workspace_id, name) values (${GYM}, 'Weekly check-in') returning id`;
      await tx`insert into public.form_versions (workspace_id, form_id, version_number, terms_policy_version, definition, status, published_at)
        values (${GYM}, ${form!.id}, 1, 'test', '{}', 'published', now())`;
      const [policy] =
        await tx`insert into app_private.form_assignment_policies (workspace_id, form_id, version_number, audience_kind, trigger_kind, timing, stop_conditions, configured_by)
        values (${GYM}, ${form!.id}, 1, 'all_active_clients', 'weekly_checkin', '{"client_deadline_days":3}', '{"frozen":true,"inactive":true}', ${OWNER}) returning id`;
      await tx`with a as (insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot, occurrence_key, client_deadline_at, policy_id, configured_by, created_at)
          select ${GYM}, id, ${form!.id}, 1, 'test', '{}', 'weekly_checkin:' || to_char(now(), 'YYYY-MM-DD'), now() + interval '1 day', ${policy!.id}, ${OWNER}, now() - interval '2 days' from og where n <= 4 returning id),
        s as (insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at) select ${GYM}, id, 1, now() - interval '3 hours' from a)
        insert into public.form_answer_revisions (workspace_id, assignment_id, revision, answer_values) select ${GYM}, id, 1, '{"bodyWeight":68}' from a`;
      await tx`insert into app_private.staff_inbox_notices (workspace_id, recipient_user_id, notice_kind, source_key, source_revision, source_stage)
        select ${GYM}, ${OWNER}, 'food_replacement_open', gen_random_uuid(), 'source', 'source' from generate_series(1, 3)`;
      await tx`insert into public.workspaces (id, name, slug, created_by) values (${FAR_GYM}, 'Far Studio', 'owner-gym-far', ${PLATFORM_OWNER})`;
      await tx`with p as (insert into public.packages (code, created_by, workspace_id, market, type)
            values ('fixture-far-gym', ${PLATFORM_OWNER}, ${FAR_GYM}, 'Egypt', 'Year-round') returning id),
          o as (insert into public.package_offers (workspace_id, package_id, duration_days, duration_months, available, tier_rank)
            select ${FAR_GYM}, p.id, 30, 1, true, 1 from p returning id),
          v as (insert into public.package_versions (workspace_id, offer_id, version, name_ar, name_en, price_minor, currency, commission_rate_bp,
              duration_days, duration_months, published_by, market, type)
            select ${FAR_GYM}, o.id, 1, 'باقة', 'Far Package', 84000, 'EGP', 500, 30, 1, ${PLATFORM_OWNER}, 'Egypt', 'Year-round' from o returning id),
          a as (insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
            values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner-gym-far-client@example.test', '{}', '{}', now(), now()) returning id),
          l as (insert into public.registration_links (workspace_id, id, package_version_id, token_hash, created_by, created_at, expires_at, consumed_at, price_minor, currency, duration_days, duration_months, commission_rate_bp)
            select ${FAR_GYM}, gen_random_uuid(), v.id, encode(extensions.digest('owner-gym-far', 'sha256'), 'hex'), ${PLATFORM_OWNER}, now() - interval '1 hour', now() + interval '23 hours', now(), 84000, 'EGP', 30, 1, 500 from v returning id, package_version_id)
        insert into public.clients (workspace_id, auth_user_id, registration_link_id, package_version_id, email_normalized, phone_e164, name, approval_state, created_at, date_of_birth, username_normalized, client_code)
        select ${FAR_GYM}, a.id, l.id, l.package_version_id, 'owner-gym-far-client@example.test', '+201199999999', 'Far Client', 'pending-approval', now(), '1994-05-06', 'ownergymfar', 'FARCLNT2' from a, l`;
      await tx`insert into app_private.client_avatars (workspace_id, client_id, preset) select workspace_id, id, app_private.any_client_avatar() from public.clients where workspace_id = ${FAR_GYM}`;
      /* The sign-in names of these accounts are claimed as for everybody: by the trigger, awake again. */
      await tx`set local session_replication_role = origin`;
      await tx`update auth.users set email = email where email like 'owner-gym-%@example.test'`;
    });
  } finally {
    await db.end();
  }
}
