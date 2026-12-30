import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  CheckinsPanel,
  type CheckinsCopy,
} from '../../components/client-record/CheckinsPanel';
import type { CheckinRow } from '../../lib/client-record/shape';

vi.mock('../../app/(app)/actions', () => ({ signOut: vi.fn() }));

/** Each date on the Check-ins panel has one source field and is shown in Africa/Cairo. */

const copy = {
  title: 'Check-ins',
  scheduled: 'Scheduled',
  submitted: 'Submitted',
  due: 'Review due',
  reviewedAt: 'Reviewed at',
  notSubmitted: 'Not submitted yet',
  compare: {},
  fieldLabels: {},
  state: { pending: 'Pending', reviewed: 'Reviewed', none: '' },
  form: {
    Scheduled: 'Scheduled',
    'Awaiting Client': 'Awaiting client',
    Submitted: 'Submitted',
  },
} as unknown as CheckinsCopy;

// Three different instants so a label reading the wrong field cannot pass.
const submitted: CheckinRow = {
  assignmentId: 'a',
  scheduledAt: '2026-12-09T21:48:00Z', // Cairo: Dec 9, 11:48 PM
  submittedAt: '2026-12-06T21:48:00Z', // Cairo: Dec 6, 11:48 PM
  followupDueAt: '2026-12-07T21:48:00Z', // Cairo: Dec 7, 11:48 PM
  reviewedAt: '2026-12-07T22:10:00Z', // Cairo: Dec 8, 12:10 AM
  formStatus: 'Submitted',
  followupStatus: 'Followed Up',
};

const waiting: CheckinRow = {
  assignmentId: 'b',
  scheduledAt: '2026-12-13T22:30:00Z', // Cairo: Dec 14, 12:30 AM
  submittedAt: null,
  followupDueAt: null,
  formStatus: 'Awaiting Client',
  followupStatus: 'Pending',
};

// Server render takes the desktop branch: list plus the default selection's detail.
function render(row: CheckinRow, locale: 'en' | 'ar' = 'en') {
  const html = renderToStaticMarkup(
    createElement(CheckinsPanel, {
      rows: [row],
      measurements: [],
      copy,
      locale,
      capped: false,
      renderAction: {},
      forms: {},
    }),
  );
  return html
    .replace(/<[^>]+>/g, '|')
    .replace(/\|+/g, '|')
    .replace(/[\u2067\u2069]/g, '')
    .replace(/\u202f/g, ' ');
}

describe('CheckinsPanel dates', () => {
  it('dates a submitted check-in by submittedAt in the list and header', () => {
    const text = render(submitted);
    expect(text).toContain('|Dec 6, 2026|Submitted|');
    expect(text).toContain('|Submitted|Dec 6, 2026, 11:48 PM|');
    // scheduledAt is not shown anywhere once the client has submitted.
    expect(text).not.toContain('Dec 9');
  });

  it('labels review due and reviewed with their own Cairo instants', () => {
    const text = render(submitted);
    expect(text).toContain('|Review due|Dec 7, 2026, 11:48 PM|');
    expect(text).toContain('|Reviewed at|Dec 8, 2026, 12:10 AM|');
  });

  it('shows only a labelled Cairo scheduled day before submission', () => {
    const text = render(waiting);
    expect(text).toContain('|Scheduled · |Dec 14, 2026|Awaiting client|');
    expect(text).toContain('|Awaiting client|Scheduled · |Dec 14, 2026|');
    expect(text).toContain('|Submitted|Not submitted yet|');
    expect(text).toContain('|Review due|—|');
    expect(text).not.toContain('12:30');
  });

  it('uses the same fields in Arabic with Western digits', () => {
    const text = render(submitted, 'ar');
    expect(text).toContain('6 ديسمبر 2026');
    expect(text).toContain('7 ديسمبر 2026');
    expect(text).not.toContain('9 ديسمبر');
    expect(text).not.toMatch(/[٠-٩]/);
  });
});
