'use client';

/** What stands between a form and its clients: what is missing, what is in one language, and what would change for them. */
import { useMemo } from 'react';
import {
  changesBetween,
  issuesOf,
  untranslated,
  type Issue,
} from '../../../lib/forms-studio/check';
import type { StudioForm } from '../../../lib/forms-studio/model';
import { same } from '../../../lib/forms-studio/same';
import { useLate } from './late';

export const issueText = (code: Issue['code'], ar: boolean): string =>
  ({
    empty: ar ? 'السؤال فاضي' : 'This question is empty',
    options: ar ? 'محتاج اختيارين على الأقل' : 'Needs at least two options',
    'option-empty': ar ? 'فيه اختيار فاضي' : 'An option is empty',
    order: ar
      ? 'لازم ييجي بعد السؤال اللي بيعتمد عليه'
      : 'Must come after the question it depends on',
    title: ar ? 'الاستمارة من غير اسم' : 'The form has no name',
    section: ar ? 'القسم من غير اسم' : 'The section has no name',
    'no-questions': ar
      ? 'اكتب سؤال واحد على الأقل'
      : 'Write at least one question',
    adherence: ar
      ? 'المتابعة الأسبوعية محتاجة سؤالين الالتزام (0–10)'
      : 'A weekly check-in needs both commitment questions (0–10)',
    setup: ar ? 'فيه حاجة ناقصة في الإجابة' : 'The answer needs setting up',
    loose: ar ? 'الشرط محتاج يتظبط' : 'The condition needs another look',
  })[code];

/** Checking a whole form is work, so it follows a keystroke behind the words. */
export function useFormHealth(now: StudioForm) {
  const form = useLate(now);
  return useMemo(() => {
    const issues = issuesOf(form.draft, { checkin: form.role === 'checkin' });
    const missing = untranslated(form.draft);
    const changes = changesBetween(form.live, form.draft);
    const titleChanged =
      form.live &&
      !same(
        [form.live.title, form.live.sections],
        [form.draft.title, form.draft.sections],
      );
    return {
      issues,
      missing,
      changes,
      dirty:
        !form.live ||
        changes.length > 0 ||
        Boolean(titleChanged) ||
        // Publishing the same words again is what lets clients in.
        Boolean(form.shut),
    };
  }, [form]);
}
