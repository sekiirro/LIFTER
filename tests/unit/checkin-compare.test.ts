import { describe, expect, it } from 'vitest';
import {
  compareCheckins,
  formatCheckinAnswer,
  readCheckinQuestions,
} from '../../lib/client-record/checkin-compare';

const snapshot = (extra: unknown[] = []) => ({
  questions: [
    {
      id: 'w',
      type: 'number',
      label: { en: 'Weight', ar: 'الوزن' },
      unit: { en: 'kg', ar: 'كجم' },
    },
    {
      id: 'sleep',
      type: 'singleChoice',
      label: { en: 'Sleep' },
      choices: ['good', 'bad'],
      optionLabels: [{ en: 'Good' }, { en: 'Bad' }],
    },
    { id: 'note', type: 'longText', label: { en: 'Notes' } },
    ...extra,
  ],
});
const form = (version: number, extra: unknown[] = [], formId = 'f1') => ({
  formId,
  version,
  questions: readCheckinQuestions(snapshot(extra), 'en'),
});

describe('check-in comparison', () => {
  it('resolves labels, units and option labels from the snapshot', () => {
    const qs = readCheckinQuestions(snapshot(), 'en');
    expect(qs.map((q) => q.label)).toEqual(['Weight', 'Sleep', 'Notes']);
    expect(formatCheckinAnswer(qs[1], 'good')).toBe('Good');
    expect(formatCheckinAnswer(qs[2], '   ')).toBeNull();
  });

  it('localizes stored choice keys while preserving legacy free text', () => {
    const questions = readCheckinQuestions(
      snapshot([
        {
          id: 'N01',
          type: 'singleChoice',
          label: { en: 'Nutrition goal' },
          choices: ['cut'],
          optionLabels: [{ en: 'Fat loss', ar: 'تنشيف' }],
          optionDescriptions: [{ en: 'Moderate fat loss', ar: 'وصف' }],
        },
      ]),
      'en',
    );
    const question = questions.find((item) => item.id === 'N01');
    expect(formatCheckinAnswer(question, 'cut')).toBe('Fat loss');
    expect(formatCheckinAnswer(question, 'Legacy free-text goal')).toBe(
      'Legacy free-text goal',
    );
    expect(question?.optionDescriptions).toEqual({ cut: 'Moderate fat loss' });
  });

  it('matches by question id and computes numeric deltas only for the same unit', () => {
    const result = compareCheckins(
      { answers: { w: 81.5, sleep: 'good', note: 'ok' }, form: form(1) },
      { answers: { w: 83, sleep: 'bad', note: 'ok' }, form: form(1) },
    );
    expect(
      result.comparable && result.items.map((i) => [i.id, i.state, i.delta]),
    ).toEqual([
      ['w', 'changed', -1.5],
      ['sleep', 'changed', null],
      ['note', 'unchanged', null],
    ]);
  });

  it('marks new, removed and missing questions across form versions', () => {
    const result = compareCheckins(
      {
        answers: { w: 80, extra: 'x' },
        form: form(2, [
          { id: 'extra', type: 'shortText', label: { en: 'Extra' } },
        ]),
      },
      { answers: { w: 81, sleep: 'good' }, form: form(1) },
    );
    expect(result.comparable).toBe(true);
    if (!result.comparable) return;
    expect(result.sameVersion).toBe(false);
    const byId = Object.fromEntries(result.items.map((i) => [i.id, i.state]));
    expect(byId).toMatchObject({
      w: 'changed',
      sleep: 'missing',
      extra: 'new',
    });
  });

  it('never compares across different forms or by label text', () => {
    expect(
      compareCheckins(
        { answers: { w: 1 }, form: form(1, [], 'a') },
        { answers: { w: 1 }, form: form(1, [], 'b') },
      ),
    ).toEqual({ comparable: false });
  });

  it('formats structured Intake answers human-readably with zero raw ref/UUID/snake_case', () => {
    const qs = readCheckinQuestions(
      {
        questions: [
          {
            id: 'muscles',
            type: 'multiChoice',
            label: { en: 'Weak points', ar: 'نقاط الضعف' },
            presentation: { renderer: 'anatomy' },
          },
          {
            id: 'fav_ex',
            type: 'multiChoice',
            label: { en: 'Favorite exercises', ar: 'التمارين المفضلة' },
            presentation: { renderer: 'tagInput' },
          },
          {
            id: 'chronic',
            type: 'boolean',
            label: { en: 'Chronic conditions', ar: 'أمراض مزمنة' },
          },
          {
            id: 'timing',
            type: 'derivedChoice',
            label: { en: 'Training timing', ar: 'توقيت التمرين' },
          },
        ],
      },
      'ar',
    );
    expect(formatCheckinAnswer(qs[0], ['front_delts', 'lats'])).toBe(
      'الكتف الأمامي، المجنص (اللاتس)',
    );
    expect(
      formatCheckinAnswer(qs[1], [
        'ref:11111111-2222-3333-4444-555555555555:Bench Press',
        'Custom Lift',
      ]),
    ).toBe('Bench Press، Custom Lift');
    expect(formatCheckinAnswer(qs[2], false)).toBe('لأ');
    expect(formatCheckinAnswer(qs[3], 'meal-2')).toBe('بعد الوجبة 2');
  });
});

describe('choices stored as { id, label }', () => {
  it('shows the words, not the id, and lets choices and optionLabels win', () => {
    const [q, old] = readCheckinQuestions(
      {
        questions: [
          {
            id: 'a',
            type: 'singleChoice',
            options: [{ id: 'b', label: { en: 'Better', ar: 'أحسن' } }, null],
          },
          {
            id: 'c',
            type: 'singleChoice',
            choices: ['b'],
            optionLabels: ['Kept'],
            options: [{ id: 'b', label: 'Other' }],
          },
        ],
      },
      'ar',
    );
    expect(formatCheckinAnswer(q, 'b')).toBe('أحسن');
    expect(old!.choices).toEqual({ b: 'Kept' });
  });
});
