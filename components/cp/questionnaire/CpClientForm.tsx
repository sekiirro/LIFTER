'use client';

import { AnimatePresence } from 'motion/react';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { Locale } from '../../../lib/design/preferences';
import { accountField } from '../../../lib/forms/account-link';
import type { ClientAssignmentResult } from '../../../lib/forms/client-assignment';
import { buildProfilePrefill } from '../../../lib/forms/profile-prefill';
import { createAuthorizedFormsClientAdapter } from '../../../lib/forms/authorized-client-adapter';
import type { FormsClientAdapter } from '../../forms/QuestionFlow';
import { getMessages } from '../../../lib/i18n';
import { IntakeIntro } from '../kitchen/IntakeIntro';
import { BirthDateStep } from './BirthDateStep';
import { CpQuestionnaire } from './CpQuestionnaire';

/**
 * Real-route wrapper: same adapter and props as AuthorizedClientForm, CP view.
 * `introOnSubmit` (pending intake only) plays the P6-1 intro after the server
 * confirmed the first submission, then hands off to the plans kitchen.
 * A staff preview runs this same wrapper with its own in-memory `adapter`
 * and `onContinue`, so what is tried is what the client gets.
 */
export function CpClientForm({
  assignmentId,
  locale,
  assignment,
  header,
  introOnSubmit = false,
  adapter: given,
  onSubmitted: tell,
  onContinue,
}: {
  assignmentId: string;
  locale: Locale;
  assignment: Extract<ClientAssignmentResult, { status: 'loaded' }>;
  header?: ReactNode;
  introOnSubmit?: boolean;
  /** Where answers go. The default is the client's own authorized server adapter. */
  adapter?: FormsClientAdapter;
  onSubmitted?: () => void;
  /** What follows the intro. The default opens the client's home. */
  onContinue?: () => void;
}) {
  const adapter = useMemo(
    () => given ?? createAuthorizedFormsClientAdapter(),
    [given],
  );
  const router = useContext(AppRouterContext);
  const [intro, setIntro] = useState(false);
  const onSubmitted = useCallback(() => {
    if (introOnSubmit) setIntro(true);
    tell?.();
  }, [introOnSubmit, tell]);
  useEffect(() => {
    if (intro && !onContinue) router?.prefetch('/home');
  }, [intro, onContinue, router]);
  const toKitchen = useCallback(() => {
    if (onContinue) {
      setIntro(false);
      onContinue();
      return;
    }
    router?.push('/home');
  }, [onContinue, router]);
  // Registration without a birth date: given once, before the questions, and from then on it is the client's age here too.
  const [born, setBorn] = useState<string | null>(null);
  const profileValues = useMemo(
    () =>
      born
        ? {
            ...assignment.profileValues,
            ...buildProfilePrefill(
              assignment.questions,
              { fullName: '', dateOfBirth: born },
              new Date(),
            ),
          }
        : assignment.profileValues,
    [assignment, born],
  );
  if (assignment.asksBirthDate && !born && adapter.giveBirthDate) {
    const named = assignment.questions.find(
      (question) => accountField(question) === 'fullName',
    );
    return (
      <BirthDateStep
        assignmentId={assignmentId}
        locale={locale}
        header={header}
        title={
          assignment.formTitle?.[locale]?.trim() ||
          getMessages(locale)['forms.title']
        }
        clientName={named && assignment.profileValues[named.id]}
        give={adapter.giveBirthDate}
        onGiven={setBorn}
      />
    );
  }
  return (
    <>
      <CpQuestionnaire
        locale={locale}
        header={header}
        formTitle={assignment.formTitle}
        sections={assignment.sections}
        questions={assignment.questions}
        adapter={adapter}
        assignmentId={assignmentId}
        initialAnswers={assignment.initialAnswers}
        profileValues={profileValues}
        focusFirst={born !== null}
        initialRevision={assignment.initialRevision}
        initialState={assignment.initialState}
        history={assignment.history}
        relationshipActive={assignment.relationshipActive}
        onSubmitted={onSubmitted}
        handoffToIntro={introOnSubmit}
      />
      <AnimatePresence>
        {intro ? (
          <IntakeIntro key="intro" locale={locale} onContinue={toKitchen} />
        ) : null}
      </AnimatePresence>
    </>
  );
}
