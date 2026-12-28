import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BirthDateStep } from '../../components/cp/questionnaire/BirthDateStep';
import { CpClientForm } from '../../components/cp/questionnaire/CpClientForm';
import { Picker } from '../../components/forms-studio/Picker';
import { accountField, needsBirthDate } from '../../lib/forms/account-link';
import { detect } from '../../lib/forms/engine/detect';
import {
  KINDS,
  kindOf,
  takenKinds,
  withKind,
  type KindId,
} from '../../lib/forms/engine/kinds';
import {
  duplicateMany,
  insertQuestions,
  settleFollowUps,
} from '../../lib/forms/engine/tree';
import master from '../../lib/forms/master-intake-definition.json';
import { createMockFormsClientAdapter } from '../../lib/forms/mock-client-adapter';
import { createAuthorizedFormsClientAdapter } from '../../lib/forms/authorized-client-adapter';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../lib/forms/staff-contracts';
import { validateFormDefinition } from '../../lib/forms/validation';

vi.mock('../../components/forms-studio/shared/studio', () => ({
  useWords: () => ({ ar: false, lang: 'en' }),
}));

const plain = (id: string, more: Partial<StaffFormQuestion> = {}) =>
  ({
    id,
    sectionId: 's1',
    label: { en: `Words of ${id}`, ar: `كلام ${id}` },
    required: false,
    ...KINDS.short.shape(),
    ...more,
  }) as StaffFormQuestion;
const form = (...questions: StaffFormQuestion[]) =>
  ({
    id: 'f',
    title: { en: 'Form', ar: 'استمارة' },
    sections: [{ id: 's1', title: { en: 'One', ar: 'واحد' } }],
    questions,
  }) as unknown as StaffFormDraft;
const name = withKind(plain('B01'), 'profile');
const age = withKind(plain('B02'), 'age');
const spot = { sectionId: 's1', beforeId: null, parentId: null };

describe('a question linked to the account', () => {
  it('is known by its type and field, whatever it says, wherever it stands', () => {
    expect(accountField(name)).toBe('fullName');
    expect(accountField(age)).toBe('dateOfBirth');
    expect(
      accountField({ ...name, id: 'x', label: { en: '?', ar: '؟' } } as never),
    ).toBe('fullName');
    expect(accountField(plain('B01'))).toBeNull();
    expect(accountField({ type: 'profileText' } as never)).toBeNull();
    expect(
      (master.questions as never[]).map(accountField).filter(Boolean),
    ).toEqual(['fullName', 'dateOfBirth']);
  });

  it('is made whole by the studio: a stored form that publishes', () => {
    for (const q of [name, age]) {
      expect(q.required).toBe(false);
      expect(kindOf(q).id).toBe(q === name ? 'profile' : 'age');
    }
    const runtime = [name, age, plain('goal')].map(
      ({ label, ...q }) => (void label, q),
    );
    expect(validateFormDefinition(runtime as never)).toEqual([]);
  });

  it('keeps its id and words when a question becomes linked, and loses the link when it becomes something else', () => {
    const asked = plain('old-name', { required: true, charLimit: 40 });
    const linked = withKind(asked, 'profile');
    expect(linked).toMatchObject({
      id: 'old-name',
      label: asked.label,
      type: 'profileText',
      profileField: 'fullName',
      required: false,
    });
    expect(linked).not.toHaveProperty('charLimit');
    const back = withKind(linked, 'short');
    expect(back).toMatchObject({ id: 'old-name', type: 'shortText' });
    expect(back).not.toHaveProperty('profileField');
    expect(withKind(age, 'number')).not.toHaveProperty('dateOfBirthField');
  });

  it('has room for one of each: a copy in the same form is an ordinary question', () => {
    const copied = duplicateMany(form(name, age, plain('goal')), [
      'B01',
      'B02',
    ])!;
    const fields = copied.form.questions.map(accountField).filter(Boolean);
    expect(fields).toEqual(['fullName', 'dateOfBirth']);
    const [first, second] = copied.ids.map((id) =>
      copied.form.questions.find((q) => q.id === id)!,
    );
    expect(first).toMatchObject({ type: 'shortText', label: name.label });
    expect(second).toMatchObject({ type: 'number', label: age.label });
    expect(new Set(copied.form.questions.map((q) => q.id)).size).toBe(5);
  });

  it('has no answer to wait for: what depended on it stands alone, and the form still stores', () => {
    const asked = (questionId: string) => ({
      questionId,
      operator: 'isAnswered' as const,
    });
    const only = plain('only', {
      when: { mode: 'all', conditions: [asked('B02')] },
    });
    const both = plain('both', {
      when: { mode: 'all', conditions: [asked('B02'), asked('goal')] },
    });
    for (const source of [age, withKind(plain('B02'), 'note')]) {
      const settled = settleFollowUps(
        form(source, plain('goal'), only, both),
        'B02',
        plain('B02'),
      );
      expect(settled.changed).toEqual(['only', 'both']);
      expect(settled.form.questions[2]).not.toHaveProperty('when');
      expect(settled.form.questions[3]!.when!.conditions).toEqual([
        asked('goal'),
      ]);
    }
  });

  it('stays linked in another form, with its id when that is free', () => {
    const other = insertQuestions(form(plain('goal')), [name, age], spot)!;
    expect(other.ids).toEqual(['B01', 'B02']);
    const crowded = insertQuestions(form(plain('B01')), [name], spot)!;
    expect(crowded.ids[0]).not.toBe('B01');
    expect(
      accountField(
        crowded.form.questions.find((q) => q.id === crowded.ids[0])!,
      ),
    ).toBe('fullName');
  });
});

describe('writing it', () => {
  const kinds = (texts: string[], taken?: ReadonlySet<KindId>) =>
    texts.map((t) => detect(t, undefined, taken).kind);
  it('understands a line that asks for the name or the age, in both languages', () => {
    expect(
      kinds([
        'الاسم',
        'الاسم الثلاثي',
        'الاسم بالكامل:',
        'اسمك إيه؟',
        'Full name',
        'Full name (three parts)',
        'What is your name?',
        'ismak eh',
      ]),
    ).toEqual(Array(8).fill('profile'));
    expect(
      kinds([
        'السن',
        'العمر',
        'سنك كام؟',
        'عمرك كام',
        'عندك كام سنة؟',
        'Age',
        'How old are you?',
      ]),
    ).toEqual(Array(7).fill('age'));
  });

  it('leaves other names and ages alone', () => {
    for (const t of [
      'اسم الدوا اللي بتاخده',
      'اسم الجيم',
      'أسماء المكملات',
      'سن اليأس بدأ؟',
      'بتتمرن من كام سنة؟',
      'Name of your gym',
      'What age did you start training?',
      'Names of your supplements',
      'Average steps',
    ])
      expect(['profile', 'age']).not.toContain(detect(t).kind);
  });

  it('knows a follow-up asks about somebody else', () => {
    for (const [first, then] of [
      ['Do you have a coach?', 'Name'],
      ['عندك أولاد؟', 'السن'],
    ] as const)
      expect(['profile', 'age']).not.toContain(
        detect(then, { en: first, ar: first }).kind,
      );
  });

  it('keeps a birth date a date and shows the age beside it', () => {
    for (const t of ['تاريخ الميلاد', 'تاريخ ميلادك', 'Date of birth']) {
      expect(detect(t).kind).toBe('date');
      expect(detect(t).others).toContain('age');
    }
  });

  it('does not offer what the form has already', () => {
    const taken = takenKinds([name, age]);
    expect([...taken]).toEqual(['profile', 'age']);
    expect([...takenKinds([name, age], 'B01')]).toEqual(['age']);
    expect(kinds(['الاسم الثلاثي', 'السن'], taken)).not.toEqual(
      expect.arrayContaining(['profile']),
    );
    expect(kinds(['السن', 'How old are you?'], taken)).not.toContain('age');
    expect(detect('تاريخ الميلاد', undefined, taken).others).not.toContain(
      'age',
    );
  });

  it('is in the picker, and closed there once it is used', () => {
    const html = (taken?: ReadonlySet<KindId>) =>
      renderToStaticMarkup(
        <Picker fits={[]} taken={taken} onPick={() => {}} />,
      );
    expect(html()).toContain('From their account');
    expect(html()).not.toContain('disabled');
    expect(html(new Set<KindId>(['age'])).match(/disabled=""/g)).toHaveLength(
      1,
    );
    expect(html(new Set<KindId>(['age']))).toContain('Already in this form');
  });
});

describe('a birth date that registration does not have', () => {
  const asks = [name, age];
  it('is owed only when the form always asks for the age', () => {
    expect(needsBirthDate(asks, null)).toBe(true);
    expect(needsBirthDate(asks, '1999-03-02')).toBe(false);
    expect(needsBirthDate([name], null)).toBe(false);
    expect(
      needsBirthDate([{ ...age, when: { mode: 'all' } as never }], null),
    ).toBe(false);
  });

  const loaded = (asksBirthDate?: boolean) => ({
    status: 'loaded' as const,
    questions: [name, age, plain('goal')].map(({ label, ...q }) => ({
      ...q,
      title: label,
    })) as never,
    initialAnswers: {},
    initialRevision: 1,
    initialState: 'ready' as const,
    history: [],
    relationshipActive: true,
    profileValues: { B01: 'Salma Hassan Ali' },
    ...(asksBirthDate ? { asksBirthDate } : {}),
  });
  const screen = (asksBirthDate: boolean, real = true) =>
    renderToStaticMarkup(
      <CpClientForm
        assignmentId="a"
        locale="en"
        assignment={loaded(asksBirthDate)}
        adapter={{
          ...createMockFormsClientAdapter(),
          ...(real
            ? { giveBirthDate: async () => ({ status: 'error' as const }) }
            : {}),
        }}
      />,
    );
  it('is asked for before the questions, with the name already known', () => {
    const html = screen(true);
    expect(html).toContain('data-step="birth-date"');
    expect(html).toContain('What is your date of birth?');
    expect(html).toContain('Salma Hassan Ali');
    expect(html).not.toContain('Words of goal');
  });
  it('is not asked for when it is there, nor in a preview that has nowhere to keep it', () => {
    for (const html of [screen(false), screen(true, false)]) {
      expect(html).not.toContain('data-step="birth-date"');
      expect(html).toContain('Words of goal');
    }
  });
  it('speaks Egyptian Arabic, and says what happens to the date', () => {
    const html = renderToStaticMarkup(
      <BirthDateStep
        assignmentId="a"
        locale="ar"
        title="خطوتك الأولى"
        give={async () => ({ status: 'error' })}
        onGiven={() => {}}
      />,
    );
    expect(html).toContain('تاريخ ميلادك إيه؟');
    expect(html).toContain('هيتحفظ في حسابك');
  });

  it('is sent alone, and the date that counts comes back', async () => {
    const calls: [string, unknown][] = [];
    const answers = [
      { status: 'saved', dateOfBirth: '1996-02-29' },
      { status: 'kept', dateOfBirth: '1990-01-01' },
      { status: 'invalid' },
      { status: 'unavailable' },
    ];
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
      calls.push([url, JSON.parse(init.body)]);
      return new Response(JSON.stringify(answers.shift()));
    });
    const give = () =>
      createAuthorizedFormsClientAdapter().giveBirthDate!({
        assignmentId: 'a b',
        dateOfBirth: '1996-02-29',
      });
    expect(await give()).toEqual({
      status: 'saved',
      dateOfBirth: '1996-02-29',
    });
    expect(await give()).toEqual({
      status: 'saved',
      dateOfBirth: '1990-01-01',
    });
    expect(await give()).toEqual({ status: 'invalid' });
    expect(await give()).toEqual({ status: 'error' });
    expect(calls[0]).toEqual([
      '/api/forms/assignments/a%20b/birth-date',
      { date_of_birth: '1996-02-29' },
    ]);
    vi.unstubAllGlobals();
  });
});

describe('one place decides', () => {
  it('no page or form compares the linked types by hand to fill a value in', () => {
    const prefill = readFileSync('lib/forms/profile-prefill.ts', 'utf8');
    expect(prefill).toContain('accountField(question)');
    expect(prefill).not.toMatch(/'profileText'|'computedAge'/);
  });
});
