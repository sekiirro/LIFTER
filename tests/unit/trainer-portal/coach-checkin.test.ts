import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => null }) }));
vi.mock('../../../lib/auth/actor', () => ({
  getActor: async () => ({ userId: 'me' }),
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));
vi.mock('../../../lib/workforce/checkins', () => ({
  confirmTrainerCheckinFollowup: vi.fn(),
}));

import {
  formatCheckinAnswer,
  readCheckinQuestions,
} from '../../../lib/client-record/checkin-compare';
import { POST } from '../../../app/api/coach-checkin/route';

const WS = '00000000-0000-4000-8000-0000000000a1',
  NOW = '00000000-0000-4000-8000-0000000000c2',
  WAS = '00000000-0000-4000-8000-0000000000c1',
  CLIENT = '00000000-0000-4000-8000-0000000000d1';
const text = (en: string) => ({ en, ar: en });
const QUESTIONS = [
  {
    id: 'pain',
    sectionId: 's',
    type: 'singleChoice',
    required: true,
    label: text('Any pain?'),
    choices: ['no', 'yes'],
    optionLabels: [text('No'), text('Yes')],
  },
  {
    id: 'where',
    sectionId: 's',
    type: 'shortText',
    required: false,
    label: text('Where?'),
    when: {
      mode: 'all',
      conditions: [{ questionId: 'pain', operator: 'equals', value: 'yes' }],
    },
  },
];
const opened = (over: object = {}) => ({
  status: 'ok',
  row: {
    id: NOW,
    client_id: CLIENT,
    scheduled_at: '2026-12-30T22:30:00Z',
  },
  answers: { pain: 'yes', where: 'knee' },
  previous: { id: WAS, answers: { pain: 'no' } },
  history: [{ id: WAS, scheduled_at: '2026-12-23T22:30:00Z' }],
  ...over,
});
const forms = (over: object = {}) => ({
  status: 'ok',
  answers: { [NOW]: { form: 'f1:4' }, [WAS]: { form: 'f1:3' } },
  forms: {
    'f1:4': { questions: QUESTIONS },
    'f1:3': { questions: QUESTIONS },
  },
  ...over,
});
let item: unknown = null;
const answers = (a: unknown, b: unknown) =>
  rpc.mockImplementation(async (name: string) =>
    name === 'coach_checkin_open'
      ? a === 'denied'
        ? { data: null, error: { code: '42501' } }
        : { data: a, error: null }
      : name === 'coach_item_state'
        ? { data: item, error: null }
        : { data: b, error: null },
  );
const open = async (ref = NOW, site = 'same-origin') => {
  const r = await POST(
    new Request(`http://x/api/coach-checkin?workspace=${WS}&ref=${ref}`, {
      method: 'POST',
      headers: { 'sec-fetch-site': site },
    }),
  );
  return {
    status: r.status,
    cache: r.headers.get('cache-control'),
    body: await r.json(),
  };
};

beforeEach(() => rpc.mockReset());

describe('opening one check-in', () => {
  it('gives both weeks with the form each was sent in, and says what was not asked', async () => {
    item = {
      status: 'ok',
      state: 'open',
      client: CLIENT,
      mine: true,
      phone: '+20 100 0000000',
    };
    answers(opened(), forms());
    const got = await open();
    expect(got.body.state).toBe('open');
    expect(got.status).toBe(200);
    expect(got.cache).toBe('private, no-store');
    /* 00:30 in Cairo belongs to the new day. */
    expect(got.body.phone).toBe('+20 100 0000000');
    expect(got.body.now).toMatchObject({
      formId: 'f1',
      version: 4,
      on: '2026-12-31',
      skipped: [],
      answers: { where: 'knee' },
    });
    expect(got.body.was).toMatchObject({
      version: 3,
      on: '2026-12-24',
      skipped: ['where'],
    });
    expect(rpc).toHaveBeenCalledWith('coach_client_answers', {
      p_workspace_id: WS,
      p_client_id: CLIENT,
      p_ids: [NOW, WAS],
    });
  });
  it('a number that was not read is not "no number"', async () => {
    item = null;
    answers(opened(), forms());
    const got = await open();
    expect(got.status).toBe(200);
    expect(got.body).not.toHaveProperty('phone');
  });
  it('an older version answers with the words of its choice, not with its key', async () => {
    const old = {
      id: 'W2',
      type: 'single',
      label: text('Food?'),
      options: [{ id: 'b', label: { en: '5 days of 7', ar: '5 أيام من 7' } }],
    };
    answers(
      opened({ answers: { W2: 'b' }, previous: null }),
      forms({ forms: { 'f1:4': { questions: [old] } } }),
    );
    const { now } = (await open()).body,
      [q] = readCheckinQuestions({ questions: now.questions }, 'ar');
    expect(formatCheckinAnswer(q, now.answers.W2)).toBe('5 أيام من 7');
  });
  it('nothing before it is nothing before it', async () => {
    answers(opened({ previous: null }), forms());
    expect((await open()).body.was).toBeNull();
  });
  it('an earlier one that cannot be understood is a failure, never "nothing before"', async () => {
    answers(opened(), forms({ forms: { 'f1:4': { questions: QUESTIONS } } }));
    expect((await open()).status).toBe(503);
  });
  it('answers that did not come are a failure', async () => {
    answers(opened({ answers: null }), forms());
    expect((await open()).status).toBe(503);
  });
  it('the answer to another question is not shown', async () => {
    answers(opened({ row: { ...opened().row, id: WAS } }), forms());
    expect((await open()).status).toBe(503);
  });
  it('another site opens nothing', async () => {
    answers(opened(), forms());
    expect((await open(NOW, 'cross-site')).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
  it('gone, refused and nonsense are told apart, and nothing more is read', async () => {
    answers({ status: 'gone' }, forms());
    expect((await open()).body).toEqual({ status: 'gone' });
    answers('denied', forms());
    expect((await open()).status).toBe(403);
    expect(rpc).not.toHaveBeenCalledWith(
      'coach_client_answers',
      expect.anything(),
    );
    expect((await open('x')).status).toBe(400);
  });
});
