import { describe, expect, it } from 'vitest';
import { formsDirectory } from '../../lib/client-portal/forms';
import type { ClientNotice } from '../../lib/client-access/notices-projection';

const n = (
  kind: ClientNotice['kind'],
  createdAt: string,
  dismissedAt: string | null = null,
): ClientNotice => ({
  noticeId: `${kind}-${createdAt}`,
  kind,
  createdAt,
  readAt: null,
  expiryDate: null,
  dismissedAt,
});
const now = new Date('2026-12-13T09:00:00Z');

describe('P7-6 formsDirectory', () => {
  it('lists the pending intake first, then the newest recent check-in reminder', () => {
    const items = formsDirectory({
      intakeAssignmentId: 'a1',
      notices: [
        n('checkin_reminder_day_of', '2026-12-12T08:00:00Z'),
        n('checkin_reminder_followup', '2026-12-13T08:00:00Z'),
        n('workout_delivered', '2026-12-13T08:30:00Z'),
      ],
      now,
    });
    expect(items).toEqual([
      { kind: 'intake', assignmentId: 'a1' },
      {
        kind: 'checkin',
        noticeId: 'checkin_reminder_followup-2026-12-13T08:00:00Z',
        followup: true,
        createdAt: '2026-12-13T08:00:00Z',
      },
    ]);
  });

  it('ignores dismissed and older-than-7-day reminders', () => {
    expect(
      formsDirectory({
        intakeAssignmentId: null,
        notices: [
          n('checkin_reminder_day_of', '2026-12-01T08:00:00Z'),
          n(
            'checkin_reminder_followup',
            '2026-12-12T08:00:00Z',
            '2026-12-12T09:00:00Z',
          ),
        ],
        now,
      }),
    ).toEqual([]);
  });
});
