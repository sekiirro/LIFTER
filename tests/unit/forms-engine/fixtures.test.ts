import { expect, it } from 'vitest';
import {
  sampleClients,
  sampleEntries,
  sampleForms,
} from '../../../lib/forms-studio/fixtures';
import { issuesOf, untranslated } from '../../../lib/forms-studio/check';
import { answerText, standouts } from '../../../lib/forms-studio/review';
import { validateFormDefinition } from '../../../lib/forms/validation';
import { validateAnswerSet } from '../../../lib/forms/validation';

const today = '2026-12-24';
const forms = sampleForms(today, 'extreme');
const strip = (questions: (typeof forms)[number]['draft']['questions']) =>
  questions.map(({ label: _l, ...q }) => {
    void _l;
    return JSON.parse(JSON.stringify(q));
  });
it('every published sample passes the product validator', () => {
  for (const f of forms)
    if (f.live)
      expect([
        f.draft.id,
        validateFormDefinition(strip(f.draft.questions)),
        issuesOf(f.draft, { checkin: f.role === 'checkin' }),
      ]).toEqual([f.draft.id, [], []]);
});
it('the Ramadan draft shows real problems', () => {
  const r = forms.find((f) => f.draft.id === 'ramadan')!.draft;
  expect(issuesOf(r).map((i) => i.code)).toEqual(['option-empty']);
  expect(untranslated(r).length).toBeGreaterThan(8);
});
it('sample answers are answers a client could really submit', () => {
  const clients = sampleClients(today);
  const q = forms.find((f) => f.draft.id === 'checkin')!.draft.questions;
  const entries = sampleEntries(clients, today, 'ar').filter(
    (e) => e.answeredOn,
  );
  expect(entries.length).toBeGreaterThan(100);
  for (const e of entries)
    expect([
      e.id,
      validateAnswerSet(strip(q), e.answers).map((i) => i.code),
    ]).toEqual([e.id, []]);
  const now = entries.filter((e) => e.state === 'new');
  expect(
    now.flatMap((e) => standouts(q, e.answers, null)).length,
  ).toBeGreaterThan(3);
  expect(
    answerText(
      q.find((x) => x.id === 'sleepHours')!,
      450,
      'ar',
    ),
  ).toBe('7 ساعات ونص');
});
