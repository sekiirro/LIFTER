import {
  isCurrentNotice,
  type ClientNotice,
} from '../client-access/notices-projection';
import type { FormAssignment } from './projections';

/**
 * P7-6 — what the forms directory shows. With `client_form_assignments`
 * (CP-BG-06) it lists the client's real assignments, open first then history.
 * If that read fails it falls back to what it could show before: the pending
 * intake (read_client_intake_destination) and the latest check-in reminder.
 */
export type FormsItem =
  | {
      kind: 'assignment';
      assignmentId: string;
      formKind: FormAssignment['kind'];
      title: FormAssignment['title'];
      state: FormAssignment['state'];
      dueAt: string | null;
      submittedAt: string | null;
      /** Open and past its configured client deadline. */
      overdue: boolean;
    }
  | { kind: 'intake'; assignmentId: string }
  | { kind: 'checkin'; noticeId: string; followup: boolean; createdAt: string };

const RECENT_MS = 7 * 24 * 60 * 60 * 1000;

export function formsDirectory(input: {
  intakeAssignmentId: string | null;
  notices: ClientNotice[];
  now: Date;
  /** `client_form_assignments`; null = the read failed (legacy fallback). */
  assignments?: FormAssignment[] | null;
}): FormsItem[] {
  if (input.assignments) {
    const at = (a: FormAssignment) =>
      Date.parse(a.submittedAt ?? a.dueAt ?? '') || 0;
    const open = input.assignments.filter((a) => a.state === 'open');
    const done = input.assignments.filter((a) => a.state === 'submitted');
    // Open: soonest deadline first (no deadline last); history: newest first.
    open.sort(
      (a, b) => (a.dueAt ? at(a) : Infinity) - (b.dueAt ? at(b) : Infinity),
    );
    done.sort((a, b) => at(b) - at(a));
    return [...open, ...done].map((a) => ({
      kind: 'assignment' as const,
      assignmentId: a.assignmentId,
      formKind: a.kind,
      title: a.title,
      state: a.state,
      dueAt: a.dueAt,
      submittedAt: a.submittedAt,
      overdue:
        a.state === 'open' &&
        a.dueAt !== null &&
        Date.parse(a.dueAt) <= input.now.getTime(),
    }));
  }
  const items: FormsItem[] = [];
  if (input.intakeAssignmentId)
    items.push({ kind: 'intake', assignmentId: input.intakeAssignmentId });
  const reminder = input.notices
    .filter(
      (n) =>
        (n.kind === 'checkin_reminder_day_of' ||
          n.kind === 'checkin_reminder_followup') &&
        n.dismissedAt === null &&
        isCurrentNotice(n) &&
        input.now.getTime() - Date.parse(n.createdAt) <= RECENT_MS,
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  if (reminder)
    items.push({
      kind: 'checkin',
      noticeId: reminder.noticeId,
      followup: reminder.kind === 'checkin_reminder_followup',
      createdAt: reminder.createdAt,
    });
  return items;
}
