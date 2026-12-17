'use client';

import { useState } from 'react';
import { QuestionControl } from '../../forms/QuestionFlow';
import type { Locale } from '../../../lib/design/preferences';
import { setClientAnswer } from '../../../lib/forms/client-answer-state';
import { evaluateProgression } from '../../../lib/forms/progression';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';
import {
  flattenApplicability,
  type FormAnswerSet,
} from '../../../lib/forms/validation';
import { getMessages } from '../../../lib/i18n';
import { localized } from './form-labels';

export function StudioRuleTester({
  form,
  question,
  locale,
  onMove,
}: {
  form: StaffFormDraft;
  question: StaffFormQuestion;
  locale: Locale;
  onMove?: (sourceId: string, targetId: string) => void;
}) {
  const m = getMessages(locale);
  const ar = locale === 'ar';
  const [answers, setAnswers] = useState<FormAnswerSet>({});
  const conditions = flattenApplicability(question.when);
  const sources = form.questions.filter(({ id }) =>
    conditions.some(({ questionId }) => questionId === id),
  );
  const at = form.questions.findIndex(({ id }) => id === question.id);
  const forward = sources.filter(
    ({ id }) => form.questions.findIndex((item) => item.id === id) > at,
  );
  const dependents = form.questions.filter(({ when }) =>
    flattenApplicability(when).some(
      ({ questionId }) => questionId === question.id,
    ),
  );
  const runtime = form.questions.map(({ label, ...rest }) => {
    void label;
    return rest;
  });
  const sample = Object.fromEntries(
    Object.entries(answers).filter(([id]) =>
      sources.some((source) => source.id === id),
    ),
  );
  const evaluated = evaluateProgression({
    questions: runtime,
    answers: sample,
  });
  return (
    <div className="fs-logic-tester">
      {forward.map((source) => (
        <p className="fs-banner" key={source.id}>
          <bdi>{localized(source.label, locale)}</bdi> ·{' '}
          {ar
            ? 'السؤال ده موجود بعد السؤال الحالي.'
            : 'This source comes after the current question.'}{' '}
          {onMove && (
            <button
              className="fs-link"
              type="button"
              onClick={() => onMove(source.id, question.id)}
            >
              {ar ? 'انقله قبله' : 'Move before this question'}
            </button>
          )}
        </p>
      ))}
      {sources.length > 0 && (
        <details>
          <summary>{ar ? 'جرّب المنطق' : 'Logic tester'}</summary>
          <div className="fs-inspector-fields">
            {sources.map((source) => (
              <div key={source.id}>
                <strong>
                  <bdi>{localized(source.label, locale)}</bdi>
                </strong>
                <QuestionControl
                  question={{
                    ...source,
                    title: {
                      en: localized(source.label, 'en'),
                      ar: localized(source.label, 'ar'),
                    },
                  }}
                  messages={m}
                  locale={locale}
                  value={sample[source.id]}
                  answers={sample}
                  profileValue={undefined}
                  disabled={false}
                  onChange={(value) =>
                    setAnswers((current) =>
                      setClientAnswer(current, source.id, value),
                    )
                  }
                />
              </div>
            ))}
            <p role="status">
              {evaluated.errors.length > 0
                ? ar
                  ? 'راجع القاعدة وإجابات الاختبار.'
                  : 'Check the rule and sample answers.'
                : evaluated.applicableQuestionIds.includes(question.id)
                  ? ar
                    ? 'ظاهر'
                    : 'Shown'
                  : ar
                    ? 'مخفي'
                    : 'Hidden'}
            </p>
          </div>
        </details>
      )}
      {dependents.length > 0 && (
        <div>
          <strong>{ar ? 'أسئلة بتعتمد عليه' : 'Dependent questions'}</strong>
          <ul>
            {dependents.map((item) => (
              <li key={item.id}>
                <bdi>{localized(item.label, locale)}</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
