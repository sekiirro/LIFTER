import { existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { installClientMilestonesMigration } from './client-milestones-fixture';
import { functions as approvalFunctions } from './registration-approval-fixture';
import {
  registrationFixture,
  issue,
  checked,
} from './registration-links-fixture';

const db = sql();
beforeAll(async () => installClientMilestonesMigration(db));
const signupPrivate = [
  'signup_constant_time_equal',
  'signup_attestation_matches',
  'signup_attestation_timing',
  'signup_attempt_purge_proof',
  'purge_client_signup_attempts',
  'purge_retention_for_platform_owner',
  'purge_retention_candidates',
  'purge_retention_candidates_pre_028_notices',
  'purge_retention_candidates_pre_p7_dispute_hold',
  'purge_retention_apply',
  'purge_retention_apply_non_audit',
  'purge_retention_pseudonymize_audit',
  'retention_purge_audit_context_allows',
  'retention_purge_context_allows',
  'purge_schedule_activate',
  'purge_schedule_deactivate',
  'signup_auth_schema_compatible',
  'signup_bcrypt_cost',
  'signup_reserved_usernames',
  'signup_password_acceptable',
  'signup_link_key_matches',
  'signup_identity_normalization',
  'signup_auth_identity_column',
  'signup_password_policy',
  'signup_field_contract',
  'signup_reserved_usernames',
  'signup_consumption_policy',
  'client_signup_limits',
  'signup_completion_policy',
  'signup_retention_policy',
  'signup_authenticated_visitor_policy',
  'signup_identifier_scope_policy',
  'client_signup_audit_contract',
  'signup_lock_identity_keys',
  'signup_guard_claim_write',
  'sync_account_identifier_claims',
  'guard_account_identity_kind',
  'guard_client_signup_insert',
  'check_client_signup_integrity',
  'guard_client_signup_operation',
  'signup_ticket_redemption_proof',
  'signup_guard_ticket_update',
  'redeem_signup_admission_ticket',
  'signup_guard_attempt_delete',
];
// Forms Studio (20270304001000, 20270304002000): reached only through its public functions and the daily job.
const formsStudioPrivate = [
  'checkin_followup_state',
  'deliver_form_once',
  'form_draft_removable',
  'form_policy_on_ends_pause',
  'form_send_on',
  'form_studio_clients',
  // 20270319001000: one switch for automatic sending.
  'forms_sending_activate',
  'forms_sending_deactivate',
  'forms_sending_status',
  'guard_checkin_confirmation',
  'keep_weekly_checkin_history',
  'move_form_sending',
  'stamp_form_draft_edit',
];
// The Platform Owner's money pages. They read for the public functions that have asked who it is.
const poFinancePrivate = [
  // The credit of an upgrade after a refund, and a smaller package agreed for the next renewal.
  'close_subscription_downgrade',
  'guard_subscription_downgrade',
  'subscription_downgrade_now',
  'subscription_last_version',
  // A smaller package inside a paid term (20270328010400).
  'guard_package_change',
  'renewed_term_money',
  'smaller_facts',
  'smaller_packages_due',
  'smaller_quote',
  'smaller_sources',
  'subscription_current_version',
  'subscription_upgrade_credit',
  'guard_refund_reason',
  'guard_upgrade_rate',
  'p7_close_due_months',
  'p7_close_month',
  'p7_salaries_due',
  'p7_salary_stage',
  'po_money_lines',
  'po_money_names',
  'po_plan_steps',
  'po_rate_may_be_typed',
  'po_refund_state',
  'po_step_key',
  'seed_upgrade_rate',
];
// A gym owner's Money and Payments (20270330002000, 20270330002100). money_lines and upgrade_options are read by both owners.
const ownerMoneyPrivate = [
  'money_lines',
  'money_open',
  'upgrade_options',
  'wo_money_allowed',
  'wo_money_needle',
  'wo_money_open_rows',
  'wo_money_open_shown',
  'wo_money_rows',
  'wo_money_upgrade_terms',
  'wo_pack_label',
];
// The Platform Owner's Packages page.
const poPackagesPrivate = [
  'po_package_people',
  'po_package_same',
  'po_package_terms_ok',
  'po_packages_wall',
];
// Sending nutrition and workout templates to other workspaces.
const poSharingPrivate = [
  'nutrition_template_places',
  'workout_template_left_out',
  'workout_template_places',
  'workout_template_to_share',
  'workout_template_trouble',
  'workout_title_may_travel',
  'workspace_people_words',
];
// The Platform Owner's Clients pages.
const poClientsPrivate = [
  'client_entitlements',
  'client_list_facts',
  'client_list_place',
  'owns_client_list',
  'client_terms',
  'client_weeks',
  // Registration links for the owner of a gym (20270330015000).
  'opens_registration_links',
  'keeps_link_messages',
  'registration_link_makers',
  // One client file for both owners (20270330011000).
  'client_file_core',
  'client_readings',
  'client_readings_start',
  'client_term_facts',
  'client_terms_from',
  'client_weeks_for',
  'po_client_list',
  'po_client_question',
  'po_client_question_problem',
  'subscription_family',
];
// The Platform Owner's Workspaces page.
const poWorkspacesPrivate = [
  'finish_owner_on_join',
  'fold_name',
  'free_address',
  'po_finish_owner',
  'po_hold_people',
  'po_is_already',
  'po_put_features',
  'po_put_limits',
  'po_put_look',
  // One published look per workspace: one writer, a version for every part, a draft for every person.
  'look_branding_parts',
  'look_branding_published',
  'look_versions',
  'look_lock',
  'look_write',
  'look_read',
  'look_change',
  'look_by',
  'look_own_parts',
  'po_put_owner',
  'po_put_packages',
  'po_put_rate',
  'po_spread_rate',
  'po_stop',
  'po_workspace_facts',
  'po_workspace_list',
  'po_workspace_mark',
  'po_workspace_parts',
  'po_workspace_row',
  'po_workspace_stamps',
  'staff_invitation',
  'workspace_rate',
];
// Spec 023 private helpers.
const f23Private = [
  'f23_adherence_question_valid',
  'f23_adherence_value',
  'f23_cairo_date_start',
  'f23_checkin_deadline_notices_run',
  'f23_checkin_definition_valid',
  'f23_checkin_due_index',
  'f23_client_checkin_anchor',
  'f23_client_frozen_on',
  'f23_capture_checkin_adherence',
  'f23_client_progress_visible',
  'f23_extract_checkin_measurements',
  'f23_measurement_question',
  'f23_measurement_value_fits',
  'f23_store_checkin_adherence',
  'f23_subscription_expiry_notices_scan',
  'f23_subscription_expiry_notices_process_one',
  'f23_subscription_expiry_notices_drain',
  'f23_subscription_expiry_notices_drain_proc',
  'f23_subscription_expiry_notices_run',
  'f23_subscription_expiry_schedule_drain',
  'wo_priorities_feed',
  'wo_priorities_person',
  'wo_priorities_rows',
  'wo_priorities_work',
  'wo_priorities_unsent',
  'f23_subscription_expiry_cairo_hour_due',
  'f23_subscription_expiry_schedule_run',
  'f23_subscription_expiry_schedule_activate',
  'f23_subscription_expiry_schedule_deactivate',
  'f23_unit_text',
  'f23_checkin_reminders_run',
  'f23_guard_staff_notice',
  'f23_notify_food_request_change',
  'f23_weekly_checkin_run',
  'f23_weekly_checkin_schedule_activate',
  'f23_weekly_checkin_schedule_deactivate',
  'f23_weekly_checkin_tick', // 20270319001000
  'f23_write_measurement_correction',
  'f23_derived_uuid_v4',
  'f23_food_request_audit',
  'f23_guard_food_replacement_request',
  'f23_is_own_client',
  'f23_nutrition_item_path',
  'f23_reconcile_food_requests',
  // T02-F: changing the main food for a client's request.
  'f23_guard_main_change',
  'f23_main_change_audit',
  'f23_main_change_met',
  'f23_skip_replaced_choice',
];
// Spec 024 private helpers (all revoked from every API role).
const f24Private = [
  'f24_active_days',
  'f24_cairo_today',
  'f24_client_eligible',
  'f24_client_rankable',
  'f24_current_view',
  'f24_eligibility_facts',
  'f24_first_five',
  'f24_guard_current',
  'f24_guard_entry',
  'f24_guard_publication',
  'f24_initial_subscription',
  'f24_public_entries',
  'f24_publication_entries',
  'f24_username_issue',
  'f24_visible_username',
];
// Spec 027 (P7) monthly-quality private helpers.
const p7QualityPrivate = [
  'guard_p7_quality_revisions_immutable',
  'p7_require_quality_actor',
  'p7_require_quality_trainer',
  'enqueue_monthly_reminder',
  'p7_monthly_reminders_run',
  'p7_monthly_reminder_schedule_activate',
  'p7_monthly_reminder_schedule_deactivate',
];
// Spec 024 immutability/swap guards run with the caller's rights.
const f24Invoker = [
  'f24_guard_current',
  'f24_guard_entry',
  'f24_guard_publication',
];
const p7Private = [
  'p7_backfill_sales_productivity_units',
  'p7_earn_sales_productivity_unit',
  'p7_earn_f19_activation',
  'p7_lock_period',
  'p7_month_for_trigger',
  'p7_reject_mutation',
  'p7_reject_refund_review_truncate',
  'p7_route_closed_period',
  'p7_retention_has_open_dispute',
  'guard_workforce_checkin_dispute_history',
  'guard_workforce_checkin_dispute_truncate',
];
// T033 private strike helpers have a dedicated catalog list.
const p7StrikePrivate = [
  'record_due_workforce_strikes',
  'guard_workforce_strike_immutable',
  'reject_workforce_strike_truncate',
];
const p7PlanDelayPrivate = [
  'guard_workforce_plan_delay_immutable',
  'record_due_workforce_strikes',
];
// Plan books: what a configuration may say, and who may reach an uploaded design.
const planBooksInvoker = [
  'book_artwork_files',
  'book_artwork_object',
  'book_artwork_pages_valid',
  'default_document_config',
  'document_config_artworks_ready',
  'is_valid_document_slot_v2',
];
/** Asked by storage policies, for whoever is asking. */
const planBooksPolicies = [
  'book_artwork_object_expected',
  'book_artwork_object_visible',
  'book_logo_read_allowed',
];
const planBooksPrivate = [
  ...planBooksInvoker,
  ...planBooksPolicies,
  'book_artwork_published',
];
// The food library and the one rule for who may read a food.
const foodLibraryPrivate = [
  'food_library_admit',
  'food_library_entry',
  'food_library_may_see',
  'food_weighing_of',
];
const privateAuthenticated = [
  'f15_alert_trainer_assignment_visible',
  'purge_retention_for_platform_owner',
  'retention_purge_audit_context_allows',
  'po_theme_asset_storage_read_allowed',
  'workspace_feature_enabled',
  // Asked by the food policies, so whoever reads foods has to be able to run it.
  'foods_open_to_me',
];
const poPrivate = [
  'po_tour_is_live',
  'po_tour_json',
  'workspace_feature_allows_capability',
  'enforce_workspace_seat_limit',
  'guard_staff_role_capacity',
  'guard_workspace_feature_write',
  'po_client_seat_count',
  'po_guard_plan_feature_write',
  'po_guard_checkin_feature_write',
  'po_reject_suspended_workspace_write',
  'po_skip_suspended_workspace_notice',
  'po_login_asset_proxy_read_allowed',
  'po_priority_source',
  'po_fx_waiting_lines',
  'po_open_installments',
  'workspace_full_kinds',
  'workspace_full_seats',
  'record_workspace_full',
  'track_workspace_full',
  'settle_workspace_full',
  'check_workspace_full',
  'po_submission_revision_identifier',
  'po_theme_preset_valid',
];
// Spec 022 private helpers.
const f22Private = [
  'client_has_access',
  'f22_delivered_revisions',
  'f22_enqueue_client_notice',
  'f22_freeze_until',
  'f22_guard_client_notice',
  'f22_portal_client',
  'f22_refund_scope',
  'f22_resolve_stale_expiry_notices',
  'f22_subscription_core',
  'f22_subscription_summary',
  'f22_supersede_after_f13_change',
];
const registrationPrivate = [
  'registration_link_is_valid',
  'registration_link_limits',
  'guard_registration_link_insert',
  'guard_registration_link_update',
  'guard_registration_link_promotion_period',
  'guard_registration_installment_insert',
  'validate_registration_link_schedule',
  'check_registration_link_schedule',
  'f13_audit_freeze',
  'f13_audit_renewal',
  'f13_audit_renewal_date_revision',
  'f13_audit_refund_ledger',
  'f13_audit_subscription_upgrade',
  'f13_audit_manual_date',
  'f13_audit_productivity_point',
  'f13_check_freeze',
  'f13_check_refund_ledger',
  'f13_freeze_contribution',
  'f13_freeze_event_guard',
  'f13_freeze_guard',
  'f13_reflow_unstarted_renewal',
  'f13_guard_terminal_payment',
  'f13_guard_subscription_upgrade',
  'f13_validate_freeze',
  'f13_validate_renewal',
  // T041 adds a (uuid,uuid,uuid) overload; pg_proc carries both rows.
  'f13_validate_renewal',
  'f13_validate_refund_ledger',
  'f15_alert_occurrence_authorize_insert',
  'f15_alert_recipient_authorized',
  'f15_alert_schedule_audit',
  'write_f15_in_app_alert',
  'f15_alert_inbox_after_occurrence',
  'f15_telegram_membership_revoke',
  'consume_f15_telegram_link_token',
  'consume_f15_telegram_start',
];
const brandingPrivate = [
  'branding_actor_id',
  'branding_asset_attach',
  'branding_asset_detach',
  'branding_credential_event_immutable',
  'branding_credential_register',
  'branding_credential_set_enabled',
  'branding_credential_allowed',
  'branding_current_read',
  'branding_draft_read',
  'branding_draft_asset_read_allowed',
  'branding_draft_save',
  'branding_gc_claim',
  'branding_gc_finalize',
  'branding_gc_lock_object',
  'branding_part_from',
  'branding_draft_mine',
  'branding_touch',
  'branding_draft_open',
  'look_keep',
  'look_picture_read_allowed',
  'branding_render_handles_cleanup',
  'branding_asset_context',
  'branding_staging_upload_allowed',
  'branding_storage_read_allowed',
  'branding_upload_begin',
  'branding_upload_terminalize',
  'branding_validation_prepare',
  'branding_validation_complete',
  'branding_validator_upload_binding_matches',
  'branding_validator_upload_binding_matches_gc',
  'branding_validator_upload_binding_matches_gc_serialized',
];
const brandingFunctionOwners: Record<string, string> = {
  branding_validator_upload_binding_matches: 'branding_upload_check_definer',
  // S65-R42: terminalize deletes the staged storage row, which no role policy
  // grants, so postgres owns it; authorization mirrors the upload RPCs.
  branding_upload_terminalize: 'postgres',
  // Asks about the person and the published parts, like the other look functions.
  look_picture_read_allowed: 'postgres',
};
const assignmentPrivate = [
  // TP-PO-1 (TP-BG-07) notice helpers: trigger-only, no API role executes them.
  'tp_deadline_notices_run',
  'tp_enqueue_trainer_notice',
  'tp_notify_checkin_submitted',
  'tp_notify_client_assigned',
  'allocate_client_code',
  'assign_client_code',
  'registration_search_text',
  'current_assigned_trainer',
  'enqueue_client_trainer_distribution_job',
  'end_assignments_on_membership_revocation',
  'end_assignments_on_trainer_role_change',
  'end_client_trainer_assignments',
  'format_client_code',
  'guard_client_code_immutable',
  'guard_client_trainer_assignment',
  'guard_client_trainer_assignment_truncate',
  'normalize_client_code',
  'write_client_trainer_distribution',
];
const deletionPrivate = [
  'deletion_actor_is_denied',
  'deletion_begin_step_c',
  'deletion_claim_release_proof',
  'deletion_execute_step_b',
  'deletion_execute_step_d',
  'deletion_financial_confirmation_valid',
  'deletion_guard_intent_update',
  'deletion_guard_membership_insert',
  'deletion_mark_banned',
  'deletion_transition_proof',
];
afterAll(async () => {
  await db.end();
});

// Releases: one rule for who gets an update and its pictures, and how one is written.
/** 20270330020000: the drawings of clients, and what waits with a gym's coaches. Nobody runs them directly. */
const ownerCoachesPrivate = [
  'any_client_avatar',
  'choose_client_avatar',
  'client_avatar_choices',
  'client_avatar_defaults',
  'drop_client_avatar',
  'give_client_avatar',
  // 20270330030000: the rows of the staff's check-in read.
  'staff_checkins',
  // 20270330033000: the coach's Check-ins page and My work.
  'coach_checkins',
  'is_coach_of',
  'wo_team_allowed',
  'wo_team_waits',
];
/** 20270331010100-011100 and 021000: what the coach's reads are made of. Nobody runs them directly. */
const coachReadsPrivate = [
  'coach_authors',
  'coach_band',
  'coach_by_client',
  'coach_checkin_gym',
  'coach_checkin_items',
  'coach_client_match',
  'coach_day',
  'coach_done_items',
  'coach_done_json',
  'coach_food_items',
  'coach_food_day',
  'coach_food_draft',
  'coach_food_item_map',
  'coach_food_json',
  'coach_food_latest',
  'coach_food_published',
  'coach_food_search',
  'coach_item_json',
  'coach_keys',
  'coach_list_place',
  'coach_names',
  'coach_own_clients',
  'coach_people_json',
  'coach_plan_items',
  'coach_point_facts',
  'coach_reads_clients',
  'coach_search_entries',
  'coach_summary_gym',
  'coach_term',
  'coach_weeks',
  'coach_work_items',
  'leaderboard_month',
  'only_keys',
  'reading_authors',
];
const releasesPrivate = [
  'can_read_release_media',
  'my_release_places',
  'my_releases',
  'release_content',
  'release_note_change',
  'release_put_targets',
  'release_reach',
  'release_screens',
  'release_write_ok',
];
// Asked by the storage policy, so the person who asks for a picture has to be able to run it.
const releasesPolicies = ['can_read_release_media'];

describe('recovery security catalog', () => {
  it('forces RLS with no policies and no API privileges', async () => {
    const [table] =
      await db`select relrowsecurity, relforcerowsecurity from pg_catalog.pg_class where oid = 'public.recovery_link_issuances'::regclass`;
    expect(table).toMatchObject({
      relrowsecurity: true,
      relforcerowsecurity: true,
    });
    const policies =
      await db`select * from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'recovery_link_issuances'`;
    expect(policies).toHaveLength(0);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const privilege of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
        'REFERENCES',
        'TRIGGER',
        'MAINTAIN',
      ]) {
        const [row] =
          await db`select has_table_privilege(${role}, 'public.recovery_link_issuances', ${privilege}) as allowed`;
        expect(row?.allowed).toBe(false);
      }
    }
  });
  it('attaches insert audit and update/delete/truncate guards', async () => {
    const triggers =
      await db`select tgname, tgtype::int as type from pg_catalog.pg_trigger where tgrelid = 'public.recovery_link_issuances'::regclass and not tgisinternal order by tgname`;
    expect(triggers).toEqual([
      { tgname: 'audit_recovery_link_issuances', type: 5 },
      { tgname: 'recovery_link_issuances_no_delete', type: 11 },
      { tgname: 'recovery_link_issuances_no_truncate', type: 34 },
      { tgname: 'recovery_link_issuances_no_update', type: 19 },
    ]);
  });
  it('hardens all five recovery functions and grants only the public RPCs to authenticated', async () => {
    for (const name of [
      'app_private.recovery_target_workspace(uuid)',
      'app_private.recovery_link_limits()',
      'app_private.recovery_link_guard(uuid)',
      'public.recovery_link_authorize(uuid)',
      'public.recovery_link_record(uuid)',
    ]) {
      const [fn] =
        await db`select prosecdef, proconfig, pg_catalog.pg_get_userbyid(proowner) as owner from pg_catalog.pg_proc where oid = ${name}::regprocedure`;
      expect(fn?.prosecdef).toBe(!name.includes('recovery_link_limits'));
      expect(fn?.owner).toBe('postgres');
      expect(fn?.proconfig).toContain('search_path=""');
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [grant] =
          await db`select has_function_privilege(${role}, ${name}, 'EXECUTE') as allowed`;
        expect(grant?.allowed).toBe(
          role === 'authenticated' && name.startsWith('public.'),
        );
      }
    }
  });
});

// 20270306*: points history, overdue check-ins, points and pay, the Team page. All private: no role but postgres may run them.
const p7PointsDefiner = [
  'p7_close_trainer_month',
  'p7_evaluate_checkins',
  'p7_guard_paid_quality_month',
  'p7_guard_point_moved_once',
  'p7_may_charge_checkin',
  'staff_is_leaving',
];
const p7PointsInvoker = [
  'p7_approval_source_month',
  'p7_checkin_answered_in_time',
  // A procedure that commits after each workspace, so PostgreSQL allows it neither SECURITY DEFINER nor SET.
  'p7_checkin_delay_run',
  'p7_close_trainer_due_months_run',
  'p7_pay_month_preflight_rows',
  'p7_payable_total',
  'p7_payroll_rows',
  'p7_points_are_paid',
  'p7_points_month_of',
  'p7_points_pay',
  'p7_points_pay_for_salary',
  'p7_points_pay_json',
  'p7_points_pay_lock',
  'p7_salary_blocked',
  'p7_salary_currency',
  'p7_salary_month_of',
  'p7_salary_sum',
  'p7_trainer_same_month_start',
];

// 20270320*: what a workout plan may carry to another client, and what may be published.
const workoutBoundaryPrivate = [
  'workout_for_other_client',
  'workout_names_of',
  'workout_person',
  'workout_publish_stop',
  'workout_shape',
  'workout_spoken_lines',
  'workout_title_is_training',
  'workout_words_of_library',
];
const workoutBoundaryInvoker = [
  'workout_publish_stop',
  'workout_shape',
  'workout_spoken_lines',
  'workout_title_is_training',
];

const exerciseLibraryPrivate = [
  'exercise_library_beside',
  'exercise_library_blank_ok',
  'exercise_library_carry',
  'exercise_library_differs',
  'exercise_library_draft',
  'exercise_library_draft_ok',
  'exercise_library_effective',
  'exercise_library_fields_ok',
  'exercise_library_hash',
  'exercise_library_may',
  'exercise_library_movement_ok',
  'exercise_library_override',
  'exercise_library_own',
  'exercise_library_part',
  'exercise_library_private',
  'exercise_library_publish',
  'exercise_library_read',
  'exercise_library_set',
  'exercise_library_shared',
  'exercise_library_taken',
  'exercise_library_video_counts',
  'exercise_library_whole',
] as const;
// They only work with what they are handed.
const exerciseLibraryInvoker: readonly string[] = [
  'exercise_library_blank_ok',
  'exercise_library_differs',
  'exercise_library_draft_ok',
  'exercise_library_effective',
  'exercise_library_fields_ok',
  'exercise_library_hash',
  'exercise_library_override',
  'exercise_library_read',
  'exercise_library_whole',
];

describe('tenancy security catalog (T007)', () => {
  it.each(['staff_profiles', 'workspaces', 'workspace_memberships'])(
    '%s forces RLS and has least-privilege grants',
    async (table) => {
      const rows =
        await db`select relrowsecurity, relforcerowsecurity from pg_catalog.pg_class where oid = ${`public.${table}`}::regclass`;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      for (const privilege of ['SELECT', 'INSERT', 'UPDATE']) {
        const [row] =
          await db`select has_table_privilege('anon', ${`public.${table}`}, ${privilege}) as allowed`;
        expect(row?.allowed).toBe(false);
        const [authenticated] =
          await db`select has_table_privilege('authenticated', ${`public.${table}`}, ${privilege}) as allowed`;
        expect(authenticated?.allowed).toBe(
          (table !== 'staff_profiles' ||
            (privilege !== 'SELECT' && privilege !== 'UPDATE')) &&
            (table !== 'workspaces' || privilege !== 'UPDATE'),
        );
      }
      const [row] =
        await db`select has_table_privilege('authenticated', ${`public.${table}`}, 'DELETE') as allowed`;
      expect(row?.allowed).toBe(false);
    },
  );

  it('staff profile identity columns remain readable while names use the scoped RPC', async () => {
    const [displayNameColumn] = await db`
      select attnotnull from pg_catalog.pg_attribute
      where attrelid = 'public.staff_profiles'::regclass
        and attname = 'display_name' and not attisdropped`;
    expect(displayNameColumn?.attnotnull).toBe(true);
    const [nameValidityConstraint] = await db`
      select exists (
        select 1 from pg_catalog.pg_constraint
        where conrelid = 'public.staff_profiles'::regclass
          and conname = 'staff_profiles_display_name_valid'
          and convalidated
      ) as present`;
    expect(nameValidityConstraint?.present).toBe(true);
    for (const column of ['user_id', 'role', 'created_at']) {
      const [row] = await db`
        select has_column_privilege('authenticated', 'public.staff_profiles', ${column}, 'SELECT') as allowed`;
      expect(row?.allowed).toBe(true);
    }
    for (const column of ['display_name', 'display_name_version']) {
      const [row] = await db`
        select has_column_privilege('authenticated', 'public.staff_profiles', ${column}, 'SELECT') as allowed`;
      expect(row?.allowed).toBe(false);
    }
    const [roleUpdate] = await db`
      select has_column_privilege('authenticated', 'public.staff_profiles', 'role', 'UPDATE') as allowed`;
    expect(roleUpdate?.allowed).toBe(true);
    const [nameUpdate] = await db`
      select has_column_privilege('authenticated', 'public.staff_profiles', 'display_name', 'UPDATE') as allowed`;
    expect(nameUpdate?.allowed).toBe(false);
  });

  it.each(['id', 'created_by', 'created_at'])(
    'authenticated cannot update workspaces.%s',
    async (column) => {
      const [row] =
        await db`select has_column_privilege('authenticated', 'public.workspaces', ${column}, 'UPDATE') as allowed`;
      expect(row?.allowed).toBe(false);
    },
  );

  it.each(['name', 'slug'])(
    'authenticated can update workspaces.%s subject to RLS',
    async (column) => {
      const [row] =
        await db`select has_column_privilege('authenticated', 'public.workspaces', ${column}, 'UPDATE') as allowed`;
      expect(row?.allowed).toBe(true);
    },
  );

  it('all private functions have hardened ownership, search path and execute grants', async () => {
    const rows = await db`
      select p.proname, p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app_private'`;
    expect([...new Set(rows.map((row) => row.proname))].sort()).toEqual(
      [
        ...new Set([
          ...registrationPrivate,
          ...assignmentPrivate,
          ...deletionPrivate,
          ...approvalFunctions.map((signature) => signature.split('(')[0]!),
          'client_has_access',
          // One person's story for the Registration approvals page.
          'registration_approval_story',
          // Spellings of one name, for the Registration review page.
          'registration_name_key',
          'registration_review_facts', // 20270330003000
          // Seats are taken when a subscription starts.
          'workspace_client_room',
          'guard_subscription_start_seat',
          'guard_registration_link_room',
          'workspace_seat_states',
          'workspace_look_visible',
          // 20270331000100..000300: responsibility windows, half-point plans, coverage & readers.
          'uuid_from_md5',
          'f15_cairo_plan_deadline',
          'is_active_coach_in',
          'read_form_answer_internal',
          'rw_record_checkin_window_deduction',
          'rw_book_checkin_window_penalty',
          'rw_book_plan_window_breach',
          'rw_open_initial_plan_window_trg',
          'rw_close_checkin_on_followed_up_trg',
          'rw_handle_client_assigned',
          'rw_handle_trainer_unavailable',
          'confirm_trainer_checkin_followup_locked',
          'wo_priorities_work_core',
          // 20270331022050: candidate-scoped client list helpers for coach_client_place.
          'client_entitlements_for_clients',
          'po_client_list_for_ids',
          // Team, Performance: every answered check-in of a month, for the platform owner's reading.
          'po_checkin_marks',
          // The Platform Owner's Registration links page.
          'po_registration_link_rows',
          'po_registration_link_items',
          'registration_link_message_ok',
          // Nutrition templates: facts of every saved plan version, for searching.
          'nutrition_document_facts',
          'nutrition_plan_facts_write',
          'nutrition_plan_facts_on_save',
          'nutrition_for_other_client',
          'nutrition_named_after_template',
          // Nutrition Lab: the food import, its search text, and plans that leave a template without its targets.
          'nutrition_lab_import_food',
          'normalize_search_text_v2',
          'nutrition_without_targets',
          ...releasesPrivate,
          ...ownerCoachesPrivate,
          // Exercise Library: optional fields, the private queue and taking a step back.
          ...exerciseLibraryPrivate,
          ...workoutBoundaryPrivate,
          // Exercise Lab: a published plan keeps the name it had.
          'name_workout_revision',
          'client_note_trim_whitespace',
          'can_read_staff_display_name',
          'can_write_staff_display_name',
          'capture_workforce_checkin_pending',
          'guard_client_note_update',
          'guard_staff_display_name',
          'guard_workforce_checkin_transition',
          'guard_workforce_checkin_transition_truncate',
          'normalize_staff_display_name',
          'require_client_note_create_key',
          'staff_display_name_is_valid',
          'staff_display_name_is_white_space',
          ...signupPrivate,
          ...brandingPrivate,
          ...f23Private,
          ...f24Private,
          ...p7Private,
          'p7_backfill_sales_productivity_units',
          'p7_earn_sales_productivity_unit',
          ...p7QualityPrivate,
          ...f22Private,
          ...poPrivate,
          'po_theme_asset_storage_read_allowed',
          ...p7Private,
          'p7_checkin_late_penalty_after_insert',
          'p7_record_checkin_delay_penalty',
          ...p7PointsDefiner,
          ...p7PointsInvoker,
          'staff_look_is_valid',
          ...p7StrikePrivate,
          ...p7PlanDelayPrivate,
          ...privateAuthenticated,
          'p7_payroll_lineage',
          'p7_payroll_lock',
          'p7_recheck_f19_earned_actor',
          'p7_reject_immutable_write',
          'p7_require_payroll_employee',
          'p7_require_platform_owner',
          'po_export_audit',
          // S97 F15 migration helpers: all are private, postgres-owned or invoker-only as catalog checked below.
          'assert_platform_owner_doc',
          'f15_approval_auto_delivery_trigger',
          'f15_builder_dependencies_valid',
          'f15_deliver_single_policy',
          'f15_guard_default_onboarding_no_weekly_checkin',
          'f15_guard_weekly_checkin_not_default',
          'f15_intake_delivery_run',
          'f15_intake_delivery_schedule_activate',
          'f15_intake_delivery_schedule_deactivate',
          'f15_latest_published_terms_version',
          'f15_renewal_auto_delivery_trigger',
          'f15_valid_presentation',
          ...formsStudioPrivate,
          ...poWorkspacesPrivate,
          ...poPackagesPrivate,
          ...poClientsPrivate,
          ...poSharingPrivate,
          ...poFinancePrivate,
          ...ownerMoneyPrivate,
          ...coachReadsPrivate,
          ...planBooksPrivate,
          ...foodLibraryPrivate,
          'f17_has_authoritative_submitted_intake',
          'guard_active_assignment_policy_occurrence',
          'guard_platform_master_intake_template',
          'is_valid_document_config',
          'is_valid_document_slot',
          'provision_workspace_master_intake',
          'workspaces_provision_master_intake_trigger',
          'apply_food_default_alternatives',
          'archive_f15_selection_update',
          'audit_package_created',
          'audit_package_promotion_period',
          'audit_events_immutable',
          'audit_row_change',
          'cancel_f15_client_alerts',
          'catalog_assert_exercise_text_limits',
          'catalog_can_read_global',
          'catalog_create_food_legacy',
          'catalog_effective_exercise_fields',
          'catalog_effective_workspace_exercise_fields',
          'catalog_food_duplicate_exists',
          'catalog_food_writer_authorized',
          'catalog_resolve_exercise_video',
          'catalog_resolve_workspace_exercise_video',
          'catalog_search_pre_cutover',
          'catalog_search_variation',
          'catalog_version_food_legacy',
          'catalog_video_url_allowed',
          'catalog_write_audit',
          'claim_catalog_operation',
          'client_has_access',
          'copy_workspace_form',
          'current_staff_role',
          'cutover_identity_guard',
          'end_assignments_on_membership_revocation',
          'end_assignments_on_trainer_role_change',
          'end_client_trainer_assignments',
          'enforce_form_revision_snapshot_keys',
          'enforce_n08_budget_answer_consistency',
          'enqueue_job',
          'ensure_default_onboarding_form',
          'evaluate_forms_alerts_core',
          'f13_actor_preflight',
          'f13_audit_client_deactivation',
          'f13_create_refund_lockout_alert',
          'f13_materialize_entitlement',
          'f13_project_entitlement',
          'f13_project_overdue',
          'f13_client_overdue_state',
          'f13_award_sales_productivity_unit',
          // Created by 20261112175511_f13_review_integrity_corrections.sql.
          'f13_validate_productivity_point',
          'f3_guard_platform_owner_profile_change',
          'f3_lock_platform_owner_state',
          // F17 workout content validation triggers (20261119040000).
          'f17_validate_workout_schema_version',
          'f17_validate_workout_document_size',
          'f17_guard_workout_references',
          'f17_guard_template_identity_update',
          'f17_reject_template_identity_delete',
          'f17_reject_template_version_mutation',
          'f17_workout_template_unresolved_refs',
          'f17_remap_workout_template_ids',
          'f19_audit_plan_change',
          'f19_audit_plan_revision',
          'f19_guard_delivery',
          'f19_guard_delivery_operation',
          'f19_guard_override_operation',
          'f19_guard_plan_draft',
          'f19_guard_plan_revision',
          'f19_guard_plan_root',
          'f19_immutable_plan_audit',
          'f19_immutable_reattachment',
          'f19_reattachment_candidates',
          'f19_resolve_subscription_id',
          'f19_sanitize_copied_content',
          'current_assigned_trainer',
          'f19_client_unit_eligible',
          'f19_guard_activation_source',
          'f19_guard_productivity_unit',
          'f18_guard_plan_version_content',
          'f18_guard_nutrition_document_ids',
          'f18_guard_nutrition_selection',
          'f18_invalid_uuid_alias',
          'f18_is_canonical_uuid_v4',
          'f18_selection_audit',
          'f18_is_self_approved_client',
          'f18_is_self_approved_plan_client',
          'nutrition_parse_exact_decimal',
          'nutrition_percent_encode_unit_key',
          'nutrition_snapshot_map_key',
          'nutrition_display_calories',
          'nutrition_display_macro_grams',
          'nutrition_compute_values',
          'nutrition_validate_document',
          'nutrition_build_snapshot_map',
          'ready_and_publish_plan_impl',
          'f15_alert_schedule_activate',
          'f15_alert_schedule_deactivate',
          'f15_alert_schedule_immutable',
          'f15_alert_schedule_run',
          ...p7StrikePrivate,
          'f15_answer_is_present',
          'f15_answer_values_valid',
          'f15_approval_reconcile_trigger',
          'f15_builder_cached_result',
          'f15_builder_has_missing_translations',
          'f15_builder_store_result',
          'f15_cancel_client_alerts_after_relationship_end',
          'f15_client_alert_lifecycle_active',
          'f15_client_alert_schedule_insert',
          'f15_current_terms_policy',
          'f15_forms_purge_run',
          'f15_forms_purge_run_batch',
          'f15_forms_purge_schedule_activate',
          'f15_forms_purge_schedule_deactivate',
          'f15_is_assigned_answer',
          'f15_is_assigned_client',
          'f15_nested_condition_tree_valid',
          'f15_onboarding_provisioning_marker_immutable',
          'f15_question_applies',
          'f15_selection_reconcile_trigger',
          'f15_submission_complete',
          'f15_valid_builder_definition',
          'f15_valid_builder_definition_flat',
          'f15_valid_slider_label',
          'forbid_delete',
          'f13_guard_sales_productivity_unit',
          'guard_client_trainer_assignment',
          'guard_client_trainer_assignment_truncate',
          'guard_exercise_version_retired_fields',
          'guard_f15_assignment_fact',
          'guard_f15_form_assignment',
          'guard_f15_form_version',
          'guard_form_answer_revision_immutable',
          'guard_form_correction_immutable',
          'guard_form_draft_after_submission',
          'guard_form_erasure_control',
          'guard_form_legal_hold',
          'guard_form_retention_window',
          'guard_membership_update',
          'guard_package_offer_update',
          'guard_package_offer_category',
          'guard_package_promotion_period',
          'guard_package_reporting_fx_snapshot',
          'guard_package_tier_name_override_update',
          'guard_package_tier_name_update',
          'guard_package_version_insert',
          'guard_package_version_market',
          'guard_registration_link_promotion_period',
          'has_workspace_access',
          'is_platform_owner',
          'jobs_updated_at',
          'lock_catalog_food_request',
          'materialize_intake_assignment_occurrence_core',
          'normalize_ar_en_v1',
          'normalize_catalog_food_identity_v1',
          'operation_key_fields_immutable',
          'operation_key_result',
          'operation_key_retention_days',
          'prevent_consent_receipt_mutation',
          'publish_workspace_form',
          'purge_ended_form_answers',
          'purge_ended_form_answers_at',
          'purge_f11_retained_data',
          'purge_retention_apply',
          'purge_retention_candidates',
          'retention_purge_context_allows',
          'purge_operation_keys',
          'reconcile_f15_form_assignment',
          'record_f15_retention_fact',
          'recovery_link_guard',
          'recovery_link_limits',
          'recovery_target_workspace',
          'register_f15_trainer_alert_schedule',
          'reject_catalog_provenance_change',
          'reject_catalog_version_mutation',
          'release_catalog_food_keys',
          'require_food_version_serving',
          'reserve_catalog_food_keys',
          'resolve_default_onboarding_configuration',
          'retire_workspace_form',
          'role_has_capability',
          'save_workspace_form_draft',
          'seed_package_reporting_fx_pending',
          'set_catalog_operation_result',
          'set_default_onboarding_form',
          'signup_auth_identity_column',
          'stamp_form_purge_deadline',
          'sync_catalog_addition_limits',
          'validate_exercise_override_alternative',
          'validate_exercise_payload',
          'validate_exercise_version_alternative',
          'validate_food_request',
          'validate_workspace_exercise_payload',
          'validate_workspace_exercise_version_alternative',
          'f17_workout_has_private_reference',
          'f17_workout_has_foreign_private_reference',
          'f17_workout_json_keys_allowed',
          'f17_workout_uuid_valid',
          'f17_workout_reference_valid',
          'f17_workout_document_valid',
          'f17_remap_workout_template_ids',
          'f17_workout_template_start_operation',
          'f17_workout_template_finish_operation',
          'f17_workout_template_write_audit',
          'f17_reject_assignment_ledger_mutation',
          'f17_audit_allowlist_guard',
          'f17_guard_distribution_state_update',
          'nutrition_template_guard_identity',
          'nutrition_template_version_immutable',
          'nutrition_template_start_operation',
          'nutrition_template_finish_operation',
          'nutrition_template_write_audit',
          'nutrition_template_collect_ids',
          'nutrition_template_remap_ids',
          'nutrition_template_assign_guard',
          'nutrition_template_private_fields',
          'f18_guard_nutrition_selection',
          'f18_audit_allowlist_guard',
          'package_c5_preflight',
          'package_promotion_period_active',
          'f19_guard_plan_revision_contributors',
          'f19_track_plan_draft_contributor',
          'f19_set_plan_revision_contributor_actions',
          'd1_erase_inapplicable_answers',
          'f15_d1_erasure_run',
          'f15_d1_erasure_run_batch',
          'f15_d1_erasure_schedule_activate',
          'f15_d1_erasure_schedule_deactivate',
          'guard_form_d1_erasure_control',
          'f17_client_resolve_global_exercise',
          'f17_client_safe_reference',
          'f17_client_safe_set',
          'f17_client_safe_item',
          'f17_client_safe_workout_document',
          'po_export_audit',
          'capture_workforce_checkin_pending',
          'guard_workforce_checkin_transition',
          'p7_guard_refund_review_mutation',
          'guard_workforce_checkin_transition_truncate',
        ]),
      ].sort(),
    );
    for (const row of rows) {
      const expectedDefiner = ![
        // Union of F15/F16 and client-notes intentionally invoker-mode functions.
        ...planBooksInvoker,
        // Words only, no data.
        'wo_money_needle',
        'wo_pack_label',
        'f23_checkin_reminders_run',
        'f23_weekly_checkin_run',
        'f23_weekly_checkin_schedule_activate',
        'f23_weekly_checkin_schedule_deactivate',
        'f23_weekly_checkin_tick',
        'forms_sending_activate',
        'forms_sending_deactivate',
        'forms_sending_status',
        'f23_subscription_expiry_cairo_hour_due',
        'f23_subscription_expiry_schedule_run',
        'f23_subscription_expiry_schedule_activate',
        'f23_subscription_expiry_schedule_deactivate',
        'audit_events_immutable',
        'retention_purge_audit_context_allows',
        'branding_actor_id',
        'catalog_assert_exercise_text_limits',
        'catalog_search_pre_cutover',
        'po_theme_preset_valid',
        'f15_alert_schedule_activate',
        'f15_alert_schedule_deactivate',
        'f15_alert_schedule_immutable',
        'f15_alert_schedule_run',
        // F15 delivery primitive mutates only the caller-locked policy transaction and is invoker-mode.
        'deliver_form_once',
        'form_send_on',
        'f15_deliver_single_policy',
        'f15_builder_dependencies_valid',
        'is_valid_document_config',
        'is_valid_document_slot',
        'f15_intake_delivery_schedule_activate',
        'f15_intake_delivery_schedule_deactivate',
        'f15_intake_delivery_run',
        'f15_valid_presentation',
        ...p7StrikePrivate,
        ...p7PlanDelayPrivate,
        'f15_answer_is_present',
        'f15_answer_values_valid',
        'f15_forms_purge_run',
        'f15_forms_purge_run_batch',
        'f15_forms_purge_schedule_activate',
        'f15_forms_purge_schedule_deactivate',
        'f15_onboarding_provisioning_marker_immutable',
        'f15_question_applies',
        'f15_submission_complete',
        'f15_valid_builder_definition',
        'f15_valid_slider_label',
        'forbid_delete',
        'guard_form_answer_revision_immutable',
        'guard_form_correction_immutable',
        'guard_client_note_update',
        'jobs_updated_at',
        'normalize_ar_en_v1',
        'normalize_catalog_food_identity_v1',
        'normalize_staff_display_name',
        'operation_key_fields_immutable',
        'purge_retention_candidates',
        'purge_retention_candidates_pre_028_notices',
        'purge_retention_candidates_pre_p7_dispute_hold',
        'purge_f11_retained_data',
        'purge_retention_apply',
        'purge_retention_apply_non_audit',
        'purge_schedule_activate',
        'purge_schedule_deactivate',
        'recovery_link_limits',
        'register_f15_trainer_alert_schedule',
        'registration_link_limits',
        'require_client_note_create_key',
        'client_note_trim_whitespace',
        'staff_display_name_is_valid',
        'staff_display_name_is_white_space',
        'coach_band',
        'coach_by_client',
        'coach_food_day',
        'coach_food_item_map',
        'coach_keys',
        'coach_names',
        'coach_term',
        'only_keys',
        'reading_authors',
        'reject_catalog_provenance_change',
        'reject_catalog_version_mutation',
        'validate_food_request',
        'f17_workout_has_private_reference',
        'f17_workout_has_foreign_private_reference',
        'f17_workout_json_keys_allowed',
        'f17_workout_uuid_valid',
        'f17_workout_reference_valid',
        'f17_workout_document_valid',
        'nutrition_template_version_immutable',
        'nutrition_template_collect_ids',
        'nutrition_template_remap_ids',
        'nutrition_template_assign_guard',
        'nutrition_template_private_fields',
        'f18_guard_nutrition_selection',
        'package_c5_preflight',
        'f18_is_canonical_uuid_v4',
        'f18_invalid_uuid_alias',
        'f19_set_plan_revision_contributor_actions',
        ...p7Private,
        ...p7StrikePrivate,
        // F15 T029: D1 erasure cron wrappers declare `security invoker` and enforce
        // the postgres-owner check in the body; only d1_erase_inapplicable_answers
        // is `security definer` (20261215030000_f15_d1_privacy_erasure.sql:188,499,569,577,598).
        'f15_d1_erasure_run',
        'f15_d1_erasure_run_batch',
        'f15_d1_erasure_schedule_activate',
        'f15_d1_erasure_schedule_deactivate',
        // F15 nested-rule validator delegates to the security-definer wrapper after projecting the rule tree.
        'f15_nested_condition_tree_valid',
        'f15_builder_has_missing_translations',
        'f15_valid_builder_definition_flat',
        // F23 US3: trigger guard and pure SQL/plpgsql helpers are invoker routines.
        'f23_derived_uuid_v4',
        'f23_checkin_deadline_notices_run',
        'f23_guard_food_replacement_request',
        'f23_nutrition_item_path',
        'f23_guard_main_change',
        'f23_main_change_met',
        'f23_skip_replaced_choice',
        ...f24Invoker,
        'f17_client_safe_reference',
        'f17_client_safe_set',
        'f17_client_safe_item',
        'f17_client_safe_workout_document',
        ...p7PointsInvoker,
        'staff_look_is_valid',
        // Workspaces: they only work with what they are handed.
        'fold_name',
        'po_is_already',
        'po_stop',
        'po_workspace_stamps',
        // Money pages: only makes one key out of another.
        'po_step_key',
        'p7_payroll_lineage',
        'p7_payroll_lock',
        'p7_reject_immutable_write',
        'p7_earn_sales_productivity_unit',
        'p7_backfill_sales_productivity_units',
        'p7_require_payroll_employee',
        // Releases: they only work with what they are handed, inside definer callers.
        'release_content',
        'release_screens',
        'release_write_ok',
        // Only turn one shape of a look into another.
        'look_branding_parts',
        'look_own_parts',
        'branding_part_from',
        // Only turns one word into another.
        'food_weighing_of',
        // The names of the ready-made drawings, and one of them by chance.
        'any_client_avatar',
        'client_avatar_choices',
        'client_avatar_defaults',
        // Run only inside their definer callers, which decide who is asking.
        'coach_point_facts',
        'po_registration_link_rows',
        'po_registration_link_items',
        'registration_link_message_ok',
        'nutrition_document_facts',
        'nutrition_for_other_client',
        'nutrition_named_after_template',
        'normalize_search_text_v2',
        'nutrition_without_targets',
        'p7_salary_stage',
        'f23_subscription_expiry_notices_drain_proc',
        'f23_subscription_expiry_schedule_drain',
        ...exerciseLibraryInvoker,
        ...workoutBoundaryInvoker,
      ].includes(row.proname);
      expect(row.prosecdef, row.proname).toBe(expectedDefiner);
      if (
        ![
          'p7_checkin_delay_run',
          'p7_close_trainer_due_months_run',
          'f23_subscription_expiry_notices_drain_proc',
          'f23_subscription_expiry_schedule_drain',
        ].includes(row.proname)
      )
        expect(row.proconfig).toContain('search_path=""');
      expect(row.owner).toBe(
        brandingFunctionOwners[row.proname] ??
          (brandingPrivate.includes(row.proname)
            ? 'branding_definer'
            : 'postgres'),
      );
      expect(row.anon_execute, row.proname).toBe(
        [
          'retention_purge_context_allows',
          'retention_purge_audit_context_allows',
        ].includes(row.proname),
      );
      if (
        [
          'signup_auth_identity_column',
          'catalog_assert_exercise_text_limits',
          'guard_exercise_version_retired_fields',
          'can_read_staff_display_name',
          'can_write_staff_display_name',
          'guard_staff_display_name',
          'normalize_staff_display_name',
          'staff_display_name_is_white_space',
          'f17_validate_workout_schema_version',
          'f17_validate_workout_document_size',
          'f17_guard_workout_references',
          'f19_audit_plan_change',
          'f19_audit_plan_revision',
          'f19_guard_delivery',
          'f19_guard_delivery_operation',
          'f19_guard_override_operation',
          'f19_guard_plan_draft',
          'f19_guard_plan_revision',
          'f19_guard_plan_root',
          'f19_immutable_plan_audit',
          'f19_immutable_reattachment',
          'f19_reattachment_candidates',
          'f19_resolve_subscription_id',
          'f19_sanitize_copied_content',
          'current_assigned_trainer',
          'f19_client_unit_eligible',
          'f19_guard_activation_source',
          'f19_guard_productivity_unit',
          ...p7Private,
          'p7_guard_refund_review_mutation',
          ...p7StrikePrivate,
          'f18_guard_plan_version_content',
          'f18_guard_nutrition_selection',
          'audit_package_promotion_period',
          'guard_package_promotion_period',
          'guard_package_reporting_fx_snapshot',
          'seed_package_reporting_fx_pending',
          'package_promotion_period_active',
          'package_c5_preflight',
          'f18_selection_audit',
          'f18_is_self_approved_client',
          'f18_is_self_approved_plan_client',
          'nutrition_parse_exact_decimal',
          'nutrition_percent_encode_unit_key',
          'nutrition_snapshot_map_key',
          'nutrition_display_calories',
          'nutrition_display_macro_grams',
          'nutrition_compute_values',
          'nutrition_validate_document',
          'nutrition_build_snapshot_map',
          'ready_and_publish_plan_impl',
          'f17_workout_has_private_reference',
          'f17_workout_has_foreign_private_reference',
          'f17_workout_json_keys_allowed',
          'f17_workout_uuid_valid',
          'f17_workout_reference_valid',
          'f17_workout_document_valid',
          'f17_remap_workout_template_ids',
          'f17_workout_template_start_operation',
          'f17_workout_template_finish_operation',
          'f17_workout_template_write_audit',
          'f17_reject_assignment_ledger_mutation',
          'f17_audit_allowlist_guard',
          'f17_guard_distribution_state_update',
          'f18_guard_nutrition_document_ids',
          'f18_is_canonical_uuid_v4',
          'f18_invalid_uuid_alias',
          'f3_guard_platform_owner_profile_change',
          'f3_lock_platform_owner_state',
          'purge_retention_apply_non_audit',
          'purge_retention_pseudonymize_audit',
          'f19_guard_plan_revision_contributors',
          'f19_track_plan_draft_contributor',
          'f19_set_plan_revision_contributor_actions',
          'd1_erase_inapplicable_answers',
          'f15_d1_erasure_run',
          'f15_d1_erasure_run_batch',
          'f15_d1_erasure_schedule_activate',
          'f15_d1_erasure_schedule_deactivate',
          'guard_form_d1_erasure_control',
          ...deletionPrivate,
          'f17_client_resolve_global_exercise',
          'f17_client_safe_reference',
          'f17_client_safe_set',
          'f17_client_safe_item',
          'f17_client_safe_workout_document',
        ].includes(row.proname)
      ) {
        // These internal helpers and F19 trigger routines revoke EXECUTE from PUBLIC, anon, authenticated, and service_role.
        expect(row.service_role_execute, row.proname).toBe(false);
      }
      if (p7Private.includes(row.proname)) {
        expect(row.authenticated_execute, row.proname).toBe(false);
        expect(row.service_role_execute, row.proname).toBe(false);
      }
      if (poPrivate.includes(row.proname)) {
        expect(row.authenticated_execute, row.proname).toBe(false);
        expect(row.service_role_execute, row.proname).toBe(false);
      }
      if (releasesPrivate.includes(row.proname)) {
        expect(row.authenticated_execute, row.proname).toBe(
          releasesPolicies.includes(row.proname),
        );
        expect(row.service_role_execute, row.proname).toBe(false);
        continue;
      }
      if (planBooksPrivate.includes(row.proname)) {
        expect(row.authenticated_execute, row.proname).toBe(
          planBooksPolicies.includes(row.proname),
        );
        expect(row.service_role_execute, row.proname).toBe(false);
        continue;
      }
      if (
        formsStudioPrivate.includes(row.proname) ||
        poWorkspacesPrivate.includes(row.proname) ||
        poPackagesPrivate.includes(row.proname) ||
        poClientsPrivate.includes(row.proname) ||
        poSharingPrivate.includes(row.proname) ||
        poFinancePrivate.includes(row.proname) ||
        ownerMoneyPrivate.includes(row.proname)
      ) {
        expect(row.authenticated_execute, row.proname).toBe(false);
        expect(row.service_role_execute, row.proname).toBe(false);
        continue;
      }
      if (row.proname === 'archive_f15_selection_update') {
        expect(row.service_role_execute, row.proname).toBe(false);
      }
      if (row.proname === 'f13_validate_productivity_point') {
        expect(row.service_role_execute, row.proname).toBe(false);
      }
      if (
        [
          'f15_nested_condition_tree_valid',
          'f15_valid_builder_definition_flat',
        ].includes(row.proname)
      ) {
        expect(row.authenticated_execute, row.proname).toBe(false);
        expect(row.service_role_execute, row.proname).toBe(false);
        continue;
      }
      // Read by a check on staff_profiles, so whoever writes a profile has to be able to run it.
      if (
        row.proname === 'staff_display_name_is_valid' ||
        row.proname === 'staff_look_is_valid'
      ) {
        expect(row.service_role_execute, row.proname).toBe(true);
      }
      if (ownerCoachesPrivate.includes(row.proname)) {
        expect(row.authenticated_execute, row.proname).toBe(false);
        expect(row.service_role_execute, row.proname).toBe(false);
        continue;
      }
      if (row.proname.startsWith('wo_priorities_')) {
        expect(row.authenticated_execute, row.proname).toBe(false);
        continue;
      }
      if (row.proname.startsWith('f24_')) {
        // Spec 024: helpers are reachable only through the public F24 RPCs.
        expect(row.authenticated_execute, row.proname).toBe(false);
        expect(row.service_role_execute, row.proname).toBe(false);
        continue;
      }
      if (row.proname.startsWith('f23_')) {
        // Spec 023: only the RLS visibility predicates are executable by authenticated.
        expect(row.authenticated_execute, row.proname).toBe(
          ['f23_client_progress_visible', 'f23_is_own_client'].includes(
            row.proname,
          ),
        );
        continue;
      }
      expect(row.authenticated_execute, row.proname).toBe(
        [
          ...privateAuthenticated,
          'retention_purge_context_allows',
          'branding_upload_begin',
          'branding_upload_terminalize',
          'branding_draft_save',
          'branding_asset_attach',
          'branding_asset_detach',
          'branding_draft_open',
          'look_keep',
          'look_picture_read_allowed',
          'branding_current_read',
          'branding_draft_read',
          'branding_draft_asset_read_allowed',
          'branding_staging_upload_allowed',
          'deletion_actor_is_denied',
          'staff_look_is_valid',
          'staff_display_name_is_valid',
        ].includes(row.proname) ||
          (!row.proname.startsWith('f12_') &&
            !row.proname.startsWith('f13_') &&
            !row.proname.startsWith('f3_') &&
            !row.proname.startsWith('f17_') &&
            !registrationPrivate.includes(row.proname) &&
            !assignmentPrivate.includes(row.proname) &&
            !deletionPrivate.includes(row.proname) &&
            !coachReadsPrivate.includes(row.proname) &&
            ![
              'registration_approval_story',
              'registration_name_key',
              'registration_review_facts', // 20270330003000
              'workspace_client_room',
              'guard_subscription_start_seat',
              'guard_registration_link_room',
              'workspace_seat_states',
              'workspace_look_visible',
              // 20270331000100..000300: responsibility windows, half-point plans, coverage & readers.
              'uuid_from_md5',
              'f15_cairo_plan_deadline',
              'is_active_coach_in',
              'read_form_answer_internal',
              'rw_record_checkin_window_deduction',
              'rw_book_checkin_window_penalty',
              'rw_book_plan_window_breach',
              'rw_open_initial_plan_window_trg',
              'rw_close_checkin_on_followed_up_trg',
              'rw_handle_client_assigned',
              'rw_handle_trainer_unavailable',
              'confirm_trainer_checkin_followup_locked',
              'wo_priorities_work_core',
              'po_checkin_marks',
              'po_registration_link_rows',
              'po_registration_link_items',
              'registration_link_message_ok',
              'nutrition_document_facts',
              'nutrition_plan_facts_write',
              'nutrition_plan_facts_on_save',
              'name_workout_revision',
              'nutrition_for_other_client',
              'nutrition_named_after_template',
              'nutrition_lab_import_food',
              'nutrition_without_targets',
              ...foodLibraryPrivate,
              ...exerciseLibraryPrivate,
              ...workoutBoundaryPrivate,
              'capture_workforce_checkin_pending',
              'guard_workforce_checkin_transition',
              'p7_guard_refund_review_mutation',
              'guard_workforce_checkin_transition_truncate',
              'p7_recheck_f19_earned_actor',
              'p7_checkin_late_penalty_after_insert',
              'p7_record_checkin_delay_penalty',
              ...p7PointsDefiner,
              ...p7PointsInvoker,
              'f15_deliver_single_policy',
              'f15_builder_dependencies_valid',
              'is_valid_document_config',
              'is_valid_document_slot',
              'f15_intake_delivery_schedule_activate',
              'f15_intake_delivery_schedule_deactivate',
              'f15_intake_delivery_run',
              'f15_latest_published_terms_version',
              'f15_valid_presentation',
              'assert_platform_owner_doc',
              'f15_approval_auto_delivery_trigger',
              'f15_renewal_auto_delivery_trigger',
              'f15_guard_default_onboarding_no_weekly_checkin',
              'f15_guard_weekly_checkin_not_default',
              'guard_active_assignment_policy_occurrence',
              'guard_platform_master_intake_template',
              'provision_workspace_master_intake',
              'workspaces_provision_master_intake_trigger',
            ].includes(row.proname) &&
            !brandingPrivate.includes(row.proname) &&
            !signupPrivate.includes(row.proname) &&
            // F22 helpers revoke EXECUTE from authenticated (definer RPCs call them).
            !f22Private.includes(row.proname) &&
            !poPrivate.includes(row.proname) &&
            !p7Private.includes(row.proname) &&
            !p7StrikePrivate.includes(row.proname) &&
            !p7PlanDelayPrivate.includes(row.proname) &&
            !p7QualityPrivate.includes(row.proname) &&
            ![
              'apply_food_default_alternatives',
              'audit_events_immutable',
              'audit_package_promotion_period',
              'audit_row_change',
              'guard_package_promotion_period',
              'guard_package_reporting_fx_snapshot',
              'seed_package_reporting_fx_pending',
              'package_promotion_period_active',
              'po_export_audit',
              'catalog_assert_exercise_text_limits',
              'catalog_create_food_legacy',
              'catalog_food_duplicate_exists',
              'catalog_food_writer_authorized',
              'catalog_resolve_exercise_video',
              'catalog_resolve_workspace_exercise_video',
              'catalog_version_food_legacy',
              'catalog_write_audit',
              'claim_catalog_operation',
              'client_has_access',
              'client_note_trim_whitespace',
              'can_read_staff_display_name',
              'can_write_staff_display_name',
              'copy_workspace_form',
              'cutover_identity_guard',
              'enqueue_job',
              'ensure_default_onboarding_form',
              'f15_builder_cached_result',
              'f15_builder_has_missing_translations',
              'f15_builder_store_result',
              'f15_forms_purge_run',
              'f15_forms_purge_run_batch',
              'f15_forms_purge_schedule_activate',
              'f15_forms_purge_schedule_deactivate',
              'purge_ended_form_answers_at',
              'record_f15_retention_fact',
              'f15_onboarding_provisioning_marker_immutable',
              'p7_payroll_lineage',
              'p7_payroll_lock',
              'p7_reject_immutable_write',
              'p7_require_payroll_employee',
              'p7_require_platform_owner',
              'guard_form_answer_revision_immutable',
              'guard_form_correction_immutable',
              'guard_form_draft_after_submission',
              'guard_form_erasure_control',
              'guard_form_legal_hold',
              'guard_form_retention_window',
              'guard_client_note_update',
              'guard_staff_display_name',
              'prevent_consent_receipt_mutation',
              'signup_reserved_usernames',
              'f15_current_terms_policy',
              'f15_alert_schedule_activate',
              'f15_alert_schedule_deactivate',
              'f15_alert_schedule_immutable',
              'f15_alert_schedule_run',
              ...p7StrikePrivate,
              'f15_client_alert_schedule_insert',
              'register_f15_trainer_alert_schedule',
              'evaluate_forms_alerts_core',
              'f17_validate_workout_schema_version',
              'f17_validate_workout_document_size',
              'f17_guard_workout_references',
              'f19_audit_plan_change',
              'f19_audit_plan_revision',
              'f19_guard_delivery',
              'f19_guard_delivery_operation',
              'f19_guard_override_operation',
              'f19_guard_plan_draft',
              'f19_guard_plan_revision',
              'f19_guard_plan_root',
              'f19_immutable_plan_audit',
              'f19_immutable_reattachment',
              'f19_reattachment_candidates',
              'f19_resolve_subscription_id',
              'f19_sanitize_copied_content',
              'current_assigned_trainer',
              'unassigned_clients',
              'f19_client_unit_eligible',
              'f19_guard_activation_source',
              'f19_guard_productivity_unit',
              'f18_guard_plan_version_content',
              'f18_guard_nutrition_selection',
              'f18_selection_audit',
              'f18_guard_nutrition_selection',
              'f18_selection_audit',
              'nutrition_parse_exact_decimal',
              'nutrition_percent_encode_unit_key',
              'nutrition_snapshot_map_key',
              'nutrition_display_calories',
              'nutrition_display_macro_grams',
              'nutrition_compute_values',
              'nutrition_validate_document',
              'nutrition_build_snapshot_map',
              'ready_and_publish_plan_impl',
              'materialize_intake_assignment_occurrence_core',
              'f15_answer_is_present',
              'f15_answer_values_valid',
              'f15_approval_reconcile_trigger',
              'f15_selection_reconcile_trigger',
              'f15_question_applies',
              'f15_submission_complete',
              'f15_valid_slider_label',
              'f15_valid_builder_definition',
              'cancel_f15_client_alerts',
              'enforce_form_revision_snapshot_keys',
              'enforce_n08_budget_answer_consistency',
              'f15_cancel_client_alerts_after_relationship_end',
              'f15_client_alert_lifecycle_active',
              'guard_f15_assignment_fact',
              'reconcile_f15_form_assignment',
              'archive_f15_selection_update',
              'guard_f15_form_assignment',
              'guard_f15_form_version',
              'purge_ended_form_answers',
              'publish_workspace_form',
              'resolve_default_onboarding_configuration',
              'retire_workspace_form',
              'save_workspace_form_draft',
              'set_default_onboarding_form',
              'signup_auth_identity_column',
              'stamp_form_purge_deadline',
              'f13_audit_client_deactivation',
              'audit_package_created',
              'forbid_delete',
              'guard_exercise_version_retired_fields',
              'guard_package_offer_update',
              'guard_package_offer_category',
              'guard_package_version_insert',
              'guard_package_version_market',
              'guard_package_tier_name_override_update',
              'guard_package_tier_name_update',
              'jobs_updated_at',
              'lock_catalog_food_request',
              'normalize_catalog_food_identity_v1',
              'normalize_staff_display_name',
              'operation_key_fields_immutable',
              'operation_key_result',
              'operation_key_retention_days',
              'purge_f11_retained_data',
              'purge_operation_keys',
              'purge_retention_apply',
              'recovery_link_guard',
              'recovery_link_limits',
              'recovery_target_workspace',
              'reject_catalog_provenance_change',
              'reject_catalog_version_mutation',
              'release_catalog_food_keys',
              'require_food_version_serving',
              'require_client_note_create_key',
              'reserve_catalog_food_keys',
              'staff_display_name_is_white_space',
              'set_catalog_operation_result',
              'sync_catalog_addition_limits',
              'validate_exercise_override_alternative',
              'validate_exercise_payload',
              'validate_exercise_version_alternative',
              'validate_food_request',
              'validate_workspace_exercise_payload',
              'validate_workspace_exercise_version_alternative',
              'nutrition_template_guard_identity',
              'nutrition_template_version_immutable',
              'nutrition_template_start_operation',
              'nutrition_template_finish_operation',
              'nutrition_template_write_audit',
              'nutrition_template_collect_ids',
              'nutrition_template_remap_ids',
              'nutrition_template_assign_guard',
              'nutrition_template_private_fields',
              'f18_guard_nutrition_selection',
              'f18_audit_allowlist_guard',
              'package_c5_preflight',
              'f18_guard_nutrition_document_ids',
              'f18_is_canonical_uuid_v4',
              'f18_invalid_uuid_alias',
              'f19_guard_plan_revision_contributors',
              'f19_track_plan_draft_contributor',
              'f19_set_plan_revision_contributor_actions',
              'd1_erase_inapplicable_answers',
              'f15_d1_erasure_run',
              'f15_d1_erasure_run_batch',
              'f15_d1_erasure_schedule_activate',
              'f15_d1_erasure_schedule_deactivate',
              'guard_form_d1_erasure_control',
            ].includes(row.proname)),
      );
    }
  });

  it('client milestone storage is private and forced through owner-scoped RLS', async () => {
    const [row] = await db`
      select c.relrowsecurity, c.relforcerowsecurity,
        has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_select,
        has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
        (select count(*)::int from pg_catalog.pg_policies p where p.schemaname='app_private'
          and p.tablename='client_milestones' and p.policyname='client_milestones_own_select') as own_policy
      from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
      where n.nspname='app_private' and c.relname='client_milestones'`;
    expect(row).toMatchObject({
      relrowsecurity: true,
      relforcerowsecurity: true,
      authenticated_select: false,
      anon_select: false,
      own_policy: 1,
    });
    const [rpc] = await db`
      select has_function_privilege('authenticated', 'public.client_mark_milestone_seen(text,text)', 'EXECUTE') as authenticated_execute,
        has_function_privilege('anon', 'public.client_mark_milestone_seen(text,text)', 'EXECUTE') as anon_execute,
        has_function_privilege('public', 'public.client_mark_milestone_seen(text,text)', 'EXECUTE') as public_execute`;
    expect(rpc).toEqual({
      authenticated_execute: true,
      anon_execute: false,
      public_execute: false,
    });
  });

  it('keeps the first-provision marker forced-RLS, API-private, and immutable', async () => {
    const [marker] = await db`
      select c.relrowsecurity,c.relforcerowsecurity
      from pg_catalog.pg_class c
      where c.oid='app_private.workspace_onboarding_provisioning'::regclass`;
    expect(marker).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        const [grant] = await db`
          select has_table_privilege(${role},'app_private.workspace_onboarding_provisioning',${privilege}) as allowed`;
        expect(grant?.allowed).toBe(false);
      }
    }
    const triggers = await db`
      select tgname,tgenabled from pg_catalog.pg_trigger
      where tgrelid='app_private.workspace_onboarding_provisioning'::regclass and not tgisinternal`;
    expect(triggers).toEqual([
      {
        tgname: 'f15_onboarding_provisioning_marker_immutable',
        tgenabled: 'O',
      },
    ]);
  });

  it('keeps the F15 T029 D1 erasure private tables forced-RLS, policy-free, and API-private', async () => {
    const tables = [
      'app_private.f15_d1_erasure_context',
      'app_private.form_d1_erasure_controls',
      'app_private.form_d1_erasure_hold_alerts',
    ];
    for (const rel of tables) {
      const [row] = await db`select relrowsecurity, relforcerowsecurity
        from pg_catalog.pg_class where oid = ${rel}::regclass`;
      expect(row, rel).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      const policies = await db`
        select policyname from pg_catalog.pg_policies
        where schemaname = 'app_private'
          and tablename = ${rel.slice('app_private.'.length)}`;
      expect(
        policies.map((policy) => policy.policyname),
        rel,
      ).toEqual([]);
      for (const role of ['anon', 'authenticated', 'service_role']) {
        for (const priv of [
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
        ]) {
          const [grant] =
            await db`select has_table_privilege(${role}, ${rel}, ${priv}) as allowed`;
          expect(grant!.allowed, `${role} ${priv} ${rel}`).toBe(false);
        }
      }
    }
  });
});

describe('ARCH-003 intake selection read catalog', () => {
  it('keeps read_intake_selection stable, private, and authenticated-only', async () => {
    const [fn] = await db`
      select p.prosecdef,p.provolatile,p.proconfig,pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('public',p.oid,'EXECUTE') as public_execute,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
      from pg_catalog.pg_proc p
      where p.oid='public.read_intake_selection(uuid,uuid)'::regprocedure`;
    expect(fn).toEqual({
      prosecdef: true,
      provolatile: 's',
      proconfig: ['search_path=""'],
      owner: 'postgres',
      public_execute: false,
      anon_execute: false,
      authenticated_execute: true,
      service_role_execute: false,
    });
  });
});

describe('S92 Trainer directory facet catalog (T074)', () => {
  it('hardens facet and directory RPCs with authenticated-only execution', async () => {
    for (const name of [
      'public.staff_client_trainer_facets(uuid)',
      'public.staff_client_directory_v2(uuid,jsonb)',
    ]) {
      const [fn] = await db`
        select prosecdef,proconfig,pg_catalog.pg_get_userbyid(proowner) as owner,
          has_function_privilege('public',p.oid,'EXECUTE') as public_execute,
          has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
          has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
          has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
        from pg_catalog.pg_proc p where p.oid=${name}::regprocedure`;
      expect(fn).toEqual({
        prosecdef: true,
        proconfig: expect.arrayContaining(['search_path=""']),
        owner: 'postgres',
        public_execute: false,
        anon_execute: false,
        authenticated_execute: true,
        service_role_execute: false,
      });
    }
    const [staffSelect] = await db`
      select has_table_privilege('authenticated','public.staff_profiles','SELECT') as allowed`;
    expect(staffSelect?.allowed).toBe(false);
  });
});

describe('F26 retention eligibility security catalog', () => {
  it('keeps candidate evaluation postgres-only, invoker, and outside user/service grants', async () => {
    const [candidate] = await db`
      select p.prosecdef,p.provolatile,pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
      from pg_catalog.pg_proc p
      where p.oid='app_private.purge_retention_candidates(timestamptz)'::regprocedure
    `;
    expect(candidate).toMatchObject({
      prosecdef: false,
      provolatile: 's',
      owner: 'postgres',
      anon_execute: false,
      authenticated_execute: false,
      service_role_execute: false,
    });

    const [entrypoint] = await db`
      select p.prosecdef,pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
      from pg_catalog.pg_proc p
      where p.oid='app_private.purge_f11_retained_data()'::regprocedure
    `;
    expect(entrypoint).toMatchObject({
      prosecdef: false,
      owner: 'postgres',
      anon_execute: false,
      authenticated_execute: false,
      service_role_execute: false,
    });
  });

  it('keeps apply evidence private and exposes one PO-only wrapper', async () => {
    const [wrapper] = await db`
      select p.prosecdef,p.proconfig,pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
      from pg_catalog.pg_proc p
      where p.oid='app_private.purge_retention_for_platform_owner(uuid,text)'::regprocedure
    `;
    expect(wrapper).toMatchObject({
      prosecdef: true,
      proconfig: ['search_path=""'],
      owner: 'postgres',
      authenticated_execute: true,
      anon_execute: false,
      service_role_execute: false,
    });

    const [internal] = await db`
      select p.prosecdef,pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
      from pg_catalog.pg_proc p
      where p.oid='app_private.purge_retention_apply(uuid,text)'::regprocedure
    `;
    expect(internal).toMatchObject({
      prosecdef: false,
      owner: 'postgres',
      authenticated_execute: false,
      service_role_execute: false,
    });

    const [context] = await db`
      select p.prosecdef,pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute,
        pg_catalog.pg_get_functiondef(p.oid) as definition
      from pg_catalog.pg_proc p
      where p.oid='app_private.retention_purge_context_allows(oid,text)'::regprocedure
    `;
    expect(context).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      // These grants are needed by the existing invoker DELETE trigger guards;
      // direct calls still return false without a PO-owned running purge row.
      authenticated_execute: true,
      anon_execute: true,
      service_role_execute: true,
    });
    expect(context!.definition).toContain('auth.uid()');
    expect(context!.definition).toContain('app_private.is_platform_owner()');
    expect(context!.definition).toContain('r.started_by_user_id = auth.uid()');

    const [identity] = await db`
      select a.atttypid = 'uuid'::regtype as uuid_type,
        pg_catalog.pg_get_expr(d.adbin,d.adrelid) as default_expression
      from pg_catalog.pg_attribute a
      join pg_catalog.pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid='app_private.retention_purge_runs'::regclass
        and a.attname='started_by_user_id' and not a.attisdropped
    `;
    expect(identity).toMatchObject({ uuid_type: true });
    expect(identity!.default_expression).toMatch(/auth\.uid\(\)/);

    for (const relation of [
      'app_private.retention_purge_runs',
      'app_private.retention_purge_allowlist',
    ]) {
      const [table] = await db`
        select c.relrowsecurity,c.relforcerowsecurity,
          has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_select,
          has_table_privilege('service_role',c.oid,'SELECT') as service_role_select
        from pg_catalog.pg_class c where c.oid=${relation}::regclass
      `;
      expect(table).toMatchObject({
        relrowsecurity: true,
        relforcerowsecurity: true,
        authenticated_select: false,
        service_role_select: false,
      });
    }
  });
});

describe('audit security catalog (T005)', () => {
  it.each(['workspaces', 'staff_profiles', 'workspace_memberships'])(
    '%s has row DELETE and statement TRUNCATE guards',
    async (table) => {
      const triggers = await db`
        select t.tgname, t.tgtype::int as type, t.tgenabled
        from pg_catalog.pg_trigger t
        join pg_catalog.pg_proc p on p.oid = t.tgfoid
        join pg_catalog.pg_namespace n on n.oid = p.pronamespace
        where t.tgrelid = ${`public.${table}`}::regclass and not t.tgisinternal
          and n.nspname = 'app_private' and p.proname = 'forbid_delete'
        order by t.tgname`;
      expect(triggers).toEqual([
        { tgname: `${table}_no_delete`, type: 11, tgenabled: 'O' },
        { tgname: `${table}_no_truncate`, type: 34, tgenabled: 'O' },
      ]);
      const [guard] = await db`
        select has_function_privilege('service_role', 'app_private.forbid_delete()', 'EXECUTE') as allowed`;
      expect(guard?.allowed).toBe(false);
    },
  );

  it('forces RLS and grants only authenticated SELECT', async () => {
    const [table] =
      await db`select relrowsecurity, relforcerowsecurity from pg_catalog.pg_class where oid = 'public.audit_events'::regclass`;
    expect(table).toMatchObject({
      relrowsecurity: true,
      relforcerowsecurity: true,
    });
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const privilege of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
        'REFERENCES',
        'TRIGGER',
      ]) {
        const [row] =
          await db`select has_table_privilege(${role}, 'public.audit_events', ${privilege}) as allowed`;
        expect(row?.allowed).toBe(
          role === 'authenticated' && privilege === 'SELECT',
        );
      }
    }
    const [policy] =
      await db`select cmd, roles from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'audit_events' and policyname = 'audit_events_select_scoped'`;
    expect(policy).toMatchObject({ cmd: 'SELECT', roles: ['authenticated'] });
  });

  it('attaches all emitters plus row and statement immutability guards', async () => {
    // All emitters plus the separate TRUNCATE statement trigger.
    const triggers = await db`
      select t.tgname, c.relname, t.tgtype::int as type, t.tgenabled, p.proname
      from pg_catalog.pg_trigger t
      join pg_catalog.pg_class c on c.oid = t.tgrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      join pg_catalog.pg_proc p on p.oid = t.tgfoid
      where n.nspname = 'public' and not t.tgisinternal
        and p.proname in ('audit_row_change', 'audit_package_created', 'audit_package_promotion_period', 'audit_events_immutable', 'f18_audit_allowlist_guard')
      order by t.tgname,c.relname`;
    expect(triggers).toEqual([
      {
        tgname: 'audit_client_approval',
        relname: 'clients',
        type: 17,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_client_signup',
        relname: 'clients',
        type: 5,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_events_f18_allowlist',
        relname: 'audit_events',
        type: 7,
        tgenabled: 'O',
        proname: 'f18_audit_allowlist_guard',
      },
      {
        tgname: 'audit_events_immutable',
        relname: 'audit_events',
        type: 27,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'audit_events_no_truncate',
        relname: 'audit_events',
        type: 34,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'audit_jobs',
        relname: 'jobs',
        type: 17,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_package_offers',
        relname: 'package_offers',
        type: 17,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_package_promotion_period',
        relname: 'package_promotion_periods',
        type: 21,
        tgenabled: 'O',
        proname: 'audit_package_promotion_period',
      },
      {
        tgname: 'audit_package_versions',
        relname: 'package_versions',
        type: 5,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_packages',
        relname: 'packages',
        type: 5,
        tgenabled: 'O',
        proname: 'audit_package_created',
      },
      {
        tgname: 'audit_payment_events',
        relname: 'payment_events',
        type: 5,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_recovery_link_issuances',
        relname: 'recovery_link_issuances',
        type: 5,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_registration_links_issued',
        relname: 'registration_links',
        type: 5,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_registration_links_opened',
        relname: 'registration_links',
        type: 17,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_staff_profiles',
        relname: 'staff_profiles',
        type: 21,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_workspace_memberships',
        relname: 'workspace_memberships',
        type: 21,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_workspaces',
        relname: 'workspaces',
        type: 21,
        tgenabled: 'O',
        proname: 'audit_row_change',
      },
      {
        tgname: 'client_leaderboard_notice_seen_immutable',
        relname: 'client_leaderboard_notice_seen',
        type: 27,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'client_leaderboard_notice_seen_no_truncate',
        relname: 'client_leaderboard_notice_seen',
        type: 34,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'client_leaderboard_opt_outs_immutable',
        relname: 'client_leaderboard_opt_outs',
        type: 27,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'client_leaderboard_opt_outs_no_truncate',
        relname: 'client_leaderboard_opt_outs',
        type: 34,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f12_no_update',
        relname: 'payment_events',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f12_no_update',
        relname: 'subscription_activations',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f12_no_update',
        relname: 'subscription_installments',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f12_no_update',
        relname: 'subscriptions',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'refund_allocation_events',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'refund_operations',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'subscription_freeze_events',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'subscription_freezes',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'subscription_manual_date_adjustments',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'subscription_obligation_cancellations',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'subscription_renewal_date_revisions',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'subscription_renewals',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'f13_no_update',
        relname: 'trainer_productivity_points',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'leaderboard_current_no_truncate',
        relname: 'leaderboard_current_publications',
        type: 34,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'leaderboard_entries_no_truncate',
        relname: 'leaderboard_entries',
        type: 34,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'leaderboard_publications_no_truncate',
        relname: 'leaderboard_publications',
        type: 34,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'package_versions_no_update',
        relname: 'package_versions',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'packages_no_update',
        relname: 'packages',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'recovery_link_issuances_no_update',
        relname: 'recovery_link_issuances',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
      {
        tgname: 'registration_link_installments_no_update',
        relname: 'registration_link_installments',
        type: 19,
        tgenabled: 'O',
        proname: 'audit_events_immutable',
      },
    ]);
    const [emitter] = await db`select p.prosecdef, p.proconfig,
      has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app_private' and p.proname = 'audit_row_change'`;
    expect(emitter?.prosecdef).toBe(true);
    expect(emitter?.proconfig).toContain('search_path=""');
    expect(emitter?.service_execute).toBe(false);
  });
});

describe('jobs security catalog (T006)', () => {
  it('forces RLS and grants service_role SELECT only', async () => {
    const [table] =
      await db`select relrowsecurity, relforcerowsecurity from pg_catalog.pg_class where oid = 'public.jobs'::regclass`;
    expect(table).toMatchObject({
      relrowsecurity: true,
      relforcerowsecurity: true,
    });
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const privilege of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
        'REFERENCES',
        'TRIGGER',
        'MAINTAIN',
      ]) {
        const [row] =
          await db`select has_table_privilege(${role}, 'public.jobs', ${privilege}) as allowed`;
        expect(row?.allowed).toBe(
          role === 'service_role' && privilege === 'SELECT',
        );
      }
    }
  });

  it('hardens RPC ownership/search paths and restricts execution to service_role', async () => {
    const functions = [
      'public.jobs_claim(integer,integer,text[])',
      'public.jobs_complete(uuid,uuid)',
      'public.jobs_fail(uuid,uuid,text,boolean)',
      'app_private.enqueue_job(text,uuid,jsonb,text,timestamptz,integer)',
    ];
    for (const name of functions) {
      const [fn] =
        await db`select prosecdef, proconfig, pg_catalog.pg_get_userbyid(proowner) as owner from pg_catalog.pg_proc where oid = ${name}::regprocedure`;
      expect(fn).toMatchObject({ prosecdef: true, owner: 'postgres' });
      expect(fn?.proconfig).toContain('search_path=""');
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [row] =
          await db`select has_function_privilege(${role}, ${name}, 'EXECUTE') as allowed`;
        expect(row?.allowed).toBe(
          role === 'service_role' && name.startsWith('public.'),
        );
      }
    }
  });
});

describe('package security catalog', () => {
  it.each(['packages', 'package_offers', 'package_versions'])(
    '%s forces RLS, scoped SELECT and blocks direct-write bypasses',
    async (table) => {
      const relation = `public.${table}`;
      const [row] =
        await db`select relrowsecurity,relforcerowsecurity from pg_class where oid=${relation}::regclass`;
      expect(row).toMatchObject({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      const policies =
        await db`select policyname,cmd,roles,qual from pg_policies where schemaname='public' and tablename=${table}`;
      expect(policies).toHaveLength(1);
      expect(policies[0]).toMatchObject({
        policyname: `${table}_select_scoped`,
        cmd: 'SELECT',
        roles: ['authenticated'],
      });
      expect(policies[0]?.qual).toContain('generate_registration_link');
      for (const role of ['anon', 'authenticated', 'service_role'])
        for (const privilege of [
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
        ]) {
          const [grant] =
            await db`select has_table_privilege(${role},${relation},${privilege}) as allowed`;
          expect(grant?.allowed).toBe(
            role === 'authenticated' &&
              privilege === 'SELECT' &&
              table !== 'package_versions',
          );
        }
      const triggers =
        await db`select tgname,tgtype::int as type,tgenabled from pg_trigger where tgrelid=${relation}::regclass and not tgisinternal order by tgname`;
      const expected = [
        { tgname: `${table}_no_delete`, type: 11, tgenabled: 'O' },
        { tgname: `${table}_no_truncate`, type: 34, tgenabled: 'O' },
      ];
      if (table === 'package_offers')
        expected.push(
          { tgname: 'package_offers_guard', type: 19, tgenabled: 'O' },
          {
            tgname: 'package_offers_z_category_guard',
            type: 23,
            tgenabled: 'O',
          },
          { tgname: 'audit_package_offers', type: 17, tgenabled: 'O' },
        );
      else {
        expected.push(
          { tgname: `${table}_no_update`, type: 19, tgenabled: 'O' },
          { tgname: `audit_${table}`, type: 5, tgenabled: 'O' },
        );
        if (table === 'package_versions')
          expected.push(
            {
              tgname: 'package_versions_insert_guard',
              type: 7,
              tgenabled: 'O',
            },
            {
              tgname: 'package_versions_market_guard',
              type: 7,
              tgenabled: 'O',
            },
          );
      }
      expect(triggers).toEqual(
        expected.sort((a, b) => a.tgname.localeCompare(b.tgname)),
      );
    },
  );
  it('grants only safe columns and uses an exact-text security-invoker view', async () => {
    const columns =
      await db`select column_name from information_schema.columns where table_schema='public' and table_name='package_versions' order by ordinal_position`;
    for (const column of columns)
      for (const role of ['authenticated', 'anon', 'service_role']) {
        const [grant] =
          await db`select has_column_privilege(${role},'public.package_versions',${column.column_name},'SELECT') as allowed`;
        expect(grant?.allowed).toBe(
          role === 'authenticated' &&
            column.column_name !== 'commission_rate_bp',
        );
      }
    const [view] =
      await db`select reloptions,pg_get_viewdef(oid) as definition from pg_class where oid='public.package_versions_safe'::regclass`;
    expect(view?.reloptions).toContain('security_invoker=true');
    expect(view?.definition).toMatch(/price_minor\)?::text/);
    expect(view?.definition).not.toContain('commission_rate_bp');
    expect(view?.definition).not.toContain('*');
    const projection =
      await db`select column_name,data_type from information_schema.columns where table_schema='public' and table_name='package_versions_safe' order by ordinal_position`;
    expect(projection.map((r) => r.column_name)).toEqual([
      'workspace_id',
      'id',
      'offer_id',
      'version',
      'name_ar',
      'name_en',
      'price_minor',
      'currency',
      'duration_days',
      'duration_months',
      'published_at',
      'published_by',
      'market',
      'type',
      'description_ar',
      'description_en',
    ]);
    expect(
      projection.find((r) => r.column_name === 'price_minor')?.data_type,
    ).toBe('text');
  });
  it('has all restrictive foreign keys including workspace pair and same-offer triple', async () => {
    const fks =
      await db`select conrelid::regclass::text as tbl,pg_get_constraintdef(oid) as definition from pg_constraint where contype='f' and conrelid in ('public.packages'::regclass,'public.package_offers'::regclass,'public.package_versions'::regclass)`;
    expect(fks).toHaveLength(9);
    for (const fk of fks) expect(fk.definition).toContain('ON DELETE RESTRICT');
    for (const definition of [
      'FOREIGN KEY (workspace_id, offer_id) REFERENCES package_offers(workspace_id, id) ON DELETE RESTRICT',
      'FOREIGN KEY (workspace_id, current_version_id) REFERENCES package_versions(workspace_id, id) ON DELETE RESTRICT',
      'FOREIGN KEY (workspace_id, current_version_id, id) REFERENCES package_versions(workspace_id, id, offer_id) ON DELETE RESTRICT',
      'FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE RESTRICT',
    ])
      expect(fks.map((f) => f.definition)).toContain(definition);
  });
  it('enforces non-empty package identity and hardens category initialization', async () => {
    const [constraint] = await db`
      select contype,convalidated,pg_get_constraintdef(oid) as definition
      from pg_constraint where conrelid='public.packages'::regclass
        and conname='packages_identity_not_empty'
    `;
    expect(constraint).toMatchObject({
      contype: 'c',
      convalidated: true,
      definition: 'CHECK (((workspace_id IS NOT NULL) OR (code IS NOT NULL)))',
    });
    const [fn] = await db`
      select prosecdef,proconfig,pg_get_userbyid(proowner) as owner
      from pg_proc where oid='public.initialize_workspace_package_categories(uuid)'::regprocedure
    `;
    expect(fn).toMatchObject({
      prosecdef: true,
      proconfig: ['search_path=""'],
      owner: 'postgres',
    });
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const [grant] = await db`
        select has_function_privilege(${role},
          'public.initialize_workspace_package_categories(uuid)','EXECUTE') as allowed
      `;
      expect(grant?.allowed).toBe(role === 'authenticated');
    }
  });
  it('hardens package RPCs and private guards', async () => {
    for (const name of [
      'public.create_package(text)',
      'public.create_package_category(uuid,text,text)',
      'public.initialize_workspace_package_categories(uuid)',
      'public.publish_package_version(uuid,uuid,smallint,integer,text,text,bigint,text,integer)',
      'public.publish_package_version(uuid,uuid,smallint,integer,smallint,text,text,bigint,text,integer)',
      'public.set_package_offer_available(uuid,uuid,boolean)',
      'public.set_package_promotion_period(uuid,uuid,date,date)',
      'public.get_package_version_commissions(uuid)',
      'app_private.guard_package_offer_update()',
      'app_private.guard_package_offer_category()',
      'app_private.guard_package_promotion_period()',
      'app_private.guard_package_version_insert()',
      'app_private.guard_package_version_market()',
      'app_private.audit_package_created()',
      'app_private.audit_package_promotion_period()',
      'app_private.package_promotion_period_active(uuid,timestamptz)',
      'app_private.guard_registration_link_promotion_period()',
    ]) {
      const [fn] =
        await db`select prosecdef,proconfig,provolatile,pg_get_userbyid(proowner) as owner from pg_proc where oid=${name}::regprocedure`;
      expect(fn).toMatchObject({ prosecdef: true, owner: 'postgres' });
      expect(fn?.proconfig).toContain('search_path=""');
      expect(fn?.provolatile).toBe(
        name.includes('commissions') ||
          name.includes('package_promotion_period_active')
          ? 's'
          : 'v',
      );
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [grant] =
          await db`select has_function_privilege(${role},${name},'EXECUTE') as allowed`;
        expect(grant?.allowed).toBe(
          role === 'authenticated' &&
            name.startsWith('public.') &&
            !name.includes('uuid,uuid,smallint,integer,text'),
        );
      }
    }
  });
});

describe('registration security catalog', () => {
  it.each(['registration_links', 'registration_link_installments'])(
    '%s forced RLS, scoped policies, all enabled guards',
    async (table) => {
      const [r] =
        await db`select relrowsecurity,relforcerowsecurity from pg_class where oid=${'public.' + table}::regclass`;
      expect(r).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
      const policies =
        await db`select cmd,qual,roles,with_check from pg_policies where schemaname='public' and tablename=${table}`;
      // Count every policy, including any granted TO PUBLIC: PostgreSQL applies
      // such policies to authenticated users too, so a stray permissive policy
      // must fail before the role-filtered assertions below run.
      expect(policies).toHaveLength(table === 'registration_links' ? 2 : 1);
      const apiPolicies = policies.filter((policy) =>
        policy.roles.includes('authenticated'),
      );
      const definerPolicies = policies.filter((policy) =>
        policy.roles.includes('branding_definer'),
      );
      expect(apiPolicies).toHaveLength(1);
      expect(apiPolicies[0]!.cmd).toBe('SELECT');
      expect(apiPolicies[0]!.qual).toContain('generate_registration_link');
      if (table === 'registration_links') {
        expect(definerPolicies).toHaveLength(1);
        expect(definerPolicies[0]!.cmd).toBe('ALL');
        expect(definerPolicies[0]!.qual).toBe('true');
      } else {
        expect(definerPolicies).toHaveLength(0);
      }
      const triggers =
        await db`select tgname,tgenabled,tgdeferrable,tginitdeferred from pg_trigger where tgrelid=${'public.' + table}::regclass and not tgisinternal`;
      expect(triggers.length).toBe(table === 'registration_links' ? 9 : 5);
      for (const t of triggers) {
        expect(t.tgenabled).toBe('O');
        if (t.tgname.includes('schedule') || t.tgname.endsWith('_issued'))
          expect(t).toMatchObject({ tgdeferrable: true, tginitdeferred: true });
      }
      for (const role of ['anon', 'authenticated', 'service_role'])
        for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
          const [grant] =
            await db`select has_table_privilege(${role},${'public.' + table},${privilege}) as allowed`;
          expect(grant!.allowed).toBe(false);
        }
    },
  );
  it('uses invoker exact-text safe projections; secret grants absent', async () => {
    for (const [view, amount] of [
      ['registration_links_safe', 'price_minor'],
      ['registration_link_installments_safe', 'amount_minor'],
    ] as const) {
      const [r] =
        await db`select reloptions,pg_get_viewdef(oid) as definition from pg_class where oid=${'public.' + view}::regclass`;
      expect(r!.reloptions).toContain('security_invoker=true');
      expect(r!.definition).toContain('::text');
      expect(r!.definition).not.toMatch(/token_hash|commission_rate_bp/);
      const [c] =
        await db`select data_type from information_schema.columns where table_schema='public' and table_name=${view} and column_name=${amount}`;
      expect(c!.data_type).toBe('text');
      const columns =
        await db`select column_name from information_schema.columns where table_schema='public' and table_name=${view} order by ordinal_position`;
      expect(columns.map((c) => c.column_name)).toEqual(
        view === 'registration_links_safe'
          ? [
              'workspace_id',
              'id',
              'package_version_id',
              'created_by',
              'created_at',
              'expires_at',
              'opened_at',
              'consumed_at',
              'price_minor',
              'currency',
              'duration_days',
              'duration_months',
            ]
          : [
              'workspace_id',
              'link_id',
              'seq',
              'amount_minor',
              'due_offset_days',
            ],
      );
    }
    for (const role of ['anon', 'authenticated', 'service_role'])
      for (const c of ['token_hash', 'commission_rate_bp']) {
        const [r] =
          await db`select has_column_privilege(${role},'public.registration_links',${c},'SELECT') as allowed`;
        expect(r!.allowed).toBe(false);
      }
  });
  it('grants no table-level SELECT on either F10 base table', async () => {
    for (const table of [
      'registration_links',
      'registration_link_installments',
    ]) {
      const [grant] =
        await db`select has_table_privilege('authenticated',${'public.' + table},'SELECT') as allowed`;
      expect(grant!.allowed).toBe(false);
    }
  });
  it('grants authenticated exactly the safe F10 base columns', async () => {
    const safeColumns: Record<string, readonly string[]> = {
      registration_links: [
        'workspace_id',
        'id',
        'package_version_id',
        'created_by',
        'created_at',
        'expires_at',
        'opened_at',
        'consumed_at',
        'price_minor',
        'currency',
        'duration_days',
        'duration_months',
      ],
      registration_link_installments: [
        'workspace_id',
        'link_id',
        'seq',
        'amount_minor',
        'due_offset_days',
      ],
    };
    for (const [table, safe] of Object.entries(safeColumns)) {
      const columns =
        await db`select column_name from information_schema.columns where table_schema='public' and table_name=${table} order by ordinal_position`;
      const explicit =
        await db`select column_name from information_schema.column_privileges where grantee='authenticated' and table_schema='public' and table_name=${table} and privilege_type='SELECT'`;
      expect(explicit.map((r) => r.column_name).sort()).toEqual(
        [...safe].sort(),
      );
      for (const column of columns) {
        const [grant] =
          await db`select has_column_privilege('authenticated',${'public.' + table},${column.column_name},'SELECT') as allowed`;
        expect(grant!.allowed).toBe(safe.includes(column.column_name));
      }
    }
    for (const column of ['token_hash', 'commission_rate_bp']) {
      const [grant] =
        await db`select has_column_privilege('authenticated','public.registration_links',${column},'SELECT') as allowed`;
      expect(grant!.allowed).toBe(false);
    }
  });
  it('hardens complete F10 function inventory and pgcrypto schema/vector', async () => {
    const signatures = [
      ...registrationPrivate
        .filter(
          (name) =>
            !name.startsWith('f13_') &&
            !name.startsWith('f15_') &&
            !name.startsWith('write_f15_') &&
            !name.startsWith('consume_f15_'),
        )
        .map(
          (n) =>
            'app_private.' +
            n +
            (n === 'registration_link_is_valid'
              ? '(timestamptz,timestamptz,timestamptz,timestamptz)'
              : n === 'validate_registration_link_schedule'
                ? '(uuid,uuid)'
                : '()'),
        ),
      'app_private.cancel_f15_client_alerts(uuid,uuid)',
      'app_private.enforce_form_revision_snapshot_keys()',
      'app_private.enforce_n08_budget_answer_consistency()',
      'app_private.f15_cancel_client_alerts_after_relationship_end()',
      'app_private.f15_client_alert_lifecycle_active(uuid,uuid)',
      ...(existsSync(
        'supabase/migrations/20261112031000_f15_signup_main_reconciliation.sql',
      )
        ? ['app_private.f15_valid_slider_label(jsonb)']
        : []),
      'public.issue_registration_link(uuid,uuid,text,jsonb)',
      'public.registration_link_open(text)',
      'public.get_registration_link_commissions(uuid)',
      'app_private.f13_audit_freeze()',
      'app_private.f13_audit_renewal()',
      'app_private.f13_audit_renewal_date_revision()',
      'app_private.f13_audit_refund_ledger()',
      'app_private.f13_audit_manual_date()',
      'app_private.f13_audit_productivity_point()',
      'app_private.f13_check_freeze()',
      'app_private.f13_check_refund_ledger()',
      'app_private.f13_freeze_contribution(uuid,uuid,uuid)',
      'app_private.f13_freeze_event_guard()',
      'app_private.f13_freeze_guard()',
      'app_private.f13_reflow_unstarted_renewal()',
      'app_private.f13_guard_terminal_payment()',
      'app_private.f13_validate_freeze(uuid,uuid)',
      'app_private.f13_validate_renewal(uuid,uuid)',
      'app_private.f13_validate_refund_ledger(uuid,uuid)',
      'public.f19_cleanup_subscription_reattachments(boolean,text)',
      'public.ready_and_publish_plan(uuid,bigint,bigint,uuid)',
      'app_private.ready_and_publish_plan_impl(uuid,bigint,bigint,uuid)',
      'public.publish_nutrition_revision(uuid,bigint,bigint,uuid,jsonb)',
      'public.select_nutrition_alternative(uuid,text,text,uuid)',
      'app_private.f18_guard_nutrition_selection()',
      'app_private.f18_selection_audit(uuid,uuid,uuid,uuid,text,text,text,text,integer,jsonb)',
      'public.client_plan_projection()',
      'public.client_overdue_status()',
      'public.staff_client_directory(uuid,text,text,text,integer,integer,text)',
      'public.run_subscription_expiry_notices()',
      'app_private.f23_cairo_date_start(date)',
      'app_private.f23_subscription_expiry_notices_run(timestamptz,integer)',
      'app_private.f23_subscription_expiry_cairo_hour_due(timestamptz)',
      'app_private.f23_subscription_expiry_schedule_run()',
      'app_private.f23_subscription_expiry_schedule_activate()',
      'app_private.f23_subscription_expiry_schedule_deactivate()',
      'public.mark_staff_notice_unread(uuid)',
      'public.client_portal_workout_plan(uuid,integer)',
      'public.record_nutrition_export_audit(uuid,uuid,uuid,text,text)',
      'public.record_workout_export_audit(uuid,uuid,uuid,text,text,text)',
      'app_private.f17_audit_allowlist_guard()',
      'app_private.f15_alert_occurrence_authorize_insert()',
      'app_private.f15_alert_recipient_authorized(uuid,uuid,text)',
      'app_private.f15_alert_schedule_audit()',
      'app_private.f15_alert_schedule_immutable()',
      'app_private.f15_alert_schedule_run()',
      'app_private.f15_alert_schedule_activate()',
      'app_private.f15_alert_schedule_deactivate()',
      'app_private.f15_client_alert_schedule_insert()',
      'app_private.write_f15_in_app_alert(uuid)',
      'app_private.f15_alert_inbox_after_occurrence()',
      'app_private.f15_alert_trainer_assignment_visible(uuid,uuid,uuid)',
      'app_private.consume_f15_telegram_start(bigint,text,text)',
      'app_private.register_f15_trainer_alert_schedule(uuid,uuid,uuid,timestamptz)',
      'app_private.evaluate_forms_alerts_core(timestamptz,uuid,integer)',
      'public.read_form_alert_inbox(integer,timestamptz)',
      'public.mark_form_alert_read(uuid)',
      'public.mark_form_alert_unread(uuid)',
      'public.dismiss_form_alert(uuid)',
      'public.prepare_f15_telegram_delivery(uuid,uuid)',
      'public.claim_f15_telegram_delivery(uuid)',
      'public.claim_f15_form_alert_jobs(integer,integer)',
      'public.consume_f15_telegram_start(bigint,text,text)',
      'public.finish_f15_telegram_delivery(uuid,text)',
      'public.record_renewal(jsonb)',
      'public.record_subscription_date_adjustment(jsonb)',
    ];
    for (const name of signatures) {
      const [r] =
        await db`select pg_get_userbyid(proowner) as owner,proconfig from pg_proc where oid=${name}::regprocedure`;
      expect(r!.owner).toBe(
        name === 'public.registration_link_open(text)'
          ? 'branding_definer'
          : 'postgres',
      );
      expect(r!.proconfig).toContain('search_path=""');
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [g] =
          await db`select has_function_privilege(${role},${name},'EXECUTE') as allowed`;
        const expectedAllowed =
          name === 'public.run_subscription_expiry_notices()'
            ? role === 'service_role'
            : name ===
                'app_private.f15_alert_trainer_assignment_visible(uuid,uuid,uuid)'
              ? role === 'authenticated'
              : name.startsWith('public.') &&
                ((role === 'authenticated' &&
                  !name.includes('prepare_f15_telegram_delivery') &&
                  !name.includes('claim_f15_telegram_delivery') &&
                  !name.includes('claim_f15_form_alert_jobs') &&
                  !name.includes('consume_f15_telegram_start') &&
                  !name.includes('finish_f15_telegram_delivery')) ||
                  (role === 'anon' &&
                    name.includes('registration_link_open')) ||
                  (role === 'service_role' &&
                    (name.includes('prepare_f15_telegram_delivery') ||
                      name.includes('claim_f15_telegram_delivery') ||
                      name.includes('claim_f15_form_alert_jobs') ||
                      name.includes('consume_f15_telegram_start') ||
                      name.includes('finish_f15_telegram_delivery'))));
        expect(g!.allowed, `${role} ${name}`).toBe(expectedAllowed);
      }
    }
    const [trainerDedupeIndex] = await db`
      select i.indisunique as unique,
        pg_catalog.pg_get_indexdef(i.indexrelid) as definition
      from pg_catalog.pg_index i
      where i.indexrelid='app_private.form_alert_occurrences_one_client_trainer_deadline'::regclass
    `;
    expect(trainerDedupeIndex?.unique).toBe(true);
    expect(trainerDedupeIndex?.definition).toContain('WHERE (stage =');
    expect(trainerDedupeIndex?.definition).toContain('client_trainer_24h');
    const [r] =
      await db`select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where extname='pgcrypto'`;
    expect(r!.nspname).toBe('extensions');
    const [v] =
      await db`select encode(extensions.digest('abc','sha256'),'hex') as hash`;
    expect(v!.hash).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    const fks =
      await db`select pg_get_constraintdef(oid) as definition from pg_constraint where contype='f' and conrelid in ('public.registration_links'::regclass,'public.registration_link_installments'::regclass)`;
    expect(fks.map((f) => f.definition)).toContain(
      'FOREIGN KEY (workspace_id, package_version_id) REFERENCES package_versions(workspace_id, id) ON DELETE RESTRICT',
    );
    expect(fks.map((f) => f.definition)).toContain(
      'FOREIGN KEY (workspace_id, link_id) REFERENCES registration_links(workspace_id, id) ON DELETE RESTRICT',
    );
  });
  it('attaches the complete enabled F10 trigger inventory', async () => {
    const rows =
      await db`select t.tgname,c.relname,t.tgtype::int as type,t.tgenabled,t.tgdeferrable,t.tginitdeferred,p.proname from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid=t.tgrelid join pg_catalog.pg_proc p on p.oid=t.tgfoid where c.oid in ('public.registration_links'::regclass,'public.registration_link_installments'::regclass) and not t.tgisinternal order by c.relname desc,t.tgname`;
    expect(rows).toEqual([
      {
        tgname: 'audit_registration_links_issued',
        relname: 'registration_links',
        type: 5,
        tgenabled: 'O',
        tgdeferrable: true,
        tginitdeferred: true,
        proname: 'audit_row_change',
      },
      {
        tgname: 'audit_registration_links_opened',
        relname: 'registration_links',
        type: 17,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'audit_row_change',
      },
      {
        tgname: 'registration_links_insert_guard',
        relname: 'registration_links',
        type: 7,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'guard_registration_link_insert',
      },
      {
        tgname: 'registration_links_no_delete',
        relname: 'registration_links',
        type: 11,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'forbid_delete',
      },
      {
        tgname: 'registration_links_no_truncate',
        relname: 'registration_links',
        type: 34,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'forbid_delete',
      },
      {
        tgname: 'registration_links_promotion_period_guard',
        relname: 'registration_links',
        type: 7,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'guard_registration_link_promotion_period',
      },
      {
        tgname: 'registration_links_room_guard',
        relname: 'registration_links',
        type: 7,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'guard_registration_link_room',
      },
      {
        tgname: 'registration_links_schedule',
        relname: 'registration_links',
        type: 5,
        tgenabled: 'O',
        tgdeferrable: true,
        tginitdeferred: true,
        proname: 'check_registration_link_schedule',
      },
      {
        tgname: 'registration_links_update_guard',
        relname: 'registration_links',
        type: 19,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'guard_registration_link_update',
      },
      {
        tgname: 'registration_installments_insert_guard',
        relname: 'registration_link_installments',
        type: 7,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'guard_registration_installment_insert',
      },
      {
        tgname: 'registration_installments_schedule',
        relname: 'registration_link_installments',
        type: 5,
        tgenabled: 'O',
        tgdeferrable: true,
        tginitdeferred: true,
        proname: 'check_registration_link_schedule',
      },
      {
        tgname: 'registration_link_installments_no_delete',
        relname: 'registration_link_installments',
        type: 11,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'forbid_delete',
      },
      {
        tgname: 'registration_link_installments_no_truncate',
        relname: 'registration_link_installments',
        type: 34,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'forbid_delete',
      },
      {
        tgname: 'registration_link_installments_no_update',
        relname: 'registration_link_installments',
        type: 19,
        tgenabled: 'O',
        tgdeferrable: false,
        tginitdeferred: false,
        proname: 'audit_events_immutable',
      },
    ]);
  });
  it('has the complete composite FK inventory', async () => {
    const fks =
      await db`select pg_get_constraintdef(oid) as definition from pg_constraint where contype='f' and conrelid in ('public.registration_links'::regclass,'public.registration_link_installments'::regclass) order by definition`;
    expect(fks.map((f) => f.definition).sort()).toEqual(
      [
        'FOREIGN KEY (created_by) REFERENCES staff_profiles(user_id) ON DELETE RESTRICT',
        'FOREIGN KEY (workspace_id, link_id) REFERENCES registration_links(workspace_id, id) ON DELETE RESTRICT',
        'FOREIGN KEY (workspace_id, package_version_id) REFERENCES package_versions(workspace_id, id) ON DELETE RESTRICT',
        'FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE RESTRICT',
      ].sort(),
    );
  });
  it('security_invoker views return only RLS-scoped rows to non-owner roles', async () => {
    const fixture = await registrationFixture(),
      linkId = checked(await issue(fixture, fixture.salesA.client));
    for (const [name, expected] of [
      ['po', 1],
      ['woA', 1],
      ['salesA', 1],
      // TP-PO-1 Decision B: trainers no longer read registration links.
      ['trainerA', 0],
      ['woB', 0],
      ['salesB', 0],
      ['trainerB', 0],
      ['revoked', 0],
      ['noProfile', 0],
      ['client', 0],
    ] as const)
      await db.begin(async (tx) => {
        await tx`select set_config('role','authenticated',true)`;
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: fixture.actors[name].userId, role: 'authenticated' })},true)`;
        const rows =
          await tx`select id from public.registration_links_safe where workspace_id=${fixture.p.offer.workspace_id}`;
        expect(rows).toHaveLength(expected);
        if (expected) expect(rows[0]!.id).toBe(linkId);
      });
    await expect(
      db.begin(async (tx) => {
        await tx`select set_config('role','anon',true)`;
        await tx`select id from public.registration_links_safe`;
      }),
    ).rejects.toMatchObject({ code: '42501' });
    const [view] =
      await db`select pg_get_userbyid(relowner) as owner,reloptions from pg_class where oid='public.registration_links_safe'::regclass`;
    expect(view!.owner).toBe('postgres');
    expect(view!.reloptions).toContain('security_invoker=true');
  });
});

describe('catalog workspace library read catalog', () => {
  it('hardens the merged workspace library RPC and grants only authenticated execute', async () => {
    const [fn] = await db`select p.prosecdef, p.proconfig,
        pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_catalog.pg_proc p
      where p.oid = 'public.catalog_workspace_library(uuid,text,jsonb,text,integer)'::regprocedure`;
    expect(fn).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: true,
      anon: false,
      service_role: false,
    });
    expect(fn?.proconfig).toContain('search_path=""');
  });
});

describe('PO export retrieval failure RPC catalog', () => {
  it('restricts failed retrieval auditing to service_role', async () => {
    const [fn] = await db`select p.prosecdef, p.proconfig,
        pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_catalog.pg_proc p
      where p.oid = 'public.record_po_export_retrieval_failure(uuid)'::regprocedure`;
    expect(fn).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: false,
      anon: false,
      service_role: true,
    });
    expect(fn?.proconfig).toContain('search_path=""');
  });
});

describe('F19 T021 activation catalog', () => {
  it('forces RLS, grants no direct access, and installs the append-only guards', async () => {
    const [table] = await db`select relrowsecurity, relforcerowsecurity
      from pg_class where oid='public.productivity_units'::regclass`;
    expect(table).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    const policies = await db`select * from pg_policies
      where schemaname='public' and tablename='productivity_units'`;
    expect(policies).toHaveLength(0);
    for (const role of ['anon', 'authenticated', 'service_role'])
      for (const privilege of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
        'REFERENCES',
        'TRIGGER',
      ]) {
        const [grant] =
          await db`select has_table_privilege(${role}, 'public.productivity_units', ${privilege}) as allowed`;
        expect(grant!.allowed, `${role} ${privilege}`).toBe(false);
      }
    const triggers = await db`select tgname, tgtype::int as type, p.proname
      from pg_trigger t join pg_proc p on p.oid=t.tgfoid
      where tgrelid='public.productivity_units'::regclass and not tgisinternal order by tgname`;
    expect(triggers).toEqual([
      {
        tgname: 'p7_earn_f19_activation_after_insert',
        type: 5,
        proname: 'p7_earn_f19_activation',
      },
      {
        tgname: 'productivity_units_immutable',
        type: 31,
        proname: 'f19_guard_productivity_unit',
      },
      {
        tgname: 'productivity_units_no_truncate',
        type: 34,
        proname: 'f19_guard_productivity_unit',
      },
    ]);
    const productivityGuard = await db`select pg_get_functiondef(
      'app_private.f19_guard_productivity_unit()'::regprocedure) as definition`;
    expect(productivityGuard[0]!.definition).toContain(
      'retention_purge_context_allows',
    );
    const activationTriggers =
      await db`select tgname, tgtype::int as type, p.proname
      from pg_trigger t join pg_proc p on p.oid=t.tgfoid
      where tgrelid='public.subscription_activations'::regclass
        and tgname='subscription_activations_source_guard'`;
    expect(activationTriggers).toEqual([
      {
        tgname: 'subscription_activations_source_guard',
        type: 7,
        proname: 'f19_guard_activation_source',
      },
    ]);
  });
});

describe('P7 earned ledger and monthly close catalog', () => {
  it('forces RLS and withholds direct access to all P7 accounting tables', async () => {
    for (const table of [
      'p7_earned_points',
      'p7_adjustment_entries',
      'p7_month_snapshots',
    ]) {
      const [security] = await db`
        select relrowsecurity, relforcerowsecurity
        from pg_class where oid=${`public.${table}`}::regclass`;
      expect(security, table).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      const policies = await db`
        select * from pg_policies where schemaname='public' and tablename=${table}`;
      expect(policies, table).toHaveLength(0);
      for (const role of ['anon', 'authenticated', 'service_role'])
        for (const privilege of [
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
        ]) {
          const [grant] = await db`
            select has_table_privilege(${role}, ${`public.${table}`}, ${privilege}) as allowed`;
          expect(grant!.allowed, `${role} ${privilege} ${table}`).toBe(false);
        }
    }
    const [clientId] = await db`
      select exists(select 1 from information_schema.columns where table_schema='public'
        and table_name='p7_earned_points' and column_name='client_id') as present`;
    expect(clientId!.present).toBe(false);
    const clientForeignKeys = await db`
      select c.conname from pg_constraint c
      where c.conrelid='public.p7_earned_points'::regclass and c.contype='f'
        and c.confrelid in ('public.clients'::regclass, 'public.subscriptions'::regclass,
          'public.productivity_units'::regclass, 'public.subscription_activations'::regclass)`;
    expect(clientForeignKeys).toHaveLength(0);
    const [sourceKeyUnique] = await db`select exists (
      select 1 from pg_indexes where schemaname='public'
        and tablename='p7_earned_points'
        and indexdef like '%UNIQUE% (workspace_id, source_key)%'
    ) as present`;
    expect(sourceKeyUnique?.present).toBe(true);
    const [adjustmentClientId] = await db`
      select exists(select 1 from information_schema.columns
        where table_schema='public' and table_name='p7_adjustment_entries' and column_name='client_id') as present`;
    expect(adjustmentClientId?.present).toBe(false);
  });

  it('catalogs manual point reason, actor and immutable lineage columns', async () => {
    const columns = await db`
      select column_name,data_type,is_nullable
      from information_schema.columns
      where table_schema='public' and table_name='p7_adjustment_entries'
        and column_name in ('reason_code','reason','actor_user_id','operation',
          'idempotency_key','original_entry_id','original_entry_kind')
      order by column_name`;
    expect(columns).toEqual([
      { column_name: 'actor_user_id', data_type: 'uuid', is_nullable: 'YES' },
      { column_name: 'idempotency_key', data_type: 'uuid', is_nullable: 'YES' },
      { column_name: 'operation', data_type: 'text', is_nullable: 'YES' },
      {
        column_name: 'original_entry_id',
        data_type: 'uuid',
        is_nullable: 'YES',
      },
      {
        column_name: 'original_entry_kind',
        data_type: 'text',
        is_nullable: 'YES',
      },
      { column_name: 'reason', data_type: 'text', is_nullable: 'YES' },
      { column_name: 'reason_code', data_type: 'text', is_nullable: 'YES' },
    ]);
    const constraints = await db`
      select conname,pg_get_constraintdef(oid) as definition
      from pg_constraint
      where conrelid='public.p7_adjustment_entries'::regclass
        and conname in ('p7_adjustment_entries_reason_check',
          'p7_adjustment_entries_reason_presence_check',
          'p7_adjustment_entries_operation_check',
          'p7_adjustment_entries_original_entry_kind_check',
          'p7_adjustment_entries_manual_lineage_check',
          'p7_adjustment_entries_manual_actor_check')
      order by conname`;
    expect(constraints).toHaveLength(6);
    const [idempotencyIndex] = await db`select exists (
      select 1 from pg_indexes where schemaname='public'
        and tablename='p7_adjustment_entries'
        and indexname='p7_adjustment_entries_manual_idempotency_idx'
        and indexdef like '%UNIQUE% (workspace_id, idempotency_key)%'
    ) as present`;
    expect(idempotencyIndex?.present).toBe(true);
    const reasonDefinition = constraints.find((row) =>
      row.conname.endsWith('reason_check'),
    )?.definition;
    expect(reasonDefinition).toContain('length(reason) >= 1');
    expect(reasonDefinition).toContain('length(reason) <= 500');
    expect(
      constraints.find((row) => row.conname.endsWith('operation_check'))
        ?.definition,
    ).toContain("'reattribute'");
    const [actorFk] = await db`
      select confrelid::regclass::text as target
      from pg_constraint
      where conrelid='public.p7_adjustment_entries'::regclass and contype='f'
        and conkey=ARRAY[(select attnum from pg_attribute
          where attrelid='public.p7_adjustment_entries'::regclass and attname='actor_user_id')]::smallint[]`;
    expect(actorFk?.target).toBe('auth.users');
  });

  it('hardens the two PO manual point RPCs', async () => {
    for (const signature of [
      'public.p7_post_point_adjustment(uuid,uuid,text,text,date,text,uuid,text,uuid)',
      'public.p7_reattribute_point_entry(uuid,text,uuid,uuid,text,uuid)',
    ]) {
      const [fn] = await db`
        select p.prosecdef,p.proconfig,pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
          has_function_privilege('anon',p.oid,'EXECUTE') as anon,
          has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
        from pg_proc p where p.oid=${signature}::regprocedure`;
      expect(fn, signature).toMatchObject({
        prosecdef: true,
        owner: 'postgres',
        authenticated: true,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig).toContain('search_path=""');
    }
  });
});

describe('P7 T022/T023 Sales refund security catalog', () => {
  const tables = [
    'public.p7_refund_fault_reviews',
    'public.p7_refund_fault_review_resolutions',
  ];
  const functions = [
    'public.p7_list_open_refund_fault_reviews(uuid)',
    'public.p7_resolve_refund_fault_review(jsonb)',
  ];

  it('forces RLS, denies direct access, and restricts review rows to the purge path', async () => {
    for (const relation of tables) {
      const [table] = await db`
        select relrowsecurity,relforcerowsecurity from pg_class where oid=${relation}::regclass`;
      expect(table, relation).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      const policies =
        await db`select * from pg_policies where schemaname='public'
        and tablename=${relation.slice('public.'.length)}`;
      expect(policies, relation).toHaveLength(0);
      for (const role of ['anon', 'authenticated', 'service_role'])
        for (const privilege of [
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
        ]) {
          const [grant] =
            await db`select has_table_privilege(${role},${relation},${privilege}) as allowed`;
          expect(grant?.allowed, `${role} ${privilege} ${relation}`).toBe(
            false,
          );
        }
      const [allowlist] = await db`select can_delete,can_update,traverse
        from app_private.retention_purge_allowlist where table_oid=${relation}::regclass`;
      expect(allowlist, relation).toEqual({
        can_delete: true,
        can_update: false,
        traverse: true,
      });
    }
    const [reviewPii] =
      await db`select exists(select 1 from information_schema.columns
      where table_schema='public' and table_name='p7_refund_fault_reviews'
        and column_name in ('name','email','phone','telegram_username')) as present`;
    expect(reviewPii?.present).toBe(false);
    const [route] = await db`select count(*)::int as count from pg_trigger t
      where t.tgrelid='public.p7_adjustment_entries'::regclass
        and t.tgname='p7_adjustment_route_before_insert'
        and t.tgfoid='app_private.p7_route_closed_period()'::regprocedure`;
    expect(route?.count).toBe(1);
  });

  it('grants only the two PO RPCs and protects the shared retention extension', async () => {
    for (const signature of functions) {
      const [fn] =
        await db`select p.prosecdef,p.proconfig,pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
        from pg_proc p where p.oid=${signature}::regprocedure`;
      expect(fn, signature).toMatchObject({
        prosecdef: true,
        owner: 'postgres',
        authenticated: true,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig).toContain('search_path=""');
    }
    const [guard] = await db`select p.prosecdef,p.proconfig,
      has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
      has_function_privilege('anon',p.oid,'EXECUTE') as anon,
      has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
      from pg_proc p where p.oid='app_private.p7_retention_has_open_dispute(uuid,uuid)'::regprocedure`;
    expect(guard).toMatchObject({
      prosecdef: false,
      authenticated: false,
      anon: false,
      service_role: false,
    });
    expect(guard?.proconfig).toContain('search_path=""');
  });

  it('locks the period helper and restricts finalization to authenticated callers', async () => {
    const [finalizer] = await db`
      select p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_proc p where p.oid='public.p7_finalize_month(uuid,date)'::regprocedure`;
    expect(finalizer).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: true,
      anon: false,
      service_role: false,
    });
    expect(finalizer!.proconfig).toContain('search_path=""');

    const [reporter] = await db`
      select p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_proc p where p.oid='public.p7_workforce_report(uuid,date)'::regprocedure`;
    expect(reporter).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: true,
      anon: false,
      service_role: false,
    });
    expect(reporter!.proconfig).toContain('search_path=""');
  });

  it('limits the check-in delay evaluator to the explicitly checked operator role', async () => {
    const [evaluator] = await db`
      select p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role,
        pg_catalog.pg_get_functiondef(p.oid) as definition
      from pg_proc p
      where p.oid='public.run_p7_checkin_delay_evaluator(uuid)'::regprocedure`;
    expect(evaluator).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: false,
      service_role: true,
    });
    expect(evaluator!.proconfig).toContain('search_path=""');
    expect(evaluator!.definition.toLowerCase()).toContain(
      "auth.role() is distinct from 'service_role'",
    );
    const [penalty] = await db`
      select pg_catalog.pg_get_functiondef(
        'app_private.p7_record_checkin_delay_penalty(uuid,uuid)'::regprocedure) as definition`;
    const source = penalty!.definition.toLowerCase();
    expect(source.indexOf('for update of s')).toBeGreaterThanOrEqual(0);
    expect(source.indexOf('for update of s')).toBeLessThan(
      source.indexOf('f11.responsible_trainer.workspace:'),
    );
    expect(source.indexOf('f11.responsible_trainer.workspace:')).toBeLessThan(
      source.indexOf('app_private.p7_lock_period'),
    );
    const clientForeignKeys = await db`
      select c.conname from pg_constraint c
      where c.conrelid='public.p7_adjustment_entries'::regclass and c.contype='f'
        and c.confrelid='public.clients'::regclass`;
    expect(clientForeignKeys).toHaveLength(0);
  });

  it('restricts Sales monthly projection RPC to authenticated callers with search_path=""', async () => {
    const [proc] = await db`
      select p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_proc p where p.oid='public.p7_get_sales_monthly_total(uuid,date,uuid)'::regprocedure`;
    expect(proc).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: true,
      anon: false,
      service_role: false,
    });
    expect(proc!.proconfig).toContain('search_path=""');

    const legacyAlias = await db`
      select p.oid
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'get_sales_monthly_total'
        and p.pronargs = 3`;
    expect(legacyAlias).toHaveLength(0);
  });
});

describe('F13 T044a Sales productivity catalog', () => {
  it('forces RLS, grants no direct access, and installs immutable-award guards', async () => {
    const [table] = await db`select relrowsecurity, relforcerowsecurity
      from pg_class where oid='public.sales_productivity_units'::regclass`;
    expect(table).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    const policies = await db`select * from pg_policies
      where schemaname='public' and tablename='sales_productivity_units'`;
    expect(policies).toHaveLength(0);
    for (const role of ['anon', 'authenticated', 'service_role'])
      for (const privilege of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
        'REFERENCES',
        'TRIGGER',
      ]) {
        const [grant] = await db`select has_table_privilege(${role},
          'public.sales_productivity_units', ${privilege}) as allowed`;
        expect(grant!.allowed, `${role} ${privilege}`).toBe(false);
      }
    const triggers = await db`select tgname, tgtype::int as type, p.proname
      from pg_trigger t join pg_proc p on p.oid=t.tgfoid
      where tgrelid='public.sales_productivity_units'::regclass and not tgisinternal order by tgname`;
    expect(triggers).toEqual([
      {
        tgname: 'p7_earn_sales_productivity_unit_after_insert',
        type: 5,
        proname: 'p7_earn_sales_productivity_unit',
      },
      {
        tgname: 'sales_productivity_units_immutable',
        type: 31,
        proname: 'f13_guard_sales_productivity_unit',
      },
      {
        tgname: 'sales_productivity_units_no_truncate',
        type: 34,
        proname: 'f13_guard_sales_productivity_unit',
      },
    ]);
    const salesGuard = await db`select pg_get_functiondef(
      'app_private.f13_guard_sales_productivity_unit()'::regprocedure) as definition`;
    expect(salesGuard[0]!.definition).toContain(
      'retention_purge_context_allows',
    );
    const issuerTriggers =
      await db`select tgname, tgtype::int as type, p.proname
      from pg_trigger t join pg_proc p on p.oid=t.tgfoid
      where tgrelid='public.registration_links'::regclass and tgname='registration_links_insert_guard'`;
    expect(issuerTriggers).toEqual([
      {
        tgname: 'registration_links_insert_guard',
        type: 7,
        proname: 'guard_registration_link_insert',
      },
    ]);
    const [award] = await db`select p.prosecdef, p.proconfig,
        pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_proc p where p.oid='app_private.f13_award_sales_productivity_unit()'::regprocedure`;
    expect(award).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: false,
      anon: false,
      service_role: false,
    });
    expect(award?.proconfig).toContain('search_path=""');
    const [p7Award] = await db`select p.prosecdef, p.proconfig,
        pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role,
        pg_get_functiondef(p.oid) as definition
      from pg_proc p where p.oid='app_private.p7_earn_sales_productivity_unit()'::regprocedure`;
    expect(p7Award).toMatchObject({
      prosecdef: false,
      owner: 'postgres',
      authenticated: false,
      anon: false,
      service_role: false,
    });
    expect(p7Award?.proconfig).toContain('search_path=""');
    expect(p7Award?.definition).toContain(
      "l.created_by_role_snapshot = 'sales'::public.staff_role",
    );
    expect(p7Award?.definition).toContain('app_private.p7_lock_period');
  });
});

describe('P7 T020 Sales funnel RPC catalog', () => {
  it('is a hardened authenticated RPC with a leading platform-owner guard', async () => {
    const [funnel] = await db`select p.prosecdef, p.proconfig,
        pg_catalog.pg_get_userbyid(p.proowner) as owner,
        pg_catalog.pg_get_function_result(p.oid) as result_shape,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role,
        pg_catalog.pg_get_functiondef(p.oid) as definition
      from pg_proc p where p.oid='public.get_sales_funnel(uuid,date)'::regprocedure`;
    expect(funnel).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: true,
      anon: false,
      service_role: false,
    });
    expect(funnel?.proconfig).toContain('search_path=""');
    expect(funnel?.result_shape).toContain('first_payment_count bigint');
    expect(funnel?.result_shape).toContain('acquisition_points text');
    expect(funnel?.result_shape).toContain('refund_reversal_points text');
    expect(funnel?.result_shape).toContain('point_deduction_count bigint');
    expect(funnel?.result_shape).toContain('point_deduction_points text');
    expect(funnel?.result_shape).toContain('po_adjustment_count bigint');
    expect(funnel?.result_shape).toContain('po_adjustment_points text');
    expect(funnel?.definition).toContain('a.reason is null');
    expect(funnel?.definition).toContain('a.reason is not null');
    expect(funnel?.definition).toContain('sales_acquisition_refund');
    expect(
      funnel?.definition.indexOf('app_private.is_platform_owner'),
    ).toBeLessThan(
      funnel?.definition.indexOf('public.registration_links') ?? -1,
    );
    expect(funnel?.definition).not.toMatch(
      /email|phone|client_name|token_hash/i,
    );
  });
});

describe('F11 responsible-Trainer assignment catalog', () => {
  it('forces RLS, exposes only scoped reads, and grants no table writes', async () => {
    const [table] = await db`select relrowsecurity, relforcerowsecurity
      from pg_class where oid='public.client_trainer_assignments'::regclass`;
    expect(table).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    const policies = await db`select policyname,cmd,roles from pg_policies
      where schemaname='public' and tablename='client_trainer_assignments'`;
    expect(policies).toEqual([
      {
        policyname: 'client_trainer_assignments_select_workspace_owner',
        cmd: 'SELECT',
        roles: ['authenticated'],
      },
    ]);
    for (const role of ['anon', 'authenticated', 'service_role'])
      for (const privilege of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
      ]) {
        const [grant] = await db`select has_table_privilege(${role},
          'public.client_trainer_assignments', ${privilege}) as allowed`;
        expect(grant!.allowed, `${role} ${privilege}`).toBe(
          role === 'authenticated' && privilege === 'SELECT',
        );
      }
  });

  it('hardens every private function and grants only the authenticated public RPCs', async () => {
    const privateFunctions = [
      'app_private.guard_client_trainer_assignment()',
      'app_private.guard_client_trainer_assignment_truncate()',
      'app_private.current_assigned_trainer(uuid,uuid)',
      'app_private.end_client_trainer_assignments(uuid,uuid,uuid)',
      'app_private.end_assignments_on_membership_revocation()',
      'app_private.end_assignments_on_trainer_role_change()',
    ];
    for (const name of privateFunctions) {
      const [fn] = await db`select prosecdef,proconfig,
        pg_catalog.pg_get_userbyid(proowner) as owner from pg_proc where oid=${name}::regprocedure`;
      expect(fn).toMatchObject({ prosecdef: true, owner: 'postgres' });
      expect(fn!.proconfig).toContain('search_path=""');
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [grant] =
          await db`select has_function_privilege(${role},${name},'EXECUTE') as allowed`;
        expect(grant!.allowed).toBe(false);
      }
    }
    for (const name of [
      'public.assign_client_responsible_trainer(uuid,uuid,uuid)',
      'public.client_responsible_trainer(uuid,uuid)',
      'public.unassigned_clients(uuid)',
      'public.find_client_by_code(uuid,text)',
    ]) {
      const [fn] = await db`select prosecdef,proconfig,
        pg_catalog.pg_get_userbyid(proowner) as owner from pg_proc where oid=${name}::regprocedure`;
      expect(fn).toMatchObject({ prosecdef: true, owner: 'postgres' });
      expect(fn!.proconfig).toContain('search_path=""');
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [grant] =
          await db`select has_function_privilege(${role},${name},'EXECUTE') as allowed`;
        expect(grant!.allowed).toBe(role === 'authenticated');
      }
    }
  });
});

describe('F19 T022 override catalog', () => {
  it('forces RLS on the private receipt and hardens the authorized RPC', async () => {
    const [table] = await db`select relrowsecurity, relforcerowsecurity
      from pg_class where oid='app_private.f19_override_operations'::regclass`;
    expect(table).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    const [fn] = await db`select p.prosecdef, p.proconfig,
        pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
      from pg_catalog.pg_proc p
      where p.oid='public.override_activate_subscription(uuid,uuid,uuid,uuid)'::regprocedure`;
    expect(fn).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: true,
      anon: false,
      service_role: false,
    });
    expect(fn?.proconfig).toContain('search_path=""');
    for (const role of ['anon', 'authenticated', 'service_role'])
      for (const privilege of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
      ]) {
        const [grant] = await db`select has_table_privilege(${role},
          'app_private.f19_override_operations',${privilege}) as allowed`;
        expect(grant!.allowed).toBe(false);
      }
  });
});

describe('F17 T013/T016/T017 workout templates catalog', () => {
  it('forces RLS, revokes direct DML, protects provenance columns, and hardens guards', async () => {
    const tables = [
      'public.workout_global_templates',
      'public.workout_global_template_versions',
      'public.workout_workspace_templates',
      'public.workout_workspace_template_versions',
    ];
    for (const rel of tables) {
      const [row] = await db`select relrowsecurity, relforcerowsecurity
        from pg_class where oid = ${rel}::regclass`;
      expect(row, rel).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      for (const role of ['anon', 'service_role']) {
        const [sel] =
          await db`select has_table_privilege(${role}, ${rel}, 'SELECT') as allowed`;
        expect(sel!.allowed, `${role} SELECT ${rel}`).toBe(false);
      }
      for (const role of ['anon', 'authenticated', 'service_role']) {
        for (const priv of [
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
        ]) {
          const [grant] =
            await db`select has_table_privilege(${role}, ${rel}, ${priv}) as allowed`;
          expect(grant!.allowed, `${role} ${priv} ${rel}`).toBe(false);
        }
      }
    }

    for (const col of [
      'origin_global_template_id',
      'origin_global_template_version',
      'origin_assignment_id',
    ]) {
      const [grant] = await db`select has_column_privilege(
        'authenticated', 'public.workout_workspace_templates', ${col}, 'SELECT'
      ) as allowed`;
      expect(grant!.allowed, `authenticated SELECT ${col}`).toBe(false);
    }

    const fns = [
      'app_private.f17_reject_template_version_mutation()',
      'app_private.f17_reject_template_identity_delete()',
      'app_private.f17_guard_template_identity_update()',
      'app_private.f17_workout_template_unresolved_refs(jsonb,uuid)',
      'app_private.f17_remap_workout_template_ids(jsonb)',
    ];
    for (const sig of fns) {
      const [fn] = await db`select p.proconfig,
          pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
        from pg_catalog.pg_proc p
        where p.oid = ${sig}::regprocedure`;
      expect(fn, sig).toMatchObject({
        owner: 'postgres',
        authenticated: false,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig, sig).toContain('search_path=""');
    }
  });
});

describe('F17 T014 assignment ledgers and distribution state catalog', () => {
  it('forces RLS, revokes direct DML, and hardens assignment guards', async () => {
    const tables = [
      'public.workout_template_distribution_state',
      'public.workout_template_assignment_runs',
      'public.workout_template_assignment_items',
      'public.workout_template_assignment_copies',
    ];
    for (const rel of tables) {
      const [row] = await db`select relrowsecurity, relforcerowsecurity
        from pg_class where oid = ${rel}::regclass`;
      expect(row, rel).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      for (const role of ['anon', 'service_role']) {
        const [sel] =
          await db`select has_table_privilege(${role}, ${rel}, 'SELECT') as allowed`;
        expect(sel!.allowed, `${role} SELECT ${rel}`).toBe(false);
      }
      for (const role of ['anon', 'authenticated', 'service_role']) {
        for (const priv of [
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
        ]) {
          const [grant] =
            await db`select has_table_privilege(${role}, ${rel}, ${priv}) as allowed`;
          expect(grant!.allowed, `${role} ${priv} ${rel}`).toBe(false);
        }
      }
    }

    const fns = [
      'app_private.f17_reject_assignment_ledger_mutation()',
      'app_private.f17_guard_distribution_state_update()',
    ];
    for (const sig of fns) {
      const [fn] = await db`select p.proconfig,
          pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
        from pg_catalog.pg_proc p
        where p.oid = ${sig}::regprocedure`;
      expect(fn, sig).toMatchObject({
        owner: 'postgres',
        authenticated: false,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig, sig).toContain('search_path=""');
    }
  });
});

describe('F17 T031 / T047 workout operation keys and RPC catalog', () => {
  it('forces RLS, revokes direct DML on operation keys, and verifies narrow RPC execution', async () => {
    const rel = 'app_private.f17_workout_operation_keys';
    const [row] = await db`select relrowsecurity, relforcerowsecurity
      from pg_class where oid = ${rel}::regclass`;
    expect(row, rel).toEqual({
      relrowsecurity: true,
      relforcerowsecurity: true,
    });
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const priv of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
        'REFERENCES',
        'TRIGGER',
      ]) {
        const [grant] =
          await db`select has_table_privilege(${role}, ${rel}, ${priv}) as allowed`;
        expect(grant!.allowed, `${role} ${priv} ${rel}`).toBe(false);
      }
    }

    const fns = [
      'public.f17_add_workout_exercise(uuid,uuid,text,uuid,bigint,uuid,uuid)',
      'public.f17_resolve_workout_exercise_muscles(uuid,jsonb)',
    ];
    for (const sig of fns) {
      const [fn] = await db`select p.proconfig,
          pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
        from pg_catalog.pg_proc p
        where p.oid = ${sig}::regprocedure`;
      expect(fn, sig).toMatchObject({
        owner: 'postgres',
        authenticated: true,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig, sig).toContain('search_path=""');
    }
  });
});

describe('F11 T048 account deletion catalog', () => {
  it('locks app_private.account_deletion_intents and enforces narrow worker and PO RPC grants', async () => {
    const rel = 'app_private.account_deletion_intents';
    const [row] = await db`select relrowsecurity, relforcerowsecurity
      from pg_class where oid = ${rel}::regclass`;
    expect(row, rel).toEqual({
      relrowsecurity: true,
      relforcerowsecurity: true,
    });
    const policies = await db`select policyname from pg_policies
      where schemaname = 'app_private' and tablename = 'account_deletion_intents'`;
    expect(policies).toEqual([]);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const priv of [
        'SELECT',
        'INSERT',
        'UPDATE',
        'DELETE',
        'TRUNCATE',
        'REFERENCES',
        'TRIGGER',
      ]) {
        const [grant] =
          await db`select has_table_privilege(${role}, ${rel}, ${priv}) as allowed`;
        expect(grant!.allowed, `${role} ${priv} ${rel}`).toBe(false);
      }
    }

    const [financialFk] = await db`
      select c.conname, c.confdeltype, c.convalidated,
        c.confrelid = 'public.audit_events'::regclass as references_audit_events,
        pg_catalog.pg_get_constraintdef(c.oid) as definition
      from pg_catalog.pg_constraint c
      where c.conrelid = 'app_private.account_deletion_intents'::regclass
        and c.conname = 'account_deletion_intents_financial_confirmation_audit_fk'
    `;
    expect(financialFk).toMatchObject({
      conname: 'account_deletion_intents_financial_confirmation_audit_fk',
      confdeltype: 'r',
      convalidated: true,
      references_audit_events: true,
    });
    expect(financialFk?.definition).toContain('REFERENCES audit_events(id)');

    const poFns = [
      'public.record_deletion_financial_confirmation(uuid,uuid,text,text)',
      'public.request_account_deletion(uuid,jsonb,bigint)',
    ];
    for (const sig of poFns) {
      const [fn] = await db`select p.prosecdef, p.proconfig,
          pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
        from pg_catalog.pg_proc p
        where p.oid = ${sig}::regprocedure`;
      expect(fn, sig).toMatchObject({
        prosecdef: true,
        owner: 'postgres',
        authenticated: true,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig, sig).toContain('search_path=""');
    }

    const workerFns = [
      'public.claim_account_deletion_intents(integer)',
      'public.advance_deletion_step_a(uuid,uuid)',
      'public.execute_deletion_step_b(uuid,uuid)',
      'public.begin_deletion_step_c(uuid,uuid)',
      'public.execute_deletion_step_d(uuid,uuid)',
      'public.retry_account_deletion_intent(uuid,uuid,integer,timestamptz,text)',
    ];
    for (const sig of workerFns) {
      const [fn] = await db`select p.prosecdef, p.proconfig,
          pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
        from pg_catalog.pg_proc p
        where p.oid = ${sig}::regprocedure`;
      expect(fn, sig).toMatchObject({
        prosecdef: true,
        owner: 'postgres',
        authenticated: false,
        anon: false,
        service_role: true,
      });
      expect(fn?.proconfig, sig).toContain('search_path=""');
    }
  });
});

// T078 (FR-035/SC-025): tier display-name tables are RPC-only, with no API
// table grants, immutable identity columns and no authorized delete path.
describe('package tier name security catalog (T078)', () => {
  it.each(['package_tier_names', 'package_tier_name_overrides'])(
    '%s forces RLS with no policies, no API grants and identity guards',
    async (table) => {
      const relation = `public.${table}`;
      const [row] =
        await db`select relrowsecurity,relforcerowsecurity from pg_class where oid=${relation}::regclass`;
      expect(row).toMatchObject({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      const policies =
        await db`select policyname from pg_policies where schemaname='public' and tablename=${table}`;
      expect(policies).toEqual([]);
      for (const role of ['anon', 'authenticated', 'service_role'])
        for (const privilege of [
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
        ]) {
          const [grant] =
            await db`select has_table_privilege(${role},${relation},${privilege}) as allowed`;
          expect(grant?.allowed).toBe(false);
        }
      const triggers =
        await db`select tgname,tgtype::int as type,tgenabled from pg_trigger where tgrelid=${relation}::regclass and not tgisinternal order by tgname`;
      expect(triggers).toEqual(
        [
          { tgname: `${table}_guard`, type: 19, tgenabled: 'O' },
          { tgname: `${table}_no_delete`, type: 11, tgenabled: 'O' },
          { tgname: `${table}_no_truncate`, type: 34, tgenabled: 'O' },
        ].sort((a, b) => a.tgname.localeCompare(b.tgname)),
      );
    },
  );
  it('hardens the T078 tier-name RPCs and private guards', async () => {
    for (const name of [
      'public.set_package_tier_name(smallint,text,text)',
      'public.set_package_tier_name_override(uuid,smallint,text,text)',
      'public.get_package_tier_names(uuid)',
      'app_private.guard_package_tier_name_update()',
      'app_private.guard_package_tier_name_override_update()',
    ]) {
      const [fn] =
        await db`select prosecdef,proconfig,provolatile,pg_get_userbyid(proowner) as owner from pg_proc where oid=${name}::regprocedure`;
      expect(fn).toMatchObject({ prosecdef: true, owner: 'postgres' });
      expect(fn?.proconfig).toContain('search_path=""');
      expect(fn?.provolatile).toBe(
        name.includes('get_package_tier_names') ? 's' : 'v',
      );
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [grant] =
          await db`select has_function_privilege(${role},${name},'EXECUTE') as allowed`;
        expect(grant?.allowed).toBe(
          role === 'authenticated' && name.startsWith('public.'),
        );
      }
    }
    expect(
      (
        await db`select column_name from information_schema.columns where table_schema='public' and table_name='package_tier_names' order by ordinal_position`
      ).map((column) => column.column_name),
    ).toEqual(['tier_rank', 'locale', 'name', 'updated_by', 'updated_at']);
    expect(
      (
        await db`select column_name from information_schema.columns where table_schema='public' and table_name='package_tier_name_overrides' order by ordinal_position`
      ).map((column) => column.column_name),
    ).toEqual([
      'workspace_id',
      'tier_rank',
      'locale',
      'name',
      'updated_by',
      'updated_at',
    ]);
  });
  it('hardens the P7 workforce monthly quality and reminder tables and RPCs', async () => {
    for (const table of [
      'p7_monthly_quality_revisions',
      'p7_trainer_quality_settings',
      'p7_monthly_reminder_outbox',
    ]) {
      const relation = `public.${table}`;
      const [classRow] =
        await db`select relrowsecurity, relforcerowsecurity from pg_class where oid = ${relation}::regclass`;
      expect(classRow).toMatchObject({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [readGrant] =
          await db`select has_table_privilege(${role}, ${relation}, 'SELECT') as allowed`;
        expect(readGrant?.allowed).toBe(
          table === 'p7_monthly_reminder_outbox' && role === 'authenticated',
        );
        for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
          const [grant] =
            await db`select has_table_privilege(${role}, ${relation}, ${privilege}) as allowed`;
          expect(grant?.allowed).toBe(false);
        }
      }
    }

    const triggers =
      await db`select tgname, tgtype::int as type, tgenabled from pg_trigger where tgrelid = 'public.p7_monthly_quality_revisions'::regclass and not tgisinternal order by tgname`;
    expect(triggers).toEqual(
      [
        {
          tgname: 'p7_monthly_quality_revisions_no_delete',
          type: 11,
          tgenabled: 'O',
        },
        {
          tgname: 'p7_monthly_quality_revisions_no_truncate',
          type: 34,
          tgenabled: 'O',
        },
        {
          tgname: 'p7_monthly_quality_revisions_no_update',
          type: 19,
          tgenabled: 'O',
        },
        // A month whose points are in a paid salary takes no new results.
        {
          tgname: 'p7_monthly_quality_revisions_paid_month',
          type: 7,
          tgenabled: 'O',
        },
      ].sort((a, b) => a.tgname.localeCompare(b.tgname)),
    );

    const settingsTriggers =
      await db`select tgname, tgtype::int as type, tgenabled from pg_trigger where tgrelid = 'public.p7_trainer_quality_settings'::regclass and not tgisinternal order by tgname`;
    expect(settingsTriggers).toEqual(
      [
        {
          tgname: 'p7_trainer_quality_settings_no_delete',
          type: 11,
          tgenabled: 'O',
        },
        {
          tgname: 'p7_trainer_quality_settings_no_truncate',
          type: 34,
          tgenabled: 'O',
        },
        {
          tgname: 'p7_trainer_quality_settings_no_update',
          type: 19,
          tgenabled: 'O',
        },
      ].sort((a, b) => a.tgname.localeCompare(b.tgname)),
    );

    for (const name of [
      'public.record_monthly_quality(uuid,uuid,text,text,integer,integer,numeric,numeric,text,integer)',
      'public.set_trainer_quality_settings(uuid,uuid,text,numeric,numeric,text,integer)',
      'public.get_trainer_quality_settings(uuid,uuid)',
      'public.get_monthly_quality_revisions(uuid,text,uuid,text)',
      'public.get_monthly_quality_effective(uuid,text,uuid,text)',
      'app_private.guard_p7_quality_revisions_immutable()',
      'app_private.p7_require_quality_actor(uuid,uuid,boolean)',
      'app_private.p7_require_quality_trainer(uuid,uuid,boolean)',
      'app_private.enqueue_monthly_reminder(uuid,text,timestamptz)',
      'app_private.p7_monthly_reminders_run(text)',
    ]) {
      const [fn] =
        await db`select prosecdef, proconfig, pg_get_userbyid(proowner) as owner from pg_proc where oid = ${name}::regprocedure`;
      expect(fn).toMatchObject({ prosecdef: true, owner: 'postgres' });
      expect(fn?.proconfig).toContain('search_path=""');
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [grant] =
          await db`select has_function_privilege(${role}, ${name}, 'EXECUTE') as allowed`;
        expect(grant?.allowed).toBe(
          role === 'authenticated' && name.startsWith('public.'),
        );
      }
    }

    const handler = 'public.handle_quality_monthly_reminder(uuid,uuid)';
    const [handlerFn] =
      await db`select prosecdef, proconfig, pg_get_userbyid(proowner) as owner from pg_proc where oid = ${handler}::regprocedure`;
    expect(handlerFn).toMatchObject({ prosecdef: true, owner: 'postgres' });
    expect(handlerFn?.proconfig).toContain('search_path=""');
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const [grant] =
        await db`select has_function_privilege(${role}, ${handler}, 'EXECUTE') as allowed`;
      expect(grant?.allowed).toBe(role === 'service_role');
    }

    const decimalColumns =
      await db`select column_name, data_type from information_schema.columns where table_schema='public' and table_name='p7_monthly_quality_effective' and column_name in ('positive_weight','negative_weight','net_points') order by column_name`;
    expect(decimalColumns).toEqual([
      { column_name: 'negative_weight', data_type: 'text' },
      { column_name: 'net_points', data_type: 'text' },
      { column_name: 'positive_weight', data_type: 'text' },
    ]);
    const [view] =
      await db`select reloptions from pg_class where oid='public.p7_monthly_quality_effective'::regclass`;
    expect(view?.reloptions ?? []).not.toContain('security_invoker=true');
    const [projection] =
      await db`select pg_get_viewdef('public.p7_monthly_quality_effective'::regclass, true) as body`;
    expect(projection?.body).toContain('is_platform_owner');
    expect(projection?.body).toContain('has_workspace_access');
  });
});

describe('P7 T017/T026/T027 payroll security catalog', () => {
  const tables = [
    'public.p7_salary_revisions',
    'public.p7_monetary_payroll_inputs',
    'public.p7_payroll_snapshots',
    'public.p7_payroll_approvals',
    'public.p7_point_values',
  ];
  const publicFunctions = [
    'public.p7_set_point_value(uuid,date,bigint,text,integer,uuid)',
    'public.p7_set_basic_salary(uuid,date,text,bigint,text,integer,uuid)',
    'public.p7_post_monetary_payroll_input(uuid,date,text,bigint,text,uuid,uuid,uuid,text)',
    'public.p7_create_payroll_snapshot(uuid,date,uuid)',
    'public.p7_approve_external_payroll(uuid,date,uuid,integer,bigint,text,uuid)',
  ];

  it('forces RLS, grants no direct table access, and has immutable write guards', async () => {
    for (const relation of tables) {
      const [table] = await db`
        select relrowsecurity, relforcerowsecurity from pg_class where oid = ${relation}::regclass
      `;
      expect(table, relation).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      for (const role of ['anon', 'authenticated', 'service_role']) {
        for (const privilege of [
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
        ]) {
          const [grant] = await db`
            select has_table_privilege(${role}, ${relation}, ${privilege}) as allowed
          `;
          expect(grant?.allowed, `${role} ${privilege} ${relation}`).toBe(
            false,
          );
        }
      }
      const [guards] = await db`
        select count(*)::int as count from pg_trigger
        where tgrelid = ${relation}::regclass and not tgisinternal
          and (tgtype & 28) <> 0
      `;
      expect(guards?.count, relation).toBeGreaterThan(0);
    }
  });

  it('grants authenticated PO RPCs only and keeps the shared role guard private', async () => {
    for (const name of publicFunctions) {
      const [fn] = await db`
        select p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
        from pg_proc p where p.oid = ${name}::regprocedure
      `;
      expect(fn).toMatchObject({
        prosecdef: true,
        owner: 'postgres',
        authenticated: true,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig).toContain('search_path=""');
    }
    const [guard] = await db`
      select p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_proc p where p.oid = 'app_private.p7_require_platform_owner()'::regprocedure
    `;
    expect(guard).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: false,
      anon: false,
      service_role: false,
    });
    expect(guard?.proconfig).toContain('search_path=""');
    const [employeeGuard] = await db`
      select p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_proc p where p.oid = 'app_private.p7_require_payroll_employee(uuid)'::regprocedure
    `;
    expect(employeeGuard).toMatchObject({
      prosecdef: false,
      owner: 'postgres',
      authenticated: false,
      anon: false,
      service_role: false,
    });
    expect(employeeGuard?.proconfig).toContain('search_path=""');
  });

  it('derives staff scope from auth.uid and keeps the own-id guard non-disclosing', async () => {
    const [fn] = await db`
      select pg_catalog.pg_get_functiondef(
        'public.p7_get_own_compensation(uuid,date)'::regprocedure
      ) as definition
    `;
    expect(fn?.definition).toMatch(
      /p_employee_id\s+is distinct from\s+auth\.uid\(\)/i,
    );
    expect(fn?.definition).toMatch(
      /raise exception 'not_permitted' using errcode = '42501'/i,
    );
    expect(fn?.definition).not.toMatch(
      /p7_earned_points|p7_adjustment_entries|penalt/i,
    );
    const [privilege] = await db`
      select p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
      from pg_proc p where p.oid = 'public.p7_get_own_compensation(uuid,date)'::regprocedure
    `;
    expect(privilege).toMatchObject({
      prosecdef: true,
      owner: 'postgres',
      authenticated: true,
      anon: false,
      service_role: false,
    });
    expect(privilege?.proconfig).toContain('search_path=""');
  });
});

describe('P7 T033 strike security catalog', () => {
  const tables = [
    'public.workforce_strike_events',
    'public.workforce_strike_corrections',
  ];
  const publicFunctions = [
    'public.get_workforce_strikes(uuid,uuid)',
    'public.get_workforce_strike_correction_history(uuid,uuid)',
    'public.correct_workforce_strike(uuid,uuid,text,uuid,text,uuid)',
  ];
  const reasonCodes = [
    'client_caused_delay',
    'system_issue',
    'wrong_trainer',
    'duplicate',
    'po_exception',
  ];

  it('forces RLS, denies direct table access, and prevents strike-history mutation', async () => {
    for (const relation of tables) {
      const [table] = await db`
        select relrowsecurity,relforcerowsecurity from pg_class where oid=${relation}::regclass
      `;
      expect(table, relation).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      for (const role of ['anon', 'authenticated', 'service_role']) {
        for (const privilege of [
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
        ]) {
          const [grant] = await db`
            select has_table_privilege(${role},${relation},${privilege}) as allowed
          `;
          expect(grant?.allowed, `${role} ${privilege} ${relation}`).toBe(
            false,
          );
        }
      }
      const [trigger] = await db`
        select
          count(*) filter (where (tgtype & 16)<>0)::int as update_guards,
          count(*) filter (where (tgtype & 8)<>0)::int as delete_guards,
          count(*) filter (where (tgtype & 32)<>0)::int as truncate_guards
        from pg_trigger
        where tgrelid=${relation}::regclass and not tgisinternal
      `;
      expect(trigger, relation).toEqual({
        update_guards: 1,
        delete_guards: 1,
        truncate_guards: 1,
      });
    }
  });

  it('exposes only authenticated RPCs with SECURITY DEFINER and an empty search path', async () => {
    for (const signature of publicFunctions) {
      const [fn] = await db`
        select p.prosecdef,p.proconfig,pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
          has_function_privilege('anon',p.oid,'EXECUTE') as anon,
          has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
        from pg_proc p where p.oid=${signature}::regprocedure
      `;
      expect(fn).toMatchObject({
        prosecdef: true,
        owner: 'postgres',
        authenticated: true,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig).toContain('search_path=""');
    }
  });

  it('keeps strike correction reasons as exact checked codes with no free-text column', async () => {
    const columns = await db`
      select column_name,data_type
      from information_schema.columns
      where table_schema='public' and table_name='workforce_strike_corrections'
      order by ordinal_position
    `;
    expect(
      columns.find((column) => column.column_name === 'reason'),
    ).toBeUndefined();
    expect(
      columns.find((column) => column.column_name === 'reason_code'),
    ).toEqual({
      column_name: 'reason_code',
      data_type: 'text',
    });
    expect(
      columns
        .filter((column) =>
          ['text', 'character varying', 'character'].includes(
            String(column.data_type),
          ),
        )
        .map((column) => column.column_name),
    ).toEqual(['correction_kind', 'reason_code']);
    const [check] = await db`
      select pg_catalog.pg_get_constraintdef(oid) as definition
      from pg_constraint
      where conrelid='public.workforce_strike_corrections'::regclass
        and contype='c'
        and conname='workforce_strike_corrections_reason_code_check'
    `;
    expect(check?.definition).toBeDefined();
    const checkedCodes = Array.from(
      String(check?.definition).matchAll(/'([^']+)'/g),
      (match) => match[1],
    ).sort();
    expect(checkedCodes).toEqual([...reasonCodes].sort());
  });
});

describe('P7 T009 plan-delay security catalog', () => {
  const tables = [
    'public.workforce_plan_delay_events',
    'public.workforce_plan_delay_corrections',
  ];
  const publicFunctions = [
    'public.reattribute_workforce_plan_delay(uuid,uuid,uuid,text,uuid)',
  ];

  it('forces RLS, withholds direct table access, and protects immutable history', async () => {
    for (const relation of tables) {
      const [table] = await db`
        select relrowsecurity,relforcerowsecurity from pg_class where oid=${relation}::regclass
      `;
      expect(table, relation).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
      for (const role of ['anon', 'authenticated', 'service_role']) {
        for (const privilege of [
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
        ]) {
          const [grant] = await db`
            select has_table_privilege(${role},${relation},${privilege}) as allowed
          `;
          expect(grant?.allowed, `${role} ${privilege} ${relation}`).toBe(
            false,
          );
        }
      }
      const [trigger] = await db`
        select count(*)::int as count from pg_trigger
        where tgrelid=${relation}::regclass and not tgisinternal and (tgtype & 28)<>0
      `;
      expect(trigger?.count, relation).toBeGreaterThan(0);
    }

    for (const signature of publicFunctions) {
      const [rpc] = await db`
      select p.prosecdef,p.proconfig,pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
      from pg_proc p where p.oid=${signature}::regprocedure
    `;
      expect(rpc).toMatchObject({
        prosecdef: true,
        owner: 'postgres',
        authenticated: true,
        anon: false,
        service_role: false,
      });
      expect(rpc?.proconfig).toContain('search_path=""');
    }

    const [helper] = await db`
      select p.prosecdef,p.proconfig,pg_catalog.pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
      from pg_proc p where p.proname = any(${p7PlanDelayPrivate})
    `;
    expect(helper).toMatchObject({
      prosecdef: false,
      owner: 'postgres',
      authenticated: false,
      anon: false,
      service_role: false,
    });
    expect(helper?.proconfig).toContain('search_path=""');
  });

  it('stores only one of the fixed reason codes and exposes the renamed RPC argument', async () => {
    const columns = await db`
      select column_name,data_type
      from information_schema.columns
      where table_schema='public' and table_name='workforce_plan_delay_corrections'
    `;
    expect(
      columns.find((column) => column.column_name === 'reason'),
    ).toBeUndefined();
    expect(
      columns.find((column) => column.column_name === 'reason_code'),
    ).toEqual({ column_name: 'reason_code', data_type: 'text' });

    const [check] = await db`
      select pg_catalog.pg_get_constraintdef(oid) as definition
      from pg_constraint
      where conrelid='public.workforce_plan_delay_corrections'::regclass
        and contype='c'
        and conname='workforce_plan_delay_corrections_reason_code_check'
    `;
    expect(check?.definition).toBeDefined();
    expect(
      Array.from(
        String(check?.definition).matchAll(/'([^']+)'/g),
        (match) => match[1],
      ).sort(),
    ).toEqual([
      'client_caused_delay',
      'duplicate',
      'po_exception',
      'system_issue',
      'wrong_trainer',
    ]);

    const [rpc] = await db`
      select p.proargnames
      from pg_proc p
      where p.oid='public.reattribute_workforce_plan_delay(uuid,uuid,uuid,text,uuid)'::regprocedure
    `;
    expect(rpc?.proargnames).toEqual([
      'p_workspace_id',
      'p_event_id',
      'p_target_trainer_user_id',
      'p_reason_code',
      'p_idempotency_key',
    ]);
  });
});

describe('P7 T002/T004 check-in transition security catalog', () => {
  it('forces private RLS, denies direct channels and keeps the F26 delete allowlist narrow', async () => {
    const [table] = await db`
      select c.relrowsecurity,c.relforcerowsecurity,
        has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_select,
        has_table_privilege('service_role',c.oid,'SELECT') as service_role_select
      from pg_catalog.pg_class c
      where c.oid='app_private.workforce_checkin_transitions'::regclass
    `;
    expect(table).toEqual({
      relrowsecurity: true,
      relforcerowsecurity: true,
      authenticated_select: false,
      service_role_select: false,
    });
    const [allowlist] = await db`
      select can_delete,can_update,traverse
      from app_private.retention_purge_allowlist
      where table_oid='app_private.workforce_checkin_transitions'::regclass
    `;
    expect(allowlist).toEqual({
      can_delete: true,
      can_update: false,
      traverse: true,
    });
    const triggers = await db`
      select t.tgname,p.proname,t.tgtype::int as tgtype,t.tgenabled
      from pg_catalog.pg_trigger t
      join pg_catalog.pg_proc p on p.oid=t.tgfoid
      where t.tgrelid='app_private.workforce_checkin_transitions'::regclass
        and not t.tgisinternal order by t.tgname
    `;
    expect(triggers).toEqual([
      {
        tgname: 'p7_checkin_late_penalty_after_insert',
        proname: 'p7_checkin_late_penalty_after_insert',
        tgtype: 5,
        tgenabled: 'O',
      },
      // 20270331000200: keeps responsibility_windows closed when Followed Up is inserted directly.
      {
        tgname: 'workforce_checkin_followed_up_closes_window',
        proname: 'rw_close_checkin_on_followed_up_trg',
        tgtype: 5,
        tgenabled: 'O',
      },
      {
        tgname: 'workforce_checkin_transitions_append_only',
        proname: 'guard_workforce_checkin_transition',
        tgtype: 27,
        tgenabled: 'O',
      },
      {
        tgname: 'workforce_checkin_transitions_no_truncate',
        proname: 'guard_workforce_checkin_transition_truncate',
        tgtype: 34,
        tgenabled: 'O',
      },
    ]);
  });
});

describe('P7 T036 follow-up dispute security catalog', () => {
  it('keeps dispute and resolution history private, append-only and in the F26 purge allowlist', async () => {
    for (const tableName of [
      'workforce_checkin_disputes',
      'workforce_checkin_dispute_resolutions',
    ]) {
      const [table] = await db`
        select c.relrowsecurity,c.relforcerowsecurity,
          has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_select,
          has_table_privilege('service_role',c.oid,'SELECT') as service_role_select
        from pg_catalog.pg_class c
        where c.oid=${`app_private.${tableName}`}::regclass`;
      expect(table).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
        authenticated_select: false,
        service_role_select: false,
      });
      const [allowlist] = await db`
        select can_delete,can_update,traverse from app_private.retention_purge_allowlist
        where table_oid=${`app_private.${tableName}`}::regclass`;
      expect(allowlist).toEqual({
        can_delete: true,
        can_update: false,
        traverse: true,
      });
      const triggers = await db`
        select p.proname,t.tgtype::int as tgtype,t.tgenabled
        from pg_catalog.pg_trigger t join pg_catalog.pg_proc p on p.oid=t.tgfoid
        where t.tgrelid=${`app_private.${tableName}`}::regclass and not t.tgisinternal`;
      expect(triggers).toHaveLength(2);
      expect(triggers).toEqual(
        expect.arrayContaining([
          {
            proname: 'guard_workforce_checkin_dispute_history',
            tgtype: 27,
            tgenabled: 'O',
          },
          {
            proname: 'guard_workforce_checkin_dispute_truncate',
            tgtype: 34,
            tgenabled: 'O',
          },
        ]),
      );
    }
  });

  it('exposes dispute RPCs only to authenticated callers through hardened definer functions', async () => {
    for (const signature of [
      // U2 / Case 42: optional p_penalty_entry_id supports per-deduction disputes.
      'public.open_workforce_checkin_dispute(uuid,uuid,text,uuid,uuid)',
      'public.resolve_workforce_checkin_dispute(uuid,uuid,text,text,uuid,text)',
      'public.p7_list_followup_disputes(uuid,integer,timestamptz,uuid)',
    ]) {
      const [fn] = await db`
        select p.prosecdef,p.proconfig,pg_catalog.pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
          has_function_privilege('anon',p.oid,'EXECUTE') as anon,
          has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
        from pg_catalog.pg_proc p where p.oid=${signature}::regprocedure`;
      expect(fn, signature).toMatchObject({
        prosecdef: true,
        owner: 'postgres',
        authenticated: true,
        anon: false,
        service_role: false,
      });
      expect(fn?.proconfig).toContain('search_path=""');
    }
  });
});

describe('T080 pending FX resolver RPC catalog', () => {
  it('is SECURITY DEFINER with a fixed search path and EXECUTE granted only to service_role', async () => {
    const [fn] = await db`
      select p.prosecdef,
        p.proconfig,
        pg_catalog.pg_get_userbyid(p.proowner) as owner,
        exists (
          select 1 from pg_catalog.aclexplode(
            coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
          ) acl where acl.grantee=0 and acl.privilege_type='EXECUTE'
        ) as public_execute,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
      from pg_catalog.pg_proc p
      where p.oid='public.list_pending_package_reporting_fx_snapshots(integer)'::regprocedure`;

    expect(fn).toEqual({
      prosecdef: true,
      proconfig: ['search_path=""'],
      owner: 'postgres',
      public_execute: false,
      anon_execute: false,
      authenticated_execute: false,
      service_role_execute: true,
    });
  });

  it('keeps C10 manual terms and the manual-create RPC private and append-only', async () => {
    for (const relation of [
      'app_private.manual_client_terms',
      'app_private.manual_client_installments',
      'app_private.manual_client_requests', // 20270330021000
    ]) {
      const [table] = await db`
        select c.relrowsecurity,c.relforcerowsecurity,
          has_table_privilege('public',c.oid,'select') as public_select,
          has_table_privilege('anon',c.oid,'select') as anon_select,
          has_table_privilege('authenticated',c.oid,'select') as authenticated_select,
          has_table_privilege('service_role',c.oid,'select') as service_select,
          (select count(*)::int from pg_catalog.pg_policies p where p.schemaname='app_private' and p.tablename=c.relname) as policies
        from pg_catalog.pg_class c where c.oid=${relation}::regclass`;
      expect(table).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
        public_select: false,
        anon_select: false,
        authenticated_select: false,
        service_select: false,
        policies: 0,
      });
    }
    const [fn] = await db`
      select p.prosecdef,p.proconfig,pg_get_userbyid(p.proowner) as owner,
        has_function_privilege('public',p.oid,'EXECUTE') as public_execute,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
      from pg_catalog.pg_proc p where p.oid='public.manual_client_create(jsonb)'::regprocedure`;
    expect(fn).toEqual({
      prosecdef: true,
      proconfig: ['search_path=""'],
      owner: 'postgres',
      public_execute: false,
      anon_execute: false,
      authenticated_execute: true,
      service_role_execute: false,
    });
  });
});
