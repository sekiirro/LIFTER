import { afterAll, expect, it } from 'vitest';
import {
  applyFunctionDefinition,
  checkAndRestoreFunctionDrift,
  guardedFunctions,
} from './function-drift-guard';
import { sql } from './harness';

const db = sql();
afterAll(() => db.end());

it('restores an abandoned committed function mutant from its migration and fails loudly', async () => {
  expect(guardedFunctions.map(({ identity }) => identity)).toEqual(
    expect.arrayContaining([
      'app_private.f15_alert_schedule_activate()',
      'app_private.f15_alert_schedule_deactivate()',
      'app_private.f15_valid_slider_label(jsonb)',
    ]),
  );
  expect(
    guardedFunctions.find(
      ({ identity }) =>
        identity === 'app_private.f15_valid_builder_definition(jsonb,boolean)',
    )?.migration,
  ).toEqual([
    '20270217000000_f15_conditional_dependency_validation.sql',
    // 20270108: nested conditional rules wrap the previous validator.
    '20270108150500_f15_nested_definition_bounds.sql',
    '20270108150300_f15_nested_rule_recursive_validation.sql',
    '20270108150100_f15_nested_form_rules.sql',
    '20261112030900_f15_builder_slider_validation_guard_localized.sql',
    '20261112030800_f15_builder_slider_validation_guard.sql',
  ]);
  expect(
    guardedFunctions.find(
      ({ identity }) =>
        identity === 'app_private.ensure_default_onboarding_form(uuid,uuid)',
    )?.migration,
  ).toEqual([
    '20270128103000_w7_n01_choice_descriptions.sql',
    '20270119210000_tp_po1_first_step_english_labels.sql',
    '20261114120100_f15_default_n11_slider_reconciliation.sql',
    '20261112021700_f15_default_provisioning_configuration.sql',
  ]);
  for (const item of guardedFunctions) {
    const { identity } = item;
    const [original] = await db<{ definition: string; md5: string }[]>`
      select pg_get_functiondef(${identity}::regprocedure) as definition,
        md5(pg_get_functiondef(${identity}::regprocedure)) as md5
    `;
    expect(original?.definition).toBeTruthy();
    try {
      const mutant = original!.definition.replace(
        /(\bas\s+\$[A-Za-z_]*\$)/i,
        '$1\n-- simulated abandoned mutation',
      );
      expect(mutant).not.toBe(original!.definition);
      await applyFunctionDefinition(
        db,
        'owner' in item ? item.owner : 'postgres',
        mutant,
      );

      await expect(checkAndRestoreFunctionDrift()).rejects.toThrow(
        `F15 function drift detected and restored from migrations: ${identity}`,
      );
    } finally {
      await applyFunctionDefinition(
        db,
        'owner' in item ? item.owner : 'postgres',
        original!.definition,
      );
      const [restored] = await db<{ md5: string }[]>`
        select md5(pg_get_functiondef(${identity}::regprocedure)) as md5
      `;
      expect(restored?.md5).toBe(original?.md5);
    }
  }
}, /* Every guarded function is put back once: about 25 s on a quiet computer. */ 90_000);
