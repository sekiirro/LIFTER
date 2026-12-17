import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const fixtureSql = readFileSync(
  'supabase/fixtures/be16-cairo-fixture.sql',
  'utf8',
);

describe('BE-16 fixture-only SQL boundary', () => {
  it('pins the late-state writer to the Stack C fixture actor and Cairo client rows', () => {
    expect(fixtureSql).toContain(
      "auth.uid() is distinct from 'fa83acb8-fe75-476a-8bc8-28d884d1a3a0'::uuid",
    );
    expect(fixtureSql).toContain(
      "auth.jwt()->'app_metadata'->>'be16_fixture_stack' is distinct from 'C'",
    );
    expect(fixtureSql).toContain(
      "p_workspace_id is distinct from '8c7b63e6-5cba-4948-b55e-cb76174b2f27'::uuid",
    );
    expect(fixtureSql).toContain("c.username_normalized like 'be16cairo%'");
    expect(fixtureSql).toMatch(/p_age_hours < 25 or p_age_hours > 48/u);
    expect(fixtureSql).toMatch(
      /revoke all on function public\.be16_fixture_backdate_cairo_checkin\(uuid,uuid,integer\)[\s\S]*?from public, anon, authenticated, service_role/u,
    );
    expect(fixtureSql).toMatch(
      /grant execute on function public\.be16_fixture_backdate_cairo_checkin\(uuid,uuid,integer\)[\s\S]*?to authenticated/u,
    );
    for (const migration of [
      '20270108171000_s93_be16_cairo_fixture_late_checkin.sql',
      '20270108171100_s93_be16_cairo_fixture_submission_key_fix.sql',
      '20270108171200_s93_be16_cairo_fixture_submission_qualification.sql',
      '20270108190000_s93_be16c_cairo_fixture_workspace_fix.sql',
    ])
      expect(() =>
        readFileSync(`supabase/migrations/${migration}`, 'utf8'),
      ).toThrow();
  });
});
