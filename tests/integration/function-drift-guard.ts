import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';
import { loadEnv } from './harness';
import { restorePolicyDrift } from './support/policy-guard';
import {
  acquireMutantLock,
  dropBaseline,
  restoreFromBaseline,
  saveBaseline,
} from './support/schema-guard';

export const guardedFunctions = [
  {
    identity:
      'public.po_claim_staff_provision(uuid,text,text,public.staff_role,uuid[],jsonb)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_claim_staff_provision',
  },
  {
    identity: 'public.po_find_staff_provision_orphan(text,uuid)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_find_staff_provision_orphan',
  },
  {
    identity:
      'public.po_provision_staff(uuid,text,text,public.staff_role,uuid[],jsonb,uuid)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_provision_staff',
  },
  {
    identity: 'public.po_grant_membership(uuid,uuid,uuid)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_grant_membership',
  },
  {
    identity: 'public.po_revoke_membership(uuid,uuid)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_revoke_membership',
  },
  {
    identity: 'public.po_end_staff_access(uuid)',
    migration:
      '20270126080003_po_registration_contract_and_staff_end_access.sql',
    name: 'public.po_end_staff_access',
  },
  {
    identity: 'public.po_delete_staff(uuid)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_delete_staff',
  },
  {
    identity: 'public.po_people_search(text,public.staff_role,uuid,integer)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_people_search',
  },
  {
    identity: 'public.po_person_account(uuid)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_person_account',
  },
  {
    identity: 'public.po_audit_staff_salary(uuid,uuid)',
    migration: '20270128110500_w10_coverage_review_fixes.sql',
    name: 'public.po_audit_staff_salary',
  },
  {
    identity: 'public.po_staff_recovery_record(uuid)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_staff_recovery_record',
  },
  {
    identity: 'public.po_mark_staff_setup_email_sent(uuid,uuid)',
    migration: '20270126050000_po_staff_provisioning.sql',
    name: 'public.po_mark_staff_setup_email_sent',
  },
  {
    identity: 'public.po_read_priorities(integer,text)',
    migration: '20270126070000_po_package_descriptions_priorities.sql',
    name: 'public.po_read_priorities',
  },
  {
    identity: 'public.registration_link_package_description(text)',
    migration: '20270126070000_po_package_descriptions_priorities.sql',
    name: 'public.registration_link_package_description',
  },
  {
    identity: 'public.po_mark_priority_read(text,boolean)',
    migration: '20270126070000_po_package_descriptions_priorities.sql',
    name: 'public.po_mark_priority_read',
  },
  {
    identity: 'app_private.po_priority_source()',
    migration: '20270126070000_po_package_descriptions_priorities.sql',
    name: 'app_private.po_priority_source',
  },
  {
    identity:
      'public.publish_package_version_with_description(uuid,uuid,smallint,integer,smallint,text,text,bigint,text,integer,text,text)',
    migration: '20270126070000_po_package_descriptions_priorities.sql',
    name: 'public.publish_package_version_with_description',
  },
  {
    identity: 'public.po_save_release(jsonb,jsonb)',
    migration: '20270126030000_po_releases_tours_state.sql',
    name: 'public.po_save_release',
  },
  {
    identity: 'public.po_delete_release(uuid)',
    migration: '20270126030000_po_releases_tours_state.sql',
    name: 'public.po_delete_release',
  },
  {
    identity: 'public.po_release_catalog()',
    migration: '20270126030000_po_releases_tours_state.sql',
    name: 'public.po_release_catalog',
  },
  {
    identity: 'public.po_save_tour(jsonb)',
    migration: '20270126030000_po_releases_tours_state.sql',
    name: 'public.po_save_tour',
  },
  {
    identity: 'public.po_delete_tour(uuid)',
    migration: '20270126030000_po_releases_tours_state.sql',
    name: 'public.po_delete_tour',
  },
  {
    identity: 'public.po_read_eligible_releases(text,uuid)',
    migration: '20270126031000_po_release_viewer_state.sql',
    name: 'public.po_read_eligible_releases',
  },
  {
    identity: 'public.po_record_release_state(uuid,text,integer)',
    migration: '20270126030000_po_releases_tours_state.sql',
    name: 'public.po_record_release_state',
  },
  {
    identity: 'public.po_release_reach(uuid)',
    migration: '20270126030000_po_releases_tours_state.sql',
    name: 'public.po_release_reach',
  },
  {
    identity: 'public.po_set_workspace_limits(uuid,integer,integer,integer)',
    migration: '20270126042000_po_workspace_lifecycle_overage.sql',
    name: 'public.po_set_workspace_limits',
  },
  {
    identity: 'public.po_theme_draft_read(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_theme_draft_read',
  },
  {
    identity: 'public.po_theme_draft_save(uuid,bigint,text,text,text,text)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_theme_draft_save',
  },
  {
    identity: 'public.po_theme_publish(uuid,bigint)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_theme_publish',
  },
  {
    identity: 'public.po_theme_reset(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_theme_reset',
  },
  {
    identity: 'public.workspace_theme_current_read(uuid)',
    migration: '20270126080000_po_client_theme_and_wall_regression.sql',
    name: 'public.workspace_theme_current_read',
  },
  {
    identity: 'public.po_theme_asset_draft_read(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_theme_asset_draft_read',
  },
  {
    identity:
      'public.po_theme_asset_validation_mark(uuid,text,integer,integer)',
    migration: '20270126060000_po_workspace_themes_assets_login.sql',
    name: 'public.po_theme_asset_validation_mark',
  },
  {
    identity:
      'public.po_theme_asset_attach(uuid,uuid,text,text,text,text,bigint,integer,integer)',
    migration: '20270126060000_po_workspace_themes_assets_login.sql',
    name: 'public.po_theme_asset_attach',
  },
  {
    identity: 'public.po_theme_assets_publish(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_theme_assets_publish',
  },
  {
    identity: 'public.po_theme_assets_reset(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_theme_assets_reset',
  },
  {
    identity: 'public.workspace_theme_assets_read(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.workspace_theme_assets_read',
  },
  {
    identity: 'public.po_login_draft_read(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_login_draft_read',
  },
  {
    identity: 'public.po_login_draft_save(uuid,bigint,text)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_login_draft_save',
  },
  {
    identity: 'public.po_login_publish(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_login_publish',
  },
  {
    identity: 'public.po_login_reset(uuid)',
    migration: '20270126060001_po_theme_sql_qualification.sql',
    name: 'public.po_login_reset',
  },
  {
    identity: 'public.po_login_entry_read(text)',
    migration: '20270126060000_po_workspace_themes_assets_login.sql',
    name: 'public.po_login_entry_read',
  },
  {
    identity: 'app_private.po_theme_preset_valid(text)',
    migration: '20270126060000_po_workspace_themes_assets_login.sql',
    name: 'app_private.po_theme_preset_valid',
  },
  {
    identity: 'app_private.po_theme_asset_storage_read_allowed(text,text)',
    migration: '20270126060000_po_workspace_themes_assets_login.sql',
    name: 'app_private.po_theme_asset_storage_read_allowed',
  },
  {
    identity: 'app_private.po_login_asset_proxy_read_allowed(text,text)',
    migration: '20270126060000_po_workspace_themes_assets_login.sql',
    name: 'app_private.po_login_asset_proxy_read_allowed',
  },
  {
    identity: 'public.po_workspace_capacity(uuid)',
    migration: '20270126042000_po_workspace_lifecycle_overage.sql',
    name: 'public.po_workspace_capacity',
  },
  {
    identity: 'public.po_workspace_features_read(uuid)',
    migration: '20270126041000_po_limits_features_audit.sql',
    name: 'public.po_workspace_features_read',
  },
  {
    identity: 'public.po_set_workspace_feature(uuid,text,boolean)',
    migration: '20270126041000_po_limits_features_audit.sql',
    name: 'public.po_set_workspace_feature',
  },
  {
    identity:
      'public.po_workspace_audit_history(uuid,timestamp with time zone,bigint,integer)',
    migration: '20270126041000_po_limits_features_audit.sql',
    name: 'public.po_workspace_audit_history',
  },
  {
    identity: 'app_private.workspace_feature_enabled(uuid,text)',
    migration: '20270126041000_po_limits_features_audit.sql',
    name: 'app_private.workspace_feature_enabled',
  },
  {
    identity: 'app_private.workspace_feature_allows_capability(uuid,text)',
    migration: '20270126042000_po_workspace_lifecycle_overage.sql',
    name: 'app_private.workspace_feature_allows_capability',
  },
  {
    identity: 'app_private.enforce_workspace_seat_limit()',
    migration: '20270126042000_po_workspace_lifecycle_overage.sql',
    name: 'app_private.enforce_workspace_seat_limit',
  },
  {
    identity: 'app_private.guard_staff_role_capacity()',
    migration: '20270126041000_po_limits_features_audit.sql',
    name: 'app_private.guard_staff_role_capacity',
  },
  {
    identity: 'app_private.guard_workspace_feature_write()',
    migration: '20270126045920_po_trigger_acl_regressions.sql',
    name: 'app_private.guard_workspace_feature_write',
  },
  {
    identity: 'app_private.f23_client_progress_visible(uuid,uuid)',
    migration: '20270126045940_po_client_visibility_acl_restore.sql',
    name: 'app_private.f23_client_progress_visible',
  },
  {
    identity: 'app_private.f24_current_view(uuid)',
    migration: '20270126041000_po_limits_features_audit.sql',
    name: 'app_private.f24_current_view',
  },
  {
    identity: 'app_private.f12_actor_allowed(uuid,text,boolean)',
    migration: '20270126042000_po_workspace_lifecycle_overage.sql',
    name: 'app_private.f12_actor_allowed',
  },
  {
    identity: 'app_private.f13_actor_preflight(uuid,text,boolean)',
    migration: '20270126045920_po_trigger_acl_regressions.sql',
    name: 'app_private.f13_actor_preflight',
  },
  {
    identity: 'app_private.has_workspace_access(uuid,text)',
    migration: '20270126045959_po_workspace_access_parity.sql',
    name: 'app_private.has_workspace_access',
  },
  {
    identity: 'app_private.client_has_access(uuid,uuid)',
    migration: '20270126045940_po_client_visibility_acl_restore.sql',
    name: 'app_private.client_has_access',
  },
  {
    identity: 'app_private.f22_portal_client()',
    migration: '20270126080000_po_client_theme_and_wall_regression.sql',
    name: 'app_private.f22_portal_client',
  },
  {
    identity: 'public.client_portal_overview()',
    // W11 (S96-PO-5) extends the frozen restricted projection; keep drift
    // restoration anchored to the forward definition that now owns this body.
    migration: '20270128121000_w11_frozen_restricted_freeze_until.sql',
    name: 'public.client_portal_overview',
  },
  {
    identity: 'public.client_self_status()',
    migration: '20270126045950_po_client_pending_status_restore.sql',
    name: 'public.client_self_status',
  },
  {
    identity: 'public.po_preview_client_overage(uuid,integer)',
    migration: '20270126045910_po_overage_preview_schema_fix.sql',
    name: 'public.po_preview_client_overage',
  },
  {
    identity: 'public.po_confirm_client_limit(uuid,integer,uuid[])',
    migration: '20270126042000_po_workspace_lifecycle_overage.sql',
    name: 'public.po_confirm_client_limit',
  },
  {
    identity: 'public.po_set_workspace_lifecycle(uuid,text)',
    migration: '20270126042000_po_workspace_lifecycle_overage.sql',
    name: 'public.po_set_workspace_lifecycle',
  },
  {
    identity:
      'public.po_confirm_workspace_limits(uuid,integer,integer,integer,uuid[])',
    migration: '20270126043000_po_confirm_workspace_limits.sql',
    name: 'public.po_confirm_workspace_limits',
  },
  {
    identity: 'app_private.po_guard_plan_feature_write()',
    migration: '20270126045920_po_trigger_acl_regressions.sql',
    name: 'app_private.po_guard_plan_feature_write',
  },
  {
    identity: 'app_private.po_guard_checkin_feature_write()',
    migration: '20270126043000_po_confirm_workspace_limits.sql',
    name: 'app_private.po_guard_checkin_feature_write',
  },
  {
    identity: 'app_private.po_client_seat_count(uuid)',
    migration: '20270126044000_po_suspend_job_guards.sql',
    name: 'app_private.po_client_seat_count',
  },
  {
    identity: 'app_private.po_reject_suspended_workspace_write()',
    migration: '20270126044000_po_suspend_job_guards.sql',
    name: 'app_private.po_reject_suspended_workspace_write',
  },
  {
    identity: 'app_private.po_skip_suspended_workspace_notice()',
    migration: '20270126045000_po_skip_suspended_workspace_notices.sql',
    name: 'app_private.po_skip_suspended_workspace_notice',
  },
  {
    identity: 'public.actor_suspended_workspaces()',
    migration: '20270126045900_po_actor_suspended_workspaces.sql',
    name: 'public.actor_suspended_workspaces',
  },
  {
    identity: 'public.po_platform_client_counts(date,integer,uuid,integer)',
    migration: '20270126045930_po_archive_platform_rankings.sql',
    name: 'public.po_platform_client_counts',
  },
  {
    identity: 'public.po_platform_workforce_rollup(uuid)',
    migration: '20270125200000_po_platform_reads.sql',
    name: 'public.po_platform_workforce_rollup',
  },
  {
    identity:
      'public.po_platform_payment_queue(text,uuid,integer,date,uuid,integer)',
    migration: '20270125200000_po_platform_reads.sql',
    name: 'public.po_platform_payment_queue',
  },
  {
    identity:
      'public.po_platform_client_directory(text,uuid,uuid,boolean,integer,text,uuid)',
    migration: '20270125200000_po_platform_reads.sql',
    name: 'public.po_platform_client_directory',
  },
  {
    identity: 'public.staff_client_directory_v2(uuid,jsonb)',
    migration: '20270128101001_wo_priorities_single_directory_projection.sql',
    name: 'public.staff_client_directory_v2',
  },
  {
    identity: 'public.read_priorities(uuid,jsonb,integer)',
    migration: '20270128101002_wo_priority_activity_batch.sql',
    name: 'public.read_priorities',
  },
  {
    identity: 'public.registration_link_open(text)',
    migration:
      '20270126080003_po_registration_contract_and_staff_end_access.sql',
    name: 'public.registration_link_open',
    owner: 'branding_definer',
  },
  {
    identity:
      'app_private.po_submission_revision_identifier(uuid,uuid,integer)',
    migration: '20270126080001_po_form_answer_metadata_boundary.sql',
    name: 'app_private.po_submission_revision_identifier',
  },
  {
    identity: 'public.staff_client_trainer_facets(uuid)',
    migration: '20270119200000_tp_directory_self_projection.sql',
    name: 'public.staff_client_trainer_facets',
  },
  {
    identity:
      'public.assign_workout_templates(text,uuid[],uuid[],text,uuid[],uuid)',
    migration: [
      '20261122000000_f17_workout_assignment_idempotency.sql',
      '20261120170000_f17_workout_template_assign_run.sql',
    ],
    name: 'public.assign_workout_templates',
  },
  {
    identity: 'app_private.copy_workspace_form(uuid,uuid,uuid,uuid)',
    migration: '20261122120000_f15_copy_remap_question_references.sql',
    name: 'app_private.copy_workspace_form',
  },
  {
    identity: 'app_private.f15_answer_values_valid(jsonb,jsonb)',
    migration: [
      '20270108150400_f15_derived_option_answer_validation.sql',
      '20261112031600_f15_direct_rpc_answer_validation.sql',
    ],
    name: 'app_private.f15_answer_values_valid',
  },
  {
    identity:
      'public.correct_form_answer(uuid,uuid,integer,uuid,jsonb,text,jsonb)',
    migration: '20261112031800_f15_explicit_correction_removals.sql',
    name: 'public.correct_form_answer',
  },
  {
    identity: 'public.save_form_draft(uuid,uuid,integer,uuid,jsonb)',
    migration: '20261112031600_f15_direct_rpc_answer_validation.sql',
    name: 'public.save_form_draft',
  },
  {
    identity: 'public.submit_form_assignment(uuid,uuid,integer,uuid)',
    migration: '20261112031600_f15_direct_rpc_answer_validation.sql',
    name: 'public.submit_form_assignment',
  },
  {
    identity: 'public.read_form_assignment_context(uuid)',
    migration: '20261215010000_f11_account_deletion.sql',
    name: 'public.read_form_assignment_context',
  },
  {
    identity: 'public.read_client_intake_destination()',
    migration: '20270128130000_fr005_intake_destination_excludes_checkins.sql',
    name: 'public.read_client_intake_destination',
  },
  {
    identity: 'app_private.deletion_execute_step_d(uuid)',
    migration: '20261215010100_f11_account_deletion_fixes.sql',
    name: 'app_private.deletion_execute_step_d',
  },
  {
    identity:
      'public.retry_account_deletion_intent(uuid,uuid,integer,timestamptz,text)',
    migration: '20261215010100_f11_account_deletion_fixes.sql',
    name: 'public.retry_account_deletion_intent',
  },
  {
    identity: 'app_private.f15_valid_builder_definition(jsonb,boolean)',
    migration: [
      '20270108150500_f15_nested_definition_bounds.sql',
      '20270108150300_f15_nested_rule_recursive_validation.sql',
      '20270108150100_f15_nested_form_rules.sql',
      '20261112030900_f15_builder_slider_validation_guard_localized.sql',
      '20261112030800_f15_builder_slider_validation_guard.sql',
    ],
    name: 'app_private.f15_valid_builder_definition',
  },
  {
    identity: 'app_private.f15_valid_slider_label(jsonb)',
    migration: '20261112031400_f15_review16_followup.sql',
    name: 'app_private.f15_valid_slider_label',
  },
  {
    identity: 'app_private.ensure_default_onboarding_form(uuid,uuid)',
    migration: [
      '20270128103000_w7_n01_choice_descriptions.sql',
      '20270119210000_tp_po1_first_step_english_labels.sql',
      '20261114120100_f15_default_n11_slider_reconciliation.sql',
      '20261112021700_f15_default_provisioning_configuration.sql',
    ],
    name: 'app_private.ensure_default_onboarding_form',
  },
  {
    identity:
      'app_private.save_workspace_form_draft(uuid,uuid,integer,jsonb,uuid,uuid,text)',
    migration: '20261112031400_f15_review16_followup.sql',
    name: 'app_private.save_workspace_form_draft',
  },
  {
    identity:
      'public.configure_intake_assignment_policy(uuid,uuid,integer,text,uuid[],text,jsonb,jsonb)',
    migration: '20261112031300_f15_review16_forward_fixes.sql',
    name: 'public.configure_intake_assignment_policy',
  },
  {
    identity:
      'app_private.materialize_intake_assignment_occurrence_core(uuid,uuid,text,date)',
    // ARCH-003 forward definition adds awaiting_activation for onboarding only;
    // retaining the older anchor would restore the defect after migration.
    migration: '20270128100100_arch003_awaiting_activation_intake.sql',
    name: 'app_private.materialize_intake_assignment_occurrence_core',
  },
  {
    identity: 'app_private.f13_reflow_unstarted_renewal()',
    migration: '20261113140100_f13_reflow_carried_freeze_removal.sql',
    name: 'app_private.f13_reflow_unstarted_renewal',
  },
  {
    identity: 'app_private.reconcile_f15_form_assignment(uuid,uuid)',
    migration: '20261112031500_f15_po12_decisions.sql',
    name: 'app_private.reconcile_f15_form_assignment',
  },
  {
    identity:
      'app_private.evaluate_forms_alerts_core(timestamptz,uuid,integer)',
    migration: '20261223060000_t057_client_late_trainer_alert.sql',
    name: 'app_private.evaluate_forms_alerts_core',
  },
  {
    identity:
      'app_private.f15_alert_trainer_assignment_visible(uuid,uuid,uuid)',
    migration: '20261223060000_t057_client_late_trainer_alert.sql',
    name: 'app_private.f15_alert_trainer_assignment_visible',
  },
  {
    identity: 'public.read_form_alert_inbox(integer,timestamptz)',
    migration: '20270104060000_c18_expiry_schedule_and_form_alert_dismiss.sql',
    name: 'public.read_form_alert_inbox',
  },
  {
    identity: 'public.dismiss_form_alert(uuid)',
    migration: '20270104060000_c18_expiry_schedule_and_form_alert_dismiss.sql',
    name: 'public.dismiss_form_alert',
  },
  {
    identity: 'app_private.f23_subscription_expiry_cairo_hour_due(timestamptz)',
    migration: '20270104060000_c18_expiry_schedule_and_form_alert_dismiss.sql',
    name: 'app_private.f23_subscription_expiry_cairo_hour_due',
  },
  {
    identity: 'app_private.f23_subscription_expiry_schedule_run()',
    migration: '20270104060000_c18_expiry_schedule_and_form_alert_dismiss.sql',
    name: 'app_private.f23_subscription_expiry_schedule_run',
  },
  {
    identity: 'app_private.f23_subscription_expiry_schedule_activate()',
    migration: '20270104060000_c18_expiry_schedule_and_form_alert_dismiss.sql',
    name: 'app_private.f23_subscription_expiry_schedule_activate',
  },
  {
    identity: 'app_private.f23_subscription_expiry_schedule_deactivate()',
    migration: '20270104060000_c18_expiry_schedule_and_form_alert_dismiss.sql',
    name: 'app_private.f23_subscription_expiry_schedule_deactivate',
  },
  {
    identity: 'public.mark_form_alert_read(uuid)',
    migration: '20261223060000_t057_client_late_trainer_alert.sql',
    name: 'public.mark_form_alert_read',
  },
  {
    identity: 'public.mark_form_alert_unread(uuid)',
    migration: '20270105090400_s91_form_alert_mark_unread.sql',
    name: 'public.mark_form_alert_unread',
  },
  {
    identity: 'public.mark_staff_notice_unread(uuid)',
    migration: '20270105090300_s91_staff_notice_mark_unread.sql',
    name: 'public.mark_staff_notice_unread',
  },
  {
    identity: 'app_private.f15_client_alert_lifecycle_active(uuid,uuid)',
    migration: '20261112031400_f15_review16_followup.sql',
    name: 'app_private.f15_client_alert_lifecycle_active',
  },
  {
    identity: 'app_private.cancel_f15_client_alerts(uuid,uuid)',
    migration: '20261112030300_f15_cancel_alerts_after_lifecycle_end.sql',
    name: 'app_private.cancel_f15_client_alerts',
  },
  {
    identity: 'app_private.f15_alert_schedule_immutable()',
    migration: '20261112022800_f15_alert_schedules.sql',
    name: 'app_private.f15_alert_schedule_immutable',
  },
  {
    identity: 'app_private.f15_alert_schedule_activate()',
    migration: '20261112022800_f15_alert_schedules.sql',
    name: 'app_private.f15_alert_schedule_activate',
  },
  {
    identity: 'app_private.f15_alert_schedule_deactivate()',
    migration: '20261112022800_f15_alert_schedules.sql',
    name: 'app_private.f15_alert_schedule_deactivate',
  },
  {
    identity: 'app_private.branding_publish(uuid,bigint)',
    migration: '20261102152000_branding_shared_asset_retention.sql',
    name: 'app_private.branding_publish',
    owner: 'branding_definer',
  },
  {
    identity: 'app_private.branding_asset_attach(uuid,bigint)',
    migration: '20261107032002_branding_function_convergence.sql',
    name: 'app_private.branding_asset_attach',
    owner: 'branding_definer',
  },
  {
    identity: 'app_private.branding_gc_finalize(uuid)',
    migration: '20261107032002_branding_function_convergence.sql',
    name: 'app_private.branding_gc_finalize',
    owner: 'branding_definer',
  },
  // F17 kill tests mutate these; a timed-out run left their permission checks off.
  {
    identity:
      'public.load_workout_template_version(uuid,text,uuid,integer,uuid)',
    migration: '20261121010000_f17_load_workout_template_version.sql',
    name: 'public.load_workout_template_version',
  },
  {
    identity: 'public.ready_and_publish_plan(uuid,bigint,bigint,uuid)',
    migration: '20261121000000_f17_workout_publish_intake_gate.sql',
    name: 'public.ready_and_publish_plan',
  },
  {
    identity:
      'public.promote_workout_workspace_template(uuid,uuid,integer,uuid)',
    migration: '20261120190001_f17_promote_workspace_template.sql',
    name: 'public.promote_workout_workspace_template',
  },
  {
    identity: 'public.create_workout_global_template(text,jsonb,uuid)',
    migration: '20261119080000_f17_workout_template_rpcs_governance.sql',
    name: 'public.create_workout_global_template',
  },
  {
    identity:
      'public.f17_add_workout_exercise(uuid,uuid,text,uuid,bigint,uuid,uuid)',
    migration: '20261119110100_f17_add_exercise_auth_order.sql',
    name: 'public.f17_add_workout_exercise',
  },
] as const;

/** Install a committed mutant, execute its regression probe, then restore and verify in finally. */
export async function withCrashSafeFunctionMutant(
  identity: string,
  mutate: (definition: string) => string,
  body: () => Promise<void>,
) {
  const { dbUrl } = loadEnv();
  const db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  const [original] = await db<{ definition: string; md5: string }[]>`
    select pg_catalog.pg_get_functiondef(${identity}::regprocedure) as definition,
      md5(pg_catalog.pg_get_functiondef(${identity}::regprocedure)) as md5`;
  if (!original) {
    await db.end();
    throw new Error(`Missing function ${identity}`);
  }
  const mutant = mutate(original.definition);
  if (!mutant || mutant === original.definition) {
    await db.end();
    throw new Error(`Mutation did not change ${identity}`);
  }
  let probeError: unknown;
  let restoreError: unknown;
  let closeError: unknown;
  try {
    await db.unsafe(mutant);
    await body();
  } catch (error) {
    probeError = error;
  }
  try {
    await db.unsafe(original.definition);
    const [restored] = await db<{ md5: string }[]>`
      select md5(pg_catalog.pg_get_functiondef(${identity}::regprocedure)) as md5`;
    if (restored?.md5 !== original.md5)
      throw new Error(`Mutation restore MD5 mismatch for ${identity}`);
  } catch (error) {
    restoreError = error;
  }
  try {
    await db.end();
  } catch (error) {
    closeError = error;
  }
  const errors: unknown[] = [];
  if (probeError !== undefined) errors.push(probeError);
  if (restoreError !== undefined) errors.push(restoreError);
  if (closeError !== undefined) errors.push(closeError);
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1)
    throw new AggregateError(
      errors,
      `Mutation probe cleanup failed for ${identity}`,
    );
}

function hash(value: string) {
  return createHash('md5').update(value).digest('hex');
}

async function migrationDefinition(
  migration: (typeof guardedFunctions)[number]['migration'],
  name: string,
) {
  const migrations: readonly string[] =
    typeof migration === 'string' ? [migration] : migration;
  let sql: string | undefined;
  for (const candidate of migrations) {
    try {
      sql = await readFile(`supabase/migrations/${candidate}`, 'utf8');
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  if (!sql) throw new Error(`missing migration source for ${name}`);
  const escapedName = name.replaceAll('.', '\\.');
  const expression = new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function\\s+${escapedName}\\s*\\([\\s\\S]*?\\)\\s*[\\s\\S]*?\\bas\\s+(\\$[a-z_0-9]*\\$)([\\s\\S]*?)\\1\\s*;`,
    'gi',
  );
  const matches = [...sql.matchAll(expression)];
  const definition = matches.at(-1)?.[0];
  if (!definition) throw new Error(`missing migration function ${name}`);
  const body = matches.at(-1)?.[2];
  if (body === undefined) throw new Error(`missing migration body ${name}`);
  return {
    definition: definition.replace(
      /^create\s+function\s+/i,
      'create or replace function ',
    ),
    bodyHash: hash(body),
  };
}

export async function applyFunctionDefinition(
  db: postgres.Sql,
  owner: string,
  definition: string,
) {
  if (owner !== 'branding_definer') {
    await db.unsafe(definition);
    return;
  }
  const target = guardedFunctions.find(
    (item) =>
      'owner' in item &&
      item.owner === 'branding_definer' &&
      definition.toLowerCase().includes(`function ${item.name.toLowerCase()}(`),
  );
  if (!target)
    throw new Error('Missing registry identity for branding_definer function');
  const { dbUrl } = loadEnv();
  const adminUrl = new URL(dbUrl);
  adminUrl.username = 'supabase_admin';
  const adminDb = postgres(adminUrl.toString(), {
    max: 1,
    connect_timeout: 10,
  });
  try {
    await adminDb.unsafe(definition);
    await adminDb.unsafe(
      `alter function ${target.identity} owner to branding_definer`,
    );
  } finally {
    await adminDb.end({ timeout: 5 });
  }
}

export async function checkAndRestoreFunctionDrift() {
  const { dbUrl } = loadEnv();
  const db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  const drift: string[] = [];
  try {
    for (const item of guardedFunctions) {
      const expected = await migrationDefinition(item.migration, item.name);
      const [actual] = await db<{ body_hash: string; definition: string }[]>`
        select md5(p.prosrc) as body_hash,
          pg_get_functiondef(p.oid) as definition
        from pg_proc p where p.oid = ${item.identity}::regprocedure
      `;
      if (!actual) throw new Error(`missing guarded function ${item.identity}`);
      if (actual.body_hash === expected.bodyHash) continue;
      drift.push(item.identity);
      await applyFunctionDefinition(
        db,
        'owner' in item ? item.owner : 'postgres',
        expected.definition,
      );
      const [restored] = await db<{ body_hash: string }[]>`
        select md5(p.prosrc) as body_hash
        from pg_proc p where p.oid = ${item.identity}::regprocedure
      `;
      if (restored?.body_hash !== expected.bodyHash)
        throw new Error(
          `failed restoring migration definition for ${item.identity}`,
        );
    }
  } finally {
    await db.end();
  }
  if (drift.length)
    throw new Error(
      `F15 function drift detected and restored from migrations: ${drift.join(', ')}`,
    );
}

/** Leftover-baseline restore, then both migration comparisons. */
async function restoreFromMigrations(phase: 'setup' | 'teardown') {
  const { dbUrl } = loadEnv();
  const db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  const errors: unknown[] = [];
  try {
    // Waits for a concurrent run's live mutant instead of undoing it.
    await acquireMutantLock(db, true);
    for (const step of [
      checkAndRestoreFunctionDrift,
      async () => {
        const drift = await restorePolicyDrift(db);
        if (drift.length)
          throw new Error(
            `Policy drift detected and restored from migrations: ${drift.join(', ')}`,
          );
      },
      async () => {
        const drift = await restoreFromBaseline(db, (owner, definition) =>
          applyFunctionDefinition(db, owner, definition),
        );
        if (drift.length)
          throw new Error(
            `Schema drift detected and restored from the run baseline: ${drift.join(', ')}`,
          );
      },
    ]) {
      try {
        await step();
      } catch (error) {
        console.error(
          `[drift guard ${phase}] ${error instanceof Error ? error.message : error}`,
        );
        errors.push(error);
      }
    }
    if (phase === 'teardown') await dropBaseline();
    // Never replace an unrestored baseline with a drifted one.
    else if (!errors.length) await saveBaseline(db);
  } finally {
    await db.end({ timeout: 5 });
  }
  if (errors.length) {
    process.exitCode = 1;
    throw new AggregateError(errors, `Drift guard failed at ${phase}`);
  }
}

export default async function functionDriftGuard() {
  await restoreFromMigrations('setup');
  return async () => restoreFromMigrations('teardown');
}
