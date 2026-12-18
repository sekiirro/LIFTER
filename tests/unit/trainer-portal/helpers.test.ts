import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { blankDraft, addQuestion } from '../../../lib/forms/builder-model';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { labelAnswers } from '../../../lib/trainer-portal/checkin-answers';
import { publishReadiness } from '../../../lib/trainer-portal/forms-readiness';
import {
  minorToDecimal,
  parseMeMonth,
  shiftMonth,
} from '../../../lib/trainer-portal/me-load';

const bi = (en: string, ar: string) => ({ en, ar });

function formWith(label: { en: string; ar: string }): StaffFormDraft {
  const base: StaffFormDraft = {
    ...blankDraft('f1'),
    title: bi('Weekly', 'أسبوعي'),
    sections: [{ id: 's1', title: bi('Progress', 'التقدم') }],
  };
  const added = addQuestion(base, 's1', 'number');
  if (!added.ok) throw new Error('add failed');
  return {
    ...added.form,
    questions: added.form.questions.map((q) => ({ ...q, label })),
  };
}

describe('publishReadiness (T8)', () => {
  it('is ready when every text has English and Arabic', () => {
    const r = publishReadiness(formWith(bi('Weight', 'الوزن')));
    expect(r).toMatchObject({ ready: true, missingAr: 0, missingEn: 0 });
  });
  it('counts missing Arabic and points at the question', () => {
    const form = formWith(bi('Weight', ''));
    const r = publishReadiness(form);
    expect(r.ready).toBe(false);
    expect(r.missingAr).toBe(1);
    expect(r.firstQuestionId).toBe(form.questions[0]!.id);
  });
  it('is not ready with no questions', () => {
    const empty: StaffFormDraft = {
      ...blankDraft('f2'),
      title: bi('A', 'أ'),
      sections: [{ id: 's1', title: bi('S', 'س') }],
    };
    expect(publishReadiness(empty).ready).toBe(false);
  });
});

describe('labelAnswers (T9-1)', () => {
  const snapshot = {
    questions: [
      { id: 'w', label: { en: 'Weight', ar: 'الوزن' } },
      {
        id: 'mood',
        label: { en: 'Mood', ar: 'المزاج' },
        options: [{ id: 'good', label: { en: 'Good', ar: 'كويس' } }],
      },
    ],
  };
  it('labels from the answered version, localizes options, and computes numeric deltas', () => {
    const lines = labelAnswers(
      { w: '81.5', mood: 'good', extra: 'x' },
      snapshot,
      { w: '82' },
      'ar',
    );
    expect(lines.map((l) => l.label)).toEqual(['الوزن', 'المزاج', 'extra']);
    expect(lines[0]).toMatchObject({
      value: '81.5',
      previous: '82',
      delta: -0.5,
    });
    expect(lines[1]).toMatchObject({
      value: 'كويس',
      previous: null,
      delta: null,
    });
  });

  it('formats new choice keys and retains legacy N01 free text', () => {
    const lines = labelAnswers(
      { N01: 'cut', legacy: 'Legacy free-text goal' },
      {
        questions: [
          {
            id: 'N01',
            label: { en: 'Nutrition goal' },
            choices: ['cut'],
            optionLabels: [{ en: 'Fat loss', ar: 'تنشيف' }],
          },
        ],
      },
      null,
      'en',
    );
    expect(lines.map((line) => line.value)).toEqual([
      'Fat loss',
      'Legacy free-text goal',
    ]);
  });
});

describe('My work month parsing (T10-1)', () => {
  const now = Date.UTC(2026, 11, 14, 10);
  it('accepts the last 12 months only', () => {
    expect(parseMeMonth('2026-11', now)).toBe('2026-11-01');
    expect(parseMeMonth('2026-01', now)).toBe('2026-01-01');
    expect(parseMeMonth('2025-12', now)).toBe('2026-12-01');
    expect(parseMeMonth('2027-01', now)).toBe('2026-12-01');
    expect(parseMeMonth('junk', now)).toBe('2026-12-01');
  });
  it('shifts across years', () => {
    expect(shiftMonth('2026-01-01', -1)).toBe('2025-12-01');
    expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01');
  });
});

describe('minorToDecimal (TP-BG-10)', () => {
  it('converts minor units without floating point', () => {
    expect(minorToDecimal('150000')).toBe('1500.00');
    expect(minorToDecimal('5')).toBe('0.05');
    expect(minorToDecimal('-25000')).toBe('-250.00');
    expect(minorToDecimal('0')).toBe('0.00');
    expect(minorToDecimal(null)).toBeNull();
    expect(minorToDecimal('1.5')).toBeNull();
  });
});
