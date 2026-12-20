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
import type { ClientAssignmentResult } from '../../../lib/forms/client-assignment';
import { createAuthorizedFormsClientAdapter } from '../../../lib/forms/authorized-client-adapter';
import { IntakeIntro } from '../kitchen/IntakeIntro';
import { CpQuestionnaire } from './CpQuestionnaire';

/**
 * Real-route wrapper: same adapter and props as AuthorizedClientForm, CP view.
 * `introOnSubmit` (pending intake only) plays the P6-1 intro after the server
 * confirmed the first submission, then hands off to the plans kitchen.
 */
export function CpClientForm({
  assignmentId,
  locale,
  assignment,
  header,
  introOnSubmit = false,
}: {
  assignmentId: string;
  locale: Locale;
  assignment: Extract<ClientAssignmentResult, { status: 'loaded' }>;
  header?: ReactNode;
  introOnSubmit?: boolean;
}) {
  const adapter = useMemo(() => createAuthorizedFormsClientAdapter(), []);
  const router = useContext(AppRouterContext);
  const [intro, setIntro] = useState(false);
  const onSubmitted = useCallback(() => {
    if (introOnSubmit) setIntro(true);
  }, [introOnSubmit]);
  useEffect(() => {
    if (intro) router?.prefetch('/home');
  }, [intro, router]);
  const toKitchen = useCallback(() => {
    router?.push('/home');
  }, [router]);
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
        profileValues={assignment.profileValues}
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
