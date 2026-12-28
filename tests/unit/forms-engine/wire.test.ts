import { describe, expect, it } from 'vitest';
import { formOf, type StoredForm } from '../../../lib/forms-studio/wire';

const facts = { today: '2026-12-25', firstFormId: 'first' };
const stored = (more: Partial<StoredForm>): StoredForm => ({
  id: 'f',
  revision: 5,
  status: 'published',
  editedOn: '2026-12-24',
  liveVersion: 5,
  publishedOn: '2026-12-24',
  draft: {},
  live: null,
  ...more,
});
const rule = (more: object = {}) => ({
  audience: 'all_active_clients' as const,
  clientIds: [],
  trigger: 'recurring' as const,
  timing: { recurrence_interval_days: 7, client_deadline_days: 3 },
  version: 5,
  paused: false,
  since: '2026-12-01',
  ...more,
});

describe('a form as the studio holds it', () => {
  it('knows which version is sent, and whether the coach keeps it there', () => {
    expect(formOf(stored({ rule: rule() }), facts)).toMatchObject({ sends: 5 });
    expect(formOf(stored({ rule: rule() }), facts)).not.toHaveProperty(
      'behind',
    );
    const kept = formOf(
      stored({ rule: rule({ version: 3, follows: false }) }),
      facts,
    );
    expect(kept).toMatchObject({ behind: true, sends: 3, follows: false });
    // The first form always goes out as it was published last.
    expect(
      formOf(
        stored({
          id: 'first',
          rule: rule({ version: 3, trigger: 'onboarding' }),
        }),
        facts,
      ),
    ).not.toHaveProperty('behind');
  });

  it('remembers how a form was sent before, and which drafts may be deleted', () => {
    expect(formOf(stored({ before: 'weekly_checkin' }), facts)).toMatchObject({
      rule: null,
      before: 'checkin',
    });
    const draft = { liveVersion: undefined, status: 'draft' as const };
    expect(formOf(stored({ ...draft, removable: true }), facts)).toMatchObject({
      live: null,
      removable: true,
    });
    expect(formOf(stored(draft), facts)).not.toHaveProperty('removable');
  });
});
