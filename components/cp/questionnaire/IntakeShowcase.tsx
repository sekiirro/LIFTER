'use client';

import { useMemo, type ReactNode } from 'react';
import type { LabeledQuestion } from '../../forms/QuestionFlow';
import { createMockFormsClientAdapter } from '../../../lib/forms/mock-client-adapter';
import type { Locale } from '../../../lib/design/preferences';
import { CpQuestionnaire } from './CpQuestionnaire';

/** Showcase only: real S14 starter questions + in-memory mock adapter (no I/O). */
export function IntakeShowcase({
  locale,
  questions,
  header,
  initialState,
}: {
  locale: Locale;
  questions: readonly LabeledQuestion[];
  header: ReactNode;
  initialState?: 'ready' | 'submitted' | 'conflict';
}) {
  const adapter = useMemo(() => createMockFormsClientAdapter(), []);
  return (
    <CpQuestionnaire
      key={initialState}
      locale={locale}
      header={header}
      questions={questions}
      adapter={adapter}
      assignmentId="showcase-intake"
      initialState={initialState}
      profileValues={{ B01: 'Heba Sami Nabil', B02: '1994-03-02' }}
    />
  );
}
