import { describe, expect, it, vi } from 'vitest';
import type { Actor } from '../../lib/auth/authorize';
import {
  parseTrainerCheckins,
  parseTrainerPayroll,
  parseTrainerPerformance,
} from '../../lib/trainer-self/parse';
import { loadTrainerPayroll } from '../../lib/trainer-self/payroll';
import {
  parseStaffNotices,
  STAFF_NOTICE_MESSAGE,
} from '../../lib/progress-coaching/food-replacement/notice-projection';
import { en } from '../../lib/i18n/messages/en';
import { ar } from '../../lib/i18n/messages/ar';

vi.mock('server-only', () => ({}));

const ws = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const performance = {
  status: 'ok',
  month: '2026-12-01',
  closed: false,
  categories: {
    earned: '2.00',
    transformationFeedback: '0.00',
    planDelay: '-1.00',
    checkinDelay: '-0.50',
    refundReversal: '0.00',
    poAdjustment: '0.00',
  },
  total: '0.50',
};
const payroll = {
  status: 'ok',
  month: '2026-12-01',
  currency: 'EGP',
  basic_salary_minor: '100000',
  incentive_total_minor: '500',
  points_incentive_minor: null,
  deduction_total_minor: '0',
  approved: false,
  approved_total_minor: null,
};
const checkin = {
  assignment_id: id,
  scheduled_on: '2026-12-07',
  submitted_at: null,
  followed_up_at: null,
  form_status: 'Awaiting Client',
  followup_status: 'Pending',
  version_snapshot: {},
  answers: null,
};

describe('trainer self parsers', () => {
  it('accepts the exact projections', () => {
    expect(parseTrainerPerformance(performance)?.total).toBe('0.50');
    expect(parseTrainerPayroll(payroll)?.basicSalaryMinor).toBe('100000');
    expect(
      parseTrainerCheckins({ status: 'ok', checkins: [checkin] }),
    ).toHaveLength(1);
  });

  it('rejects extra keys such as reasons or reviewer identities', () => {
    expect(parseTrainerPerformance({ ...performance, reason: 'x' })).toBeNull();
    expect(parseTrainerPayroll({ ...payroll, reason_ref: id })).toBeNull();
    expect(
      parseTrainerCheckins({
        status: 'ok',
        checkins: [{ ...checkin, followup_actor_id: id }],
      }),
    ).toBeNull();
  });

  it('rejects floating point money and points', () => {
    expect(
      parseTrainerPayroll({ ...payroll, basic_salary_minor: 100000 }),
    ).toBeNull();
    expect(parseTrainerPerformance({ ...performance, total: 0.5 })).toBeNull();
  });
});

describe('trainer self loader wall', () => {
  const actor = (role: string): Actor =>
    ({ userId: id, role, activeWorkspaceIds: [ws] }) as unknown as Actor;

  it('denies non-trainers and foreign workspaces without calling the RPC', async () => {
    const rpc = vi.fn();
    expect(
      await loadTrainerPayroll({ rpc }, actor('sales'), ws, '2026-12-01'),
    ).toEqual({ status: 'denied' });
    expect(
      await loadTrainerPayroll({ rpc }, actor('trainer'), id, '2026-12-01'),
    ).toEqual({ status: 'denied' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('maps 42501 to denied and other errors to unavailable', async () => {
    for (const [code, status] of [
      ['42501', 'denied'],
      ['XX000', 'unavailable'],
    ] as const) {
      const rpc = vi.fn().mockResolvedValue({ data: null, error: { code } });
      expect(
        await loadTrainerPayroll({ rpc }, actor('trainer'), ws, '2026-12-01'),
      ).toEqual({ status });
    }
  });
});

describe('TP-BG-07 trainer notices', () => {
  it('parses the new kinds and has EN and AR copy', () => {
    for (const kind of ['client_assigned', 'checkin_submitted'] as const) {
      const result = parseStaffNotices({
        status: 'ok',
        notices: [
          {
            notice_id: id,
            workspace_id: ws,
            notice_kind: kind,
            source_key: id,
            created_at: '2026-12-14T10:00:00Z',
            read_at: null,
            client_name: 'Client',
          },
        ],
      });
      expect(result.status).toBe('ok');
      expect(en[STAFF_NOTICE_MESSAGE[kind]]).toContain('{clientName}');
      expect(ar[STAFF_NOTICE_MESSAGE[kind]]).toContain('{clientName}');
    }
  });
});
