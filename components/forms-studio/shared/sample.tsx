'use client';

/**
 * Forms Studio on sample data, for the showcase and the tests. Every action goes through the same engine as the
 * product; saving, publishing and sending only change this page's memory.
 */
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import {
  clientsCount,
  type Day,
  type Lang,
} from '../../../lib/forms-studio/dates';
import {
  sampleClients,
  sampleEntries,
  sampleFirstAnswers,
  sampleForms,
} from '../../../lib/forms-studio/fixtures';
import { copyOf, freshForm } from '../../../lib/forms-studio/make';
import type { StudioForm } from '../../../lib/forms-studio/model';
import { sampleSuggestions } from '../../../lib/forms-studio/preview';
import type { Entry } from '../../../lib/forms-studio/review';
import { freshIdentities } from '../../../lib/forms/engine/tree';
import { useShellCopy } from '../../shell/wo/hooks';
import {
  StudioScope,
  useGoTo,
  useSteps,
  useToast,
  type Load,
  type Page,
  type SaveState,
  type Studio,
} from './studio';

const PREVIEW = `/showcase/client/run?gym=${encodeURIComponent('Nile Strength Club')}`;
const stateOf = (scene: string): Load =>
  scene === 'loading' || scene === 'error' ? scene : 'ready';

export function SampleStudio({
  today,
  scene,
  children,
}: {
  today: Day;
  scene: string;
  children: ReactNode;
}) {
  const { locale } = useShellCopy();
  const lang = locale as Lang;
  const ar = lang === 'ar';
  const params = useSearchParams();
  const page = (params.get('view') as Page | null) ?? 'library';
  const formId = params.get('form');
  const clientId = params.get('client');
  const clients = useMemo(() => sampleClients(today, true), [today]);
  const answersIn = useCallback(
    (l: Lang) => [
      ...sampleEntries(clients, today, l, true),
      ...sampleFirstAnswers(clients, today, l, true),
    ],
    [clients, today],
  );
  const [forms, setForms] = useState<StudioForm[]>(() =>
    sampleForms(today, scene),
  );
  const [entries, setEntries] = useState<Entry[]>(() => answersIn(lang));
  const [load, setLoad] = useState<Load>(() => stateOf(scene));
  const [save, setSave] = useState<SaveState>('saved');
  const { toast, say, clearToast, dropOffer } = useToast();
  const go = useGoTo();
  const { add, step, forget, canUndo, canRedo } = useSteps(formId);
  const latest = useRef(forms);
  useEffect(() => {
    latest.current = forms;
  }, [forms]);

  // The same people answer in the page's language; what was read stays read.
  const lastLang = useRef(lang);
  useEffect(() => {
    if (lastLang.current === lang) return;
    lastLang.current = lang;
    setEntries((prev) => {
      const fresh = new Map(answersIn(lang).map((e) => [e.id, e]));
      return prev.map((e) => ({ ...(fresh.get(e.id) ?? e), state: e.state }));
    });
  }, [lang, answersIn]);

  // Saving, simulated: quiet when it works, stubborn when it does not.
  const failures = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const push = useCallback(
    (wait: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setSave('saving');
        timer.current = window.setTimeout(() => {
          if (scene === 'savefail' && failures.current < 3) {
            failures.current += 1;
            setSave('failed');
          } else {
            failures.current = 0;
            setSave('saved');
          }
        }, 420);
      }, wait);
    },
    [scene],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const write = useCallback(
    (draft: StaffFormDraft) => {
      const put = (list: StudioForm[]) =>
        list.map((f) =>
          f.draft.id === draft.id ? { ...f, draft, editedOn: today } : f,
        );
      latest.current = put(latest.current);
      setForms(put);
      push(650);
    },
    [push, today],
  );
  const edit = useCallback<Studio['edit']>(
    (next, opts = {}) => {
      const current = latest.current.find((f) => f.draft.id === next.id)?.draft;
      if (!current || current === next) return;
      dropOffer();
      add(current, next, opts.merge);
      write(next);
    },
    [add, dropOffer, write],
  );
  const travel = useCallback(
    (way: 'undo' | 'redo') => {
      const trip = step(way);
      if (!trip) return null;
      write(trip.to);
      if (way === 'undo') clearToast();
      return trip;
    },
    [clearToast, step, write],
  );
  const patch = useCallback(
    (id: string, change: Partial<StudioForm>) => {
      setForms((list) =>
        list.map((f) => (f.draft.id === id ? { ...f, ...change } : f)),
      );
      push(0);
    },
    [push],
  );
  const createForm = useCallback<Studio['createForm']>(
    (from, seed) => {
      const id = `form-${Date.now().toString(36)}`;
      const base: StaffFormDraft = from
        ? copyOf(from.draft, id)
        : { ...freshForm(id), ...seed, id };
      const made: StudioForm = {
        draft: base,
        live: null,
        publishedOn: null,
        editedOn: today,
        rule: null,
      };
      setForms((list) => [made, ...list]);
      latest.current = [made, ...latest.current];
      forget();
      push(0);
      return id;
    },
    [forget, push, today],
  );
  const publish = useCallback<Studio['publish']>(
    async (id) => {
      setForms((list) =>
        list.map((f) => {
          if (f.draft.id !== id) return f;
          const ready = f.live
            ? freshIdentities(f.live, f.draft, f.role === 'checkin').form
            : f.draft;
          return {
            ...f,
            live: structuredClone(ready),
            draft: { ...ready, revision: ready.revision + 1 },
            publishedOn: today,
          };
        }),
      );
      forget();
      return true;
    },
    [forget, today],
  );
  const setRule = useCallback<Studio['setRule']>(
    (id, rule) => patch(id, { rule }),
    [patch],
  );
  const markSeen = useCallback<Studio['markSeen']>(
    (ids, seen = true) =>
      setEntries((list) =>
        list.map((e) =>
          ids.includes(e.id) ? { ...e, state: seen ? 'seen' : 'new' } : e,
        ),
      ),
    [],
  );
  const sendNow = useCallback<Studio['sendNow']>(
    (id) => {
      const rule = latest.current.find((f) => f.draft.id === id)?.rule;
      const n =
        rule?.who === 'some'
          ? rule.clientIds.length
          : clients.filter((c) => c.status === 'active').length;
      say(
        ar
          ? `تجربة: كانت هتوصل لـ ${clientsCount(n, lang)}`
          : `Sample: it would reach ${clientsCount(n, lang)}`,
      );
    },
    [ar, clients, lang, say],
  );

  const value: Studio = {
    lang,
    ar,
    dir: ar ? 'rtl' : 'ltr',
    today,
    page,
    formId,
    clientId,
    load,
    retryLoad: () => {
      setLoad('loading');
      window.setTimeout(() => setLoad('ready'), 700);
    },
    forms,
    form: forms.find((f) => f.draft.id === formId) ?? null,
    clients,
    clientsLoad: 'ready',
    retryClients: () => {},
    personOf: (id) => clients.find((c) => c.id === id) ?? null,
    entries,
    unread: (id) =>
      entries.filter(
        (e) =>
          e.state === 'new' &&
          (id ? e.formId === id : forms.some((f) => f.draft.id === e.formId)),
      ).length,
    tally: null,
    more: null,
    moreUnread: () => {},
    replies: 'ready',
    retryReplies: () => {},
    story: 'ready',
    retryStory: () => {},
    askedIn: () => null,
    go,
    say,
    toast,
    clearToast,
    edit,
    undo: () => travel('undo'),
    redo: () => travel('redo'),
    canUndo,
    canRedo,
    save,
    retrySave: () => push(0),
    createForm,
    publish,
    archive: (id) => patch(id, { archived: true, rule: null }),
    restore: (id, rule = null) => patch(id, { archived: false, rule }),
    remove: (id) => {
      setForms((list) => list.filter((f) => f.draft.id !== id));
      latest.current = latest.current.filter((f) => f.draft.id !== id);
    },
    setRule,
    catchUp: () => {},
    sendNow,
    sending: false,
    weekly: null,
    barred: () => null,
    firstForm: null,
    asleep: () => false,
    masterIntake: null,
    markSeen,
    person: 'sample',
    preview: PREVIEW,
  };
  return (
    <StudioScope value={value} suggest={sampleSuggestions}>
      {children}
    </StudioScope>
  );
}
