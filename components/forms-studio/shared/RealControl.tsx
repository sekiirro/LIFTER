'use client';

/** The client's own control, from the one registry the client portal uses. `still` shows it without letting it act. */
import { getMessages } from '../../../lib/i18n';
import type { StaffFormQuestion } from '../../../lib/forms/staff-contracts';
import type { FormAnswer, FormAnswerSet } from '../../../lib/forms/types';
import type { Lang } from '../../../lib/forms-studio/dates';
import {
  QuestionControlRegistry,
  type RegistryQuestion,
} from '../../forms/intake-controls/QuestionControlRegistry';

const NOTHING: FormAnswerSet = {};
// An option written in one language only is still readable in the other while drafting.
const fill = (t: { en: string; ar: string }) => ({
  en: t.en || t.ar || '…',
  ar: t.ar || t.en || '…',
});
const asked = (x: StaffFormQuestion): RegistryQuestion => ({
  ...x,
  title: fill(x.label),
  ...(x.optionLabels ? { optionLabels: x.optionLabels.map(fill) } : {}),
});

export function RealControl({
  q,
  lang,
  value,
  answers = NOTHING,
  onChange,
  still = false,
  onCompanionChange,
  companions,
}: {
  q: StaffFormQuestion;
  lang: Lang;
  value?: FormAnswer;
  answers?: FormAnswerSet;
  onChange?: (v: FormAnswer | undefined) => void;
  still?: boolean;
  companions?: readonly StaffFormQuestion[];
  onCompanionChange?: (id: string, v: FormAnswer | undefined) => void;
}) {
  return (
    <div
      className="fr-real"
      data-cp=""
      data-still={still || undefined}
      inert={still}
      aria-hidden={still || undefined}
    >
      <QuestionControlRegistry
        question={asked(q)}
        companionQuestions={companions?.map(asked)}
        value={value}
        answers={answers}
        locale={lang}
        messages={getMessages(lang)}
        disabled={false}
        profileValue={
          q.type === 'computedAge'
            ? '27'
            : lang === 'ar'
              ? 'سلمى حسن'
              : 'Salma Hassan'
        }
        onChange={(v) => onChange?.(v)}
        onCompanionChange={onCompanionChange}
      />
    </div>
  );
}
