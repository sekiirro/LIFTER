'use client';

/**
 * A client's whole visit, on the form as it is written now. It is the client route's own component (CpClientForm), with
 * its questionnaire, rules, validation, correction and ending. Only the outside is replaced: answers live in this
 * page's memory, names come from a sample, and language, theme and sign-out never reach the coach's own session.
 */
import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ClientAssignmentResult } from '../../../lib/forms/client-assignment';
import { buildProfilePrefill } from '../../../lib/forms/profile-prefill';
import { createMockFormsClientAdapter } from '../../../lib/forms/mock-client-adapter';
import type { ThemePreference } from '../../../lib/design/preferences';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { sampleSuggestions } from '../../../lib/forms-studio/preview';
import { useLocaleMessages } from '../../../lib/i18n/LocaleProvider';
import { CpClientForm } from '../../cp/questionnaire/CpClientForm';
import { QuestionnaireHeader } from '../../cp/questionnaire/QuestionnaireHeader';
import { SuggestionSource } from '../../forms/intake-controls/TagPreferenceInput';
import { RUN_KEY, runMessage, type RunMessage } from './run';

type Run = { form: StaffFormDraft; lang: 'ar' | 'en'; first?: boolean };
type Loaded = Extract<ClientAssignmentResult, { status: 'loaded' }>;
const read = () => window.sessionStorage.getItem(RUN_KEY);
const tell = (say: RunMessage['say']) => {
  if (window.parent !== window)
    window.parent.postMessage(
      { from: 'fs-run', say } satisfies RunMessage,
      window.location.origin,
    );
};
const fill = (t: { en: string; ar: string }) => ({
  en: t.en || t.ar || '…',
  ar: t.ar || t.en || '…',
});

/** The draft in the shape the client's loader returns, for a client who has not answered yet. */
function assignmentOf(form: StaffFormDraft, lang: 'ar' | 'en'): Loaded {
  const order = new Map(form.sections.map((s, i) => [s.id, i]));
  const questions = form.questions
    .map(({ label, ...q }) => ({
      ...q,
      title: fill(label),
      ...(q.optionLabels ? { optionLabels: q.optionLabels.map(fill) } : {}),
    }))
    .sort(
      (a, b) => (order.get(a.sectionId) ?? 0) - (order.get(b.sectionId) ?? 0),
    );
  return {
    status: 'loaded',
    formTitle: fill(form.title),
    sections: form.sections.map((s) => ({ id: s.id, title: fill(s.title) })),
    questions,
    initialAnswers: {},
    initialRevision: 1,
    initialState: 'ready',
    history: [],
    relationshipActive: true,
    profileValues: buildProfilePrefill(
      questions,
      {
        fullName: lang === 'ar' ? 'سلمى حسن' : 'Salma Hassan',
        dateOfBirth: '1999-03-02',
      },
      new Date(),
    ),
  };
}

/** `gym` and sample names belong to the showcase. On a workspace the page is the client's own, searching the real library. */
export function ClientRunFrame({
  gym,
  theme,
  sample = false,
}: {
  gym?: string;
  theme?: ThemePreference;
  sample?: boolean;
}) {
  const raw = useSyncExternalStore(
    () => () => {},
    read,
    () => null,
  );
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      const m = runMessage(e);
      if (m?.say === 'again') {
        setTurn((t) => t + 1);
        window.scrollTo(0, 0);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) tell('close');
    };
    window.addEventListener('message', hear);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('message', hear);
      window.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => {
    if (raw) tell('ready');
  }, [raw]);
  if (!raw) return null;
  return (
    <SuggestionSource.Provider value={sample ? sampleSuggestions : null}>
      {/* A phone shows no scrollbar. */}
      <style>{'html{scrollbar-width:none}'}</style>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={turn}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
        >
          <Visit run={JSON.parse(raw) as Run} gym={gym} theme={theme} />
        </motion.div>
      </AnimatePresence>
    </SuggestionSource.Provider>
  );
}

function Visit({
  run,
  gym,
  theme,
}: {
  run: Run;
  gym?: string;
  theme?: ThemePreference;
}) {
  const { locale } = useLocaleMessages(run.lang);
  const [adapter] = useState(() => createMockFormsClientAdapter());
  // A first form ends in the welcome; after it, the preview rests on the sent screen instead of opening the client's home.
  const [greeted, setGreeted] = useState(false);
  const [form] = useState(run.form);
  const assignment = useMemo(() => assignmentOf(form, locale), [form, locale]);
  const sent = useCallback(() => tell('sent'), []);
  const rest = useCallback(() => setGreeted(true), []);
  return (
    <CpClientForm
      assignmentId="try-it"
      locale={locale}
      assignment={assignment}
      adapter={adapter}
      introOnSubmit={run.first === true && !greeted}
      onSubmitted={sent}
      onContinue={rest}
      header={
        <QuestionnaireHeader
          locale={locale}
          theme={theme}
          workspaceName={gym}
          preview
        />
      }
    />
  );
}
