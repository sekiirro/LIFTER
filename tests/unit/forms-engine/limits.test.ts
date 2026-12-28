import { describe, expect, it } from 'vitest';
import { withKind } from '../../../lib/forms/engine/kinds';
import { overLimit } from '../../../lib/forms/engine/tree';
import master from '../../../lib/forms/master-intake-definition.json';
import { freshForm } from '../../../lib/forms-studio/make';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';

const text = (t: string) => ({ ar: t, en: '' });
const base = freshForm('f');
const question = (id: string, more: Partial<StaffFormQuestion> = {}) => ({
  ...withKind(
    {
      id,
      sectionId: base.sections[0]!.id,
      label: text('سؤال'),
      required: false,
      type: 'shortText',
    } as StaffFormQuestion,
    'one',
  ),
  ...more,
});
const form = (...questions: StaffFormQuestion[]): StaffFormDraft => ({
  ...base,
  questions,
});

describe('the limits of a stored form', () => {
  it('lets the longest form we ship through', () => {
    expect(
      overLimit({
        ...base,
        ...(structuredClone(master) as unknown as Partial<StaffFormDraft>),
      }),
    ).toBeNull();
  });
  it('counts text in bytes, the way the database does', () => {
    expect(
      overLimit(form(question('a', { label: text('ك'.repeat(2048)) }))),
    ).toBeNull();
    expect(
      overLimit(form(question('a', { label: text('ك'.repeat(2049)) }))),
    ).toBe('words');
    expect(overLimit({ ...base, title: text('x'.repeat(4097)) })).toBe('words');
  });
  it('stops at fifty options and sixteen conditions', () => {
    const options = (n: number) => ({
      choices: Array.from({ length: n }, (_, i) => `o${i}`),
      optionLabels: Array.from({ length: n }, (_, i) => text(`${i}`)),
    });
    expect(overLimit(form(question('a', options(50))))).toBeNull();
    expect(overLimit(form(question('a', options(51))))).toBe('options');
    const when = (n: number) => ({
      when: {
        mode: 'any' as const,
        conditions: Array.from({ length: n }, (_, i) => ({
          questionId: 'a',
          operator: 'equals' as const,
          value: `o${i}`,
        })),
      },
    });
    expect(
      overLimit(form(question('a', options(50)), question('b', when(16)))),
    ).toBeNull();
    expect(
      overLimit(form(question('a', options(50)), question('b', when(17)))),
    ).toBe('conditions');
  });
  it('stops before the whole form is larger than the database takes', () => {
    const heavy = (n: number) =>
      form(
        ...Array.from({ length: n }, (_, i) =>
          question(`q${i}`, {
            label: { ar: 'ك'.repeat(2000), en: 'k'.repeat(4000) },
          }),
        ),
      );
    expect(overLimit(heavy(12))).toBeNull();
    expect(overLimit(heavy(20))).toBe('size');
  });
});
