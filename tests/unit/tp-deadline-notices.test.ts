/* TP-PO-1 (TP-BG-07): copy, parsing, deep links and cron wiring of the deadline notices. */
import { describe, expect, it, vi } from 'vitest';
import { ar } from '../../lib/i18n/messages/ar';
import { en } from '../../lib/i18n/messages/en';
import {
  parseStaffNotices,
  STAFF_NOTICE_MESSAGE,
} from '../../lib/progress-coaching/food-replacement/notice-projection';
import { noticeHref, noticeText } from '../../lib/trainer-portal/notices';
import { createTrainerDeadlineNoticeHandler } from '../../workers/cron/src/handlers';
import type { Rpc } from '../../workers/cron/src/drain';

const id = '11111111-1111-4111-8111-111111111111';
const ws = '22222222-2222-4222-8222-222222222222';
const client = '33333333-3333-4333-8333-333333333333';
const kinds = [
  'plan_due_soon',
  'plan_overdue',
  'checkin_due_soon',
  'checkin_overdue',
] as const;

function parse(kind: string, extra: Record<string, unknown> = {}) {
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
        client_name: 'Mona',
        client_id: client,
        due_at: '2026-12-15T10:00:00Z',
        ...extra,
      },
    ],
  });
  if (result.status !== 'ok') throw new Error('rejected');
  return result.notices[0]!;
}

describe('deadline notices', () => {
  it.each(kinds)('%s has EN and Arabic copy with a Cairo time', (kind) => {
    const notice = parse(kind);
    for (const messages of [en, ar]) {
      const template = messages[STAFF_NOTICE_MESSAGE[kind]];
      expect(template).toContain('{clientName}');
      expect(template).toContain('{dueAt}');
      const text = noticeText(messages, notice);
      expect(text).toContain('Mona');
      // 10:00Z is 12:00 in Cairo; Arabic copy keeps Western digits.
      expect(text).toContain('12:00');
      expect(text).not.toMatch(/[{}]/);
    }
  });

  it('links plan notices to the client lab and check-ins to the review', () => {
    for (const kind of ['plan_due_soon', 'plan_overdue'] as const)
      expect(noticeHref(parse(kind, { plan_tab: 'nutrition' }), false)).toBe(
        `/clients/${client}?workspace=${ws}&tab=nutrition`,
      );
    for (const kind of ['checkin_due_soon', 'checkin_overdue'] as const)
      expect(noticeHref(parse(kind), false)).toBe(
        `/trainer-check-ins?workspace=${ws}&assignment=${id}`,
      );
  });

  it('is evaluated by the cron worker', async () => {
    const rpc = vi.fn().mockResolvedValue(0);
    await createTrainerDeadlineNoticeHandler(rpc as unknown as Rpc)();
    expect(rpc).toHaveBeenCalledWith('run_trainer_deadline_notices', {});
  });
});
