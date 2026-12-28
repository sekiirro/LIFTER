import { describe, expect, it } from 'vitest';
import {
  sampleClients,
  sampleEntries,
  sampleFirstAnswers,
  sampleForms,
} from '../../../lib/forms-studio/fixtures';
import { applicable, standouts } from '../../../lib/forms-studio/review';
import { latestAnswers, yieldOf } from '../../../lib/forms-studio/yield';

const today = '2026-12-24';
const clients = sampleClients(today);
const forms = sampleForms(today, 'library');
const checkin = forms.find((f) => f.draft.id === 'checkin')!.draft.questions;
const first = forms.find((f) => f.draft.id === 'first-step')!.draft.questions;

describe('reading answers', () => {
  it('a "no" never opens its follow-up in the sample data', () => {
    for (const e of sampleFirstAnswers(clients, today, 'ar')) {
      const shown = applicable(first, e.answers);
      for (const q of first)
        if (q.when?.conditions.length === 1) {
          const c = q.when.conditions[0]!;
          if (c.operator === 'equals' && c.value === true)
            expect(shown.has(q.id)).toBe(e.answers[c.questionId] === true);
        }
    }
  });
  it('one unreadable answer does not hide which way the client went', () => {
    const shown = applicable(checkin, { pain: false, energy: 99 });
    expect(shown.has('painWhere')).toBe(false);
  });
  it('a clear drop stands out, a small one does not', () => {
    expect(
      standouts(checkin, { energy: 4 }, { energy: 7 }).find(
        (s) => s.questionId === 'energy',
      )?.why,
    ).toBe('down');
    expect(
      standouts(checkin, { energy: 6 }, { energy: 7 }).some(
        (s) => s.questionId === 'energy',
      ),
    ).toBe(false);
  });
  it('what a question brought back counts only the clients who were asked it', () => {
    const latest = latestAnswers(
      sampleEntries(clients, today, 'en'),
      'checkin',
    );
    expect(new Set(latest.map((e) => e.clientId)).size).toBe(latest.length);
    const hurt = latest.filter((e) => e.answers.pain === true).length;
    expect(
      yieldOf(
        checkin,
        checkin.find((q) => q.id === 'painLevel')!,
        latest,
        'en',
      )?.asked,
    ).toBe(hurt);
    expect(
      yieldOf(
        checkin,
        checkin.find((q) => q.id === 'pain')!,
        latest,
        'en',
      )?.asked,
    ).toBe(latest.length);
    expect(yieldOf(checkin, checkin[0]!, [], 'en')).toBeNull();
  });
});
