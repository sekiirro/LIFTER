import { describe, expect, it } from 'vitest';
import {
  projectPriorityPage,
  type PrioritySourceRow,
} from '../../lib/priorities/contract';

describe('canonical priority projection', () => {
  it('keeps source identity, read state, lifecycle and activities orthogonal', () => {
    const rows: PrioritySourceRow[] = [
      {
        event_key: 'review:assignment-1',
        workspace_id: 'w',
        kind: 'review',
        source_ref: 'assignment-1',
        created_at: '2027-01-01T00:00:00Z',
        due_at: '2027-01-02T00:00:00Z',
        read_at: null,
        work_state: 'open',
        activities: [
          {
            assignmentId: 'assignment-1',
            submissionId: 'submission-1',
            stage: 'trainer_initial',
          },
        ],
      },
      {
        event_key: 'approval:client-1',
        workspace_id: 'w',
        kind: 'approval',
        source_ref: 'client-1',
        created_at: '2027-01-01T00:00:00Z',
        due_at: null,
        read_at: '2027-01-01T01:00:00Z',
        work_state: 'open',
        activities: [],
      },
    ];
    const page = projectPriorityPage({
      rows,
      nextCursor: null,
      unreadCount: 1,
      totalCount: 2,
    });
    expect(page.items[0]).toMatchObject({
      key: 'review:assignment-1',
      readState: 'unread',
      workState: 'open',
    });
    expect(page.items[0]?.activities).toHaveLength(1);
    expect(page.items[1]).toMatchObject({
      key: 'approval:client-1',
      readState: 'read',
      workState: 'open',
    });
    expect(page.unreadCount).toBe(1);
  });

  it('does not derive total count from the current page', () => {
    const rows: PrioritySourceRow[] = Array.from({ length: 2 }, (_, i) => ({
      event_key: `approval:${i}`,
      workspace_id: 'w',
      kind: 'approval',
      source_ref: `${i}`,
      created_at: '2027-01-01T00:00:00Z',
      due_at: null,
      read_at: null,
      work_state: 'open',
      activities: [],
    }));
    expect(
      projectPriorityPage({
        rows,
        nextCursor: 'next',
        unreadCount: 137,
        totalCount: 900,
      }).totalCount,
    ).toBe(900);
  });

  it('keeps only documented F15 localization keys from untrusted payload data', () => {
    const row = {
      event_key: 'plan:assignment-1:none',
      workspace_id: 'w',
      kind: 'plan',
      source_ref: 'assignment-1:none',
      created_at: '2027-01-01T00:00:00Z',
      due_at: null,
      read_at: null,
      work_state: 'open',
      activities: [
        { assignmentId: 'a', submissionId: null, stage: 'trainer_initial' },
        { assignmentId: 'b', submissionId: null, stage: 'new_stage_example' },
      ],
    } as unknown as PrioritySourceRow;
    const page = projectPriorityPage({
      rows: [row],
      nextCursor: null,
      unreadCount: 1,
      totalCount: 1,
    });
    expect(page.items[0]?.activities).toEqual([
      { assignmentId: 'a', submissionId: null, stage: 'trainer_initial' },
    ]);
  });

  it('fails closed on malformed RPC payload rather than treating source failure as empty', () => {
    expect(() =>
      projectPriorityPage({
        rows: null,
        nextCursor: null,
        unreadCount: 0,
        totalCount: 0,
      }),
    ).toThrow('priority_source_unavailable');
  });
});
