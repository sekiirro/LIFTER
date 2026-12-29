'use client';

/**
 * Forms Studio on a real workspace. The page opens with everything it needs already read; after that it changes at
 * once under the coach's hand and tells the server behind it. What the server refuses goes back to how it was, in words.
 */
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { ADHERENCE_IDS, freshIdentities } from '../../../lib/forms/engine/tree';
import type { Lang } from '../../../lib/forms-studio/dates';
import type { DeliveryClient } from '../../../lib/forms-studio/delivery';
import { copyOf, freshForm } from '../../../lib/forms-studio/make';
import type { StudioForm } from '../../../lib/forms-studio/model';
import { standingOf, type Entry } from '../../../lib/forms-studio/review';
import { same } from '../../../lib/forms-studio/same';
import { pageOf } from '../../../lib/forms-studio/pages';
import { createSaver } from '../../../lib/forms-studio/saver';
import {
  clientOf,
  definitionOf,
  formOf,
  isWholeRule,
  storedRule,
  type StudioFacts,
  type StudioReplies,
  type Tally,
} from '../../../lib/forms-studio/wire';
import { useShellCopy } from '../../shell/wo/hooks';
import { Room } from '../Room';
import {
  StudioScope,
  useGoTo,
  useSteps,
  useToast,
  type Asked,
  type Load,
  type SaveState,
  type Studio,
} from '../shared/studio';
import '../styles';
import { SAY, sentTo } from './words';

const actions = () => import('../../../app/(app)/forms/studio-actions');
export type StudioFirst = {
  facts: StudioFacts | null;
  replies: StudioReplies | null;
};
export type StudioRole = 'po' | 'wo' | 'trainer';

/** The version sent to the server when a form goes live: nothing a client would never see, and one meaning for each id. */
export function readyToPublish(form: StudioForm): StaffFormDraft {
  const ready = form.live
    ? freshIdentities(form.live, form.draft, form.role === 'checkin').form
    : form.draft;
  const sections = ready.sections.filter((s) =>
    ready.questions.some((q) => q.sectionId === s.id),
  );
  return sections.length === ready.sections.length
    ? ready
    : { ...ready, sections };
}

export function LiveStudio({
  workspaceId,
  person,
  role,
  first,
  phoneStyle,
}: {
  workspaceId: string;
  person: string;
  role: StudioRole;
  /** Null while the page is still opening. */
  first: StudioFirst | null;
  phoneStyle?: CSSProperties;
}) {
  return (
    <LiveScope
      key={workspaceId}
      workspaceId={workspaceId}
      person={person}
      role={role}
      first={first}
      phoneStyle={phoneStyle}
    >
      <Room />
    </LiveScope>
  );
}

function LiveScope({
  workspaceId,
  person,
  role,
  first,
  phoneStyle,
  children,
}: Parameters<typeof LiveStudio>[0] & { children: ReactNode }) {
  const { locale } = useShellCopy();
  const lang = locale as Lang;
  const ar = lang === 'ar';
  const params = useSearchParams();
  const page = pageOf(params.get('view'));
  const formId = params.get('form');
  const clientId = params.get('client');
  const go = useGoTo();
  const { toast, say, clearToast, dropOffer } = useToast();
  const { add, step, forget, canUndo, canRedo } = useSteps(formId);
  const tell = useCallback(
    (words: { ar: string; en: string }) => say(words[lang], { tone: 'bad' }),
    [lang, say],
  );

  /* ── the workspace ── */
  const [facts, setFacts] = useState<Omit<StudioFacts, 'forms'>>(
    () => first?.facts ?? BLANK,
  );
  const [clients, setClients] = useState<DeliveryClient[]>([]);
  const [clientsLoad, setClientsLoad] = useState<Load>('loading');
  /** The clients come after the page: their number grows with the gym, and the forms are what is looked for. */
  const readClients = useCallback(async () => {
    const list = await actions()
      .then((server) => server.studioClients(workspaceId))
      .catch(() => null);
    if (list) setClients(list.map(clientOf));
    setClientsLoad(list ? 'ready' : 'error');
  }, [workspaceId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first read of an outside source
    void readClients();
  }, [readClients]);
  const [forms, setForms] = useState<StudioForm[]>(() =>
    first?.facts ? first.facts.forms.map((f) => formOf(f, first.facts!)) : [],
  );
  const [load, setLoad] = useState<Load>(
    !first ? 'loading' : first.facts ? 'ready' : 'error',
  );
  const latest = useRef(forms);
  const change = useCallback(
    (id: string, how: (form: StudioForm) => StudioForm) => {
      latest.current = latest.current.map((f) =>
        f.draft.id === id ? how(f) : f,
      );
      setForms(latest.current);
    },
    [],
  );
  const formNow = useCallback(
    (id: string) => latest.current.find((f) => f.draft.id === id),
    [],
  );
  const today = facts.today;

  /* ── drafts ── */
  const [save, setSave] = useState<SaveState>('saved');
  const [saver] = useState(() => {
    const made = createSaver({
      send: async (draft, revision, requestId) =>
        (await actions()).studioSave(
          workspaceId,
          draft.id,
          revision,
          definitionOf(draft),
          requestId,
        ),
      read: async (id) => {
        const now = await (await actions()).studioRead(workspaceId);
        if (!now) throw new Error('forms_read_unavailable');
        const found = now.forms.find((f) => f.id === id);
        return found && found.status !== 'retired'
          ? formOf(found, now).draft
          : null;
      },
      onState: setSave,
    });
    for (const f of forms) if (!f.archived) made.hold(f.draft);
    return made;
  });
  useEffect(() => {
    saver.onOthers((theirs, mine) => {
      change(theirs.id, (f) => ({ ...f, draft: theirs }));
      // One press on "undo" brings back what this coach wrote, and saves it over the other.
      add(mine, theirs);
      say(SAY.others[lang]);
    });
  }, [add, change, lang, saver, say]);
  useEffect(() => {
    saver.open();
    const hide = () => {
      if (document.visibilityState === 'hidden') void saver.flushAll();
    };
    const leave = (e: BeforeUnloadEvent) => {
      if (saver.waiting()) e.preventDefault();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', leave);
      void saver.close();
    };
  }, [saver]);

  const refresh = useCallback(async () => {
    const now = await (await actions()).studioRead(workspaceId);
    if (!now) return false;
    setFacts(now);
    const read = now.forms.map((f) => formOf(f, now));
    const known = new Map(latest.current.map((f) => [f.draft.id, f]));
    latest.current = [
      ...latest.current.filter((f) => !saver.stored(f.draft.id)),
      ...read.map((f) => {
        const mine = known.get(f.draft.id);
        // Words being written win over words read a moment ago.
        if (mine && !same(definitionOf(mine.draft), definitionOf(f.draft)))
          return { ...f, draft: mine.draft };
        saver.hold(f.draft);
        return mine ? { ...f, draft: mine.draft } : f;
      }),
    ];
    setForms(latest.current);
    return true;
  }, [saver, workspaceId]);
  const retryLoad = useCallback(() => {
    setLoad('loading');
    refresh()
      .then((ok) => setLoad(ok ? 'ready' : 'error'))
      .catch(() => setLoad('error'));
  }, [refresh]);

  const edit = useCallback<Studio['edit']>(
    (next, opts = {}) => {
      const current = formNow(next.id)?.draft;
      if (!current || current === next) return;
      dropOffer();
      add(current, next, opts.merge);
      change(next.id, (f) => ({ ...f, draft: next, editedOn: today }));
      saver.write(next);
    },
    [add, change, dropOffer, formNow, saver, today],
  );
  const travel = useCallback(
    (way: 'undo' | 'redo') => {
      const trip = step(way);
      if (!trip) return null;
      change(trip.to.id, (f) => ({ ...f, draft: trip.to, editedOn: today }));
      saver.write(trip.to);
      if (way === 'undo') clearToast();
      return trip;
    },
    [change, clearToast, saver, step, today],
  );
  const createForm = useCallback<Studio['createForm']>(
    (from, seed) => {
      const id = globalThis.crypto.randomUUID();
      const draft = from
        ? copyOf(from.draft, id)
        : { ...freshForm(id), ...seed, id };
      latest.current = [
        {
          draft,
          live: null,
          publishedOn: null,
          editedOn: today,
          rule: null,
          removable: true,
        },
        ...latest.current,
      ];
      setForms(latest.current);
      forget();
      if (from || seed) {
        saver.hold(draft, false);
        saver.write(draft, 0);
      } else saver.holdBlank(draft);
      return id;
    },
    [forget, saver, today],
  );
  useEffect(() => {
    saver.onGone((mine) => {
      const form = formNow(mine.id);
      if (!form) return;
      // Deleted or archived by somebody else while words were being written here: the words go on in a copy.
      const id = createForm({ ...form, draft: mine });
      latest.current = latest.current.filter((f) => f.draft.id !== mine.id);
      setForms(latest.current);
      if (new URLSearchParams(window.location.search).get('form') === mine.id)
        go({ form: id }, true);
      say(SAY.gone[lang]);
    });
  }, [createForm, formNow, go, lang, saver, say]);
  // A form nobody wrote in leaves no trace behind.
  useEffect(() => {
    if (page !== 'library') return;
    const empty = latest.current.filter(
      (f) =>
        !saver.stored(f.draft.id) &&
        same(definitionOf(f.draft), definitionOf(freshForm(f.draft.id))),
    );
    if (!empty.length) return;
    for (const f of empty) saver.forget(f.draft.id);
    latest.current = latest.current.filter((f) => !empty.includes(f));
    setForms(latest.current);
  }, [page, saver]);

  /* ── sending ── */
  const [sending, setSending] = useState(false);
  /**
   * One request number for one thing asked. A press whose answer got lost is asked again under the same number, and the
   * database then answers what it did the first time. Forgotten only once an answer arrived.
   */
  const numbers = useRef(new Map<string, string>());
  const numbered = useCallback(
    async <T,>(what: unknown, ask: (id: string) => Promise<T>): Promise<T> => {
      const key = JSON.stringify(what);
      const id = numbers.current.get(key) ?? globalThis.crypto.randomUUID();
      numbers.current.set(key, id);
      const answer = await ask(id);
      if (answer) numbers.current.delete(key);
      return answer;
    },
    [],
  );
  /** The rule the server confirmed, to go back to. */
  const kept = useRef(new Map<string, StudioForm>());
  /** The form that gave its place as the first form or the weekly check-in, by the form that took it. */
  const heirs = useRef(new Map<string, string>());
  const timers = useRef(new Map<string, number>());
  const turns = useRef(new Map<string, Promise<unknown>>());
  /** One request at a time for each form, in the order they were asked. */
  const inTurn = useCallback(
    <T,>(id: string, work: () => Promise<T>): Promise<T> => {
      const next = (turns.current.get(id) ?? Promise.resolve()).then(
        work,
        work,
      );
      turns.current.set(
        id,
        next.catch(() => undefined),
      );
      return next;
    },
    [],
  );
  const sendRule = useCallback(
    async (id: string): Promise<boolean> => {
      const form = formNow(id);
      const before = kept.current.get(id);
      if (!form || !before) return true;
      const { rule } = form;
      if (rule && !isWholeRule(rule)) return true;
      if (!rule && !before.rule) {
        // Taken back before it was ever sent.
        kept.current.delete(id);
        return true;
      }
      const server = await actions();
      // A form that still sends the version before goes on doing so until the coach says otherwise.
      const version =
        (form.behind ? form.sends : undefined) ?? form.live?.revision ?? null;
      let ok: boolean;
      let forgotten = false;
      try {
        // A form that has never been saved has no row to hang a rule on.
        if (!(await saver.flush(id))) ok = false;
        else if (!rule) {
          const left = await server.studioStopSending(workspaceId, id);
          ok = left !== null;
          forgotten = left === 'forgotten';
        } else if (rule.moment === 'join' && version)
          ok = await server.studioFirstForm(workspaceId, id, version);
        else if (rule.moment === 'checkin')
          ok =
            version !== null &&
            // One place, so one change of it at a time.
            (await inTurn('weekly', () =>
              server.studioWeekly(
                workspaceId,
                id,
                version,
                heirs.current.get(id) ?? null,
              ),
            ));
        else {
          // Someone else steps in first, when this form was the one new clients start with.
          const heir =
            before.role === 'onboarding' ? heirs.current.get(id) : null;
          const next = heir ? formNow(heir) : undefined;
          ok =
            !next?.live ||
            (await server.studioFirstForm(
              workspaceId,
              next.draft.id,
              next.live.revision,
            ));
          ok =
            ok &&
            (await server.studioSending(
              workspaceId,
              id,
              version,
              saver.revision(id),
              { ...storedRule(rule), paused: rule.paused === true },
            ));
        }
      } catch {
        ok = false;
      }
      const now = formNow(id);
      // Another press came in the meantime: its own turn decides.
      if (now && now.rule !== rule) return ok;
      kept.current.delete(id);
      if (ok)
        change(id, (f) => ({
          ...f,
          sends: rule ? (version ?? undefined) : undefined,
          // A rule that never sent anything leaves no trace, so the form can become anything.
          before: forgotten ? undefined : f.before,
        }));
      else {
        change(id, (f) => ({
          ...f,
          rule: before.rule,
          role: before.role,
          behind: before.behind,
          before: before.before,
        }));
        tell(SAY.noSending);
      }
      if (!ok || rule?.moment === 'join' || before.role === 'onboarding')
        await refresh().catch(() => false);
      return ok;
    },
    [change, formNow, inTurn, refresh, saver, tell, workspaceId],
  );
  const setRule = useCallback<Studio['setRule']>(
    (id, rule) => {
      const form = formNow(id);
      if (!form) return;
      if (!kept.current.has(id)) kept.current.set(id, form);
      if (rule?.moment === 'join' && form.live && form.role !== 'onboarding') {
        const before = latest.current.find((f) => f.role === 'onboarding');
        if (before) {
          heirs.current.set(id, before.draft.id);
          change(before.draft.id, (f) => ({
            ...f,
            role: undefined,
            rule: null,
          }));
        }
      }
      if (rule?.moment === 'checkin') {
        const held = latest.current.find((f) => f.role === 'checkin');
        if (held && held !== form) {
          change(held.draft.id, (f) => ({
            ...f,
            role: undefined,
            rule: null,
            behind: false,
            before: 'checkin',
          }));
        }
        if (held) heirs.current.set(id, held.draft.id);
        else heirs.current.delete(id);
      }
      change(id, (f) => ({
        ...f,
        rule,
        behind: rule ? f.behind : false,
        before: rule ? undefined : (f.rule?.moment ?? f.before),
        role:
          rule?.moment === 'join' && f.live
            ? 'onboarding'
            : rule?.moment === 'checkin'
              ? 'checkin'
              : undefined,
      }));
      window.clearTimeout(timers.current.get(id));
      // Sliding a number passes through many values; the one it rests on is sent.
      timers.current.set(
        id,
        window.setTimeout(() => {
          timers.current.delete(id);
          void inTurn(id, () => sendRule(id));
        }, 420),
      );
    },
    [change, formNow, inTurn, sendRule],
  );
  /** Whatever is still resting is sent before something that depends on it. */
  const settleRule = useCallback(
    (id: string) => {
      const waiting = timers.current.get(id);
      window.clearTimeout(waiting);
      timers.current.delete(id);
      return inTurn(id, () =>
        waiting === undefined ? Promise.resolve(true) : sendRule(id),
      );
    },
    [inTurn, sendRule],
  );
  useEffect(() => {
    const waiting = timers.current;
    return () => {
      for (const [id, timer] of [...waiting]) {
        window.clearTimeout(timer);
        waiting.delete(id);
        void inTurn(id, () => sendRule(id));
      }
    };
  }, [inTurn, sendRule]);
  const catchUp = useCallback<Studio['catchUp']>(
    (id) => {
      const form = formNow(id);
      if (!form?.rule) return;
      kept.current.set(id, form);
      change(id, (f) => ({ ...f, behind: false }));
      void inTurn(id, () => sendRule(id));
    },
    [change, formNow, inTurn, sendRule],
  );
  const sendNow = useCallback<Studio['sendNow']>(
    (id) => {
      if (sending) return;
      setSending(true);
      void (async () => {
        try {
          await settleRule(id);
          // Pressing "send" on this page means the form on this page, unless the coach chose to keep sending the one before.
          if (formNow(id)?.behind && formNow(id)?.follows !== false) {
            kept.current.set(id, formNow(id)!);
            change(id, (f) => ({ ...f, behind: false }));
            if (!(await inTurn(id, () => sendRule(id)))) return;
          }
          const server = await actions();
          const now = formNow(id);
          // Another version or other people is another thing asked.
          const answer = await numbered(
            ['send', id, now?.live?.revision, now?.rule],
            (n) => server.studioSendNow(workspaceId, id, n),
          );
          if (answer) say(sentTo(answer.count, answer.open, lang));
          else tell(SAY.noSend);
        } catch {
          tell(SAY.noSend);
        } finally {
          setSending(false);
        }
      })();
    },
    [
      change,
      formNow,
      inTurn,
      lang,
      numbered,
      say,
      sendRule,
      sending,
      settleRule,
      tell,
      workspaceId,
    ],
  );

  /* ── publishing, the archive ── */
  const publishing = useRef(new Map<string, string>());
  const publish = useCallback<Studio['publish']>(
    async (id, move = true) => {
      const form = formNow(id);
      if (!form) return false;
      const ready = readyToPublish(form);
      if (form.shut) {
        // What the server holds is not what is on the screen: its lost questions stand in a section only here.
        saver.whole(ready);
      }
      if (ready !== form.draft) {
        change(id, (f) => ({ ...f, draft: ready }));
        saver.write(ready, 0);
      }
      try {
        if (!(await settleRule(id)) || !(await saver.flush(id))) {
          tell(SAY.noSave);
          return false;
        }
        // The same press tried again is the same request, so it can never publish twice.
        const key = `${id}@${saver.revision(id)}`;
        const requestId =
          publishing.current.get(key) ?? globalThis.crypto.randomUUID();
        publishing.current.set(key, requestId);
        const answer = await (
          await actions()
        ).studioPublish(workspaceId, id, requestId, move);
        if (answer.status !== 'ok') {
          publishing.current.delete(key);
          tell(SAY.noPublish);
          return false;
        }
        const live = { ...ready, revision: answer.revision };
        saver.moved(ready, answer.revision);
        const firstTime = !form.live;
        const rule = formNow(id)?.rule ?? null;
        const sends = answer.sends ?? undefined;
        change(id, (f) => ({
          ...f,
          live,
          shut: false,
          publishedOn: today,
          removable: false,
          sends,
          follows: rule ? move : f.follows,
          // The first form is always sent as it was published last.
          behind:
            sends !== undefined &&
            sends < answer.revision &&
            f.role !== 'onboarding',
        }));
        forget();
        // It waited to be published before it could be the one new clients start with.
        if (firstTime && rule?.moment === 'join' && form.role !== 'onboarding')
          setRule(id, rule);
        return true;
      } catch {
        tell(SAY.noPublish);
        return false;
      }
    },
    [
      change,
      forget,
      formNow,
      saver,
      setRule,
      settleRule,
      tell,
      today,
      workspaceId,
    ],
  );
  const archive = useCallback<Studio['archive']>(
    (id) => {
      const before = formNow(id);
      if (!before) return;
      change(id, (f) => ({ ...f, archived: true, rule: null, behind: false }));
      void inTurn(id, async () => {
        const revision =
          (await saver.flush(id).catch(() => false)) &&
          (await numbered(['archive', id], async (n) =>
            (await actions()).studioArchive(workspaceId, id, n),
          ).catch(() => null));
        if (revision) return saver.moved(before.draft, revision);
        change(id, () => before);
        tell(SAY.noArchive);
      });
    },
    [change, formNow, inTurn, numbered, saver, tell, workspaceId],
  );
  const restore = useCallback<Studio['restore']>(
    (id, rule = null) => {
      const before = formNow(id);
      if (!before) return;
      change(id, (f) => ({ ...f, archived: false }));
      void inTurn(id, async () => {
        const revision = await numbered(['restore', id], async (n) =>
          (await actions()).studioRestore(workspaceId, id, n),
        ).catch(() => null);
        if (!revision) {
          change(id, () => before);
          tell(SAY.noRestore);
          return;
        }
        saver.hold(before.draft);
        saver.moved(before.draft, revision);
        if (rule) setRule(id, rule);
      });
    },
    [change, formNow, inTurn, numbered, saver, setRule, tell, workspaceId],
  );

  const erasing = useRef(new Set<string>());
  const remove = useCallback<Studio['remove']>(
    (id) => {
      const before = formNow(id);
      if (!before || erasing.current.has(id)) return;
      erasing.current.add(id);
      const at = latest.current.indexOf(before);
      latest.current = latest.current.filter((f) => f !== before);
      setForms(latest.current);
      forget();
      const back = (words: { ar: string; en: string }) => {
        latest.current = [...latest.current];
        latest.current.splice(at, 0, before);
        setForms(latest.current);
        tell(words);
      };
      void inTurn(id, async () => {
        // Words on their way to the server arrive first; nothing may bring the draft back afterwards.
        await saver.flush(id).catch(() => false);
        const answer = saver.stored(id)
          ? await (
              await actions()
            )
              .studioDelete(workspaceId, id, globalThis.crypto.randomUUID())
              .catch(() => 'failed' as const)
          : 'gone';
        erasing.current.delete(id);
        if (answer === 'gone') return saver.forget(id);
        back(answer === 'kept' ? SAY.inUse : SAY.noDelete);
        if (answer === 'kept') await refresh().catch(() => false);
      });
    },
    [forget, formNow, inTurn, refresh, saver, tell, workspaceId],
  );

  /* ── replies ── */
  const [heard, setHeard] = useState<ReadonlyMap<string, Entry>>(
    () => new Map(first?.replies?.replies.map((e) => [e.id, e])),
  );
  const heardNow = useRef(heard);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(
    () => new Map(Object.entries(first?.replies?.people ?? {})),
  );
  const [fresh, setFresh] = useState<Readonly<Record<string, number>>>(
    () => first?.replies?.fresh ?? {},
  );
  /** Of each form that was opened: who stands where, and where the next page of clients starts. */
  const [standing, setStanding] = useState<
    ReadonlyMap<string, { tally: Tally; next: number | null }>
  >(new Map());
  const [versions, setVersions] = useState<ReadonlyMap<string, Asked>>(() =>
    versionsOf(first?.replies ?? null),
  );
  /** Forms of which it is known who stands where, and of those the ones whose latest answers are here as well. */
  const [known, setKnown] = useState<ReadonlySet<string>>(new Set());
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  /** What could not be read: a form, or one client on it as `form/client`. */
  const [trouble, setTrouble] = useState<ReadonlySet<string>>(new Set());
  /** What was marked here. An answer that was already on its way knows nothing of it. */
  const marked = useRef(new Map<string, Entry['state']>());
  const marks = useRef(0);
  const listen = useCallback(
    async (
      asked: string | null,
      page: { clientId?: string; from?: number; answers?: boolean } = {},
    ) => {
      const read = async (
        id: string | null,
        at: { clientId?: string; from?: number; answers?: boolean } = {},
      ): Promise<void> => {
        const turn = marks.current;
        const answer = await (
          await actions()
        ).studioReplies(workspaceId, id, at);
        if (!answer) throw new Error('forms_replies_unavailable');
        setVersions((v) => new Map([...v, ...versionsOf(answer)]));
        setNames((n) => new Map([...n, ...Object.entries(answer.people)]));
        const next = new Map(heardNow.current);
        for (const e of answer.replies) {
          const had = next.get(e.id);
          const state = marked.current.get(e.id) ?? e.state;
          // One that is only named never takes the place of the whole one.
          next.set(
            e.id,
            e.brief && had?.answeredOn && !had.brief
              ? { ...had, state }
              : { ...e, state },
          );
        }
        heardNow.current = next;
        setHeard(next);
        if (id !== null && !at.clientId) {
          setKnown((all) => (all.has(id) ? all : new Set(all).add(id)));
          if (at.answers !== false)
            setWhole((all) => (all.has(id) ? all : new Set(all).add(id)));
        }
        if (turn !== marks.current) {
          // The counts are from before the last reply was marked: asked again rather than shown wrong.
          if (answer.fresh || answer.tally)
            await read(id, { answers: at.answers });
          return;
        }
        if (answer.fresh)
          setFresh((f) =>
            id === null
              ? answer.fresh!
              : { ...f, [id]: answer.fresh![id] ?? 0 },
          );
        if (id !== null && answer.tally)
          setStanding((all) => {
            const was = all.get(id);
            return new Map(all).set(id, {
              tally: answer.tally!,
              // Reading the first page again does not forget the pages after it.
              next: was && !at.from ? was.next : (answer.next ?? null),
            });
          });
      };
      await read(asked, page);
    },
    [workspaceId],
  );
  const open = forms.find((f) => f.draft.id === formId) ?? null;
  /* A form nobody can open any more, because the terms changed since it was published, still has the replies it got. They
     are asked for when Replies is opened, and stay once they are here. */
  const waits =
    page === 'answers' &&
    open !== null &&
    ((fresh[open.draft.id] ?? 0) > 0 || known.has(open.draft.id));
  const reading =
    open && page !== 'library' && (open.live || waits) ? open.draft.id : null;
  const fetched = useRef(new Set<string>());
  /** Asks once for one thing, and lets it be asked again when nothing came. */
  const ask = useCallback(
    (
      key: string,
      form: string | null,
      at: { clientId?: string; answers?: boolean },
    ) => {
      if (fetched.current.has(key)) return;
      fetched.current.add(key);
      setTrouble((all) => {
        if (!all.has(key)) return all;
        const rest = new Set(all);
        rest.delete(key);
        return rest;
      });
      listen(form, at).catch(() => {
        fetched.current.delete(key);
        setTrouble((all) => new Set(all).add(key));
      });
    },
    [listen],
  );
  /* An answer that comes along counts as looked at. So everything here asks only who replied, and what they wrote is asked
     for when it is opened: of everybody listed where all are shown together, of one client where one is read. */
  const story =
    reading && page === 'answers' && clientId ? `${reading}/${clientId}` : null;
  const all = reading && page === 'answers' && !clientId ? reading : null;
  const hear = useCallback(() => {
    if (all) ask(all, all, {});
    else if (reading && !fetched.current.has(reading))
      ask(`${reading}/who`, reading, { answers: false });
    if (story && clientId) ask(story, reading, { clientId });
  }, [all, ask, clientId, reading, story]);
  useEffect(() => hear(), [hear]);
  /** Clients who replied while the page was open: what is on the page now needs theirs, the others wait to be opened. */
  const [late, setLate] = useState<readonly string[]>([]);
  useEffect(() => {
    const now = late.filter((id) =>
      all ? whole.has(all) : story !== null && id === clientId,
    );
    if (!now.length || !reading) return;
    for (const id of now)
      void listen(reading, { clientId: id }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- asked for: they are no longer late
    setLate((was) => was.filter((id) => !now.includes(id)));
  }, [all, clientId, late, listen, reading, story, whole]);
  // Back on the first screen after reading: who waits longest now is somebody else.
  const told = useRef(0);
  useEffect(() => {
    if (page !== 'library' || told.current === marks.current) return;
    told.current = marks.current;
    void listen(null).catch(() => undefined);
  }, [listen, page]);
  const [turning, setTurning] = useState<Load>('ready');
  const moreOf = reading ? (standing.get(reading)?.next ?? null) : null;
  const loadMore = useCallback(() => {
    if (!reading || moreOf === null || turning === 'loading') return;
    setTurning('loading');
    // Whoever was read here moved to the end of the line, and the others moved up: the front is asked again first.
    const answers = whole.has(reading);
    (marks.current ? listen(reading, { answers }) : Promise.resolve())
      .then(() => listen(reading, { from: moreOf, answers }))
      .then(
        () => setTurning('ready'),
        () => setTurning('error'),
      );
  }, [listen, moreOf, reading, turning, whole]);
  // Coming back to the page after a while: new replies are there without a reload.
  useEffect(() => {
    let last = Date.now();
    const back = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60_000)
        return;
      last = Date.now();
      void listen(null).catch(() => undefined);
      if (!reading) return;
      const had = heardNow.current;
      void listen(reading, { answers: false })
        .then(() => {
          const came = [...heardNow.current.values()].filter(
            (e) =>
              e.formId === reading && e.brief && !had.get(e.id)?.answeredOn,
          );
          for (const e of came)
            fetched.current.delete(`${reading}/${e.clientId}`);
          if (came.length)
            setLate((was) => [
              ...new Set([...was, ...came.map((e) => e.clientId)]),
            ]);
        })
        .catch(() => undefined);
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [listen, reading]);
  const entries = useMemo(() => [...heard.values()], [heard]);
  const unread = useCallback<Studio['unread']>(
    (id) =>
      id
        ? (fresh[id] ?? 0)
        : forms.reduce((n, f) => n + (fresh[f.draft.id] ?? 0), 0),
    [fresh, forms],
  );
  const markSeen = useCallback<Studio['markSeen']>(
    (ids, seen = true) => {
      const put = (to: 'seen' | 'new') => {
        const before = heardNow.current;
        const moved = ids.flatMap((id) => {
          const e = before.get(id);
          return e && e.answeredOn && e.state !== to ? [e] : [];
        });
        if (!moved.length) return;
        marks.current += 1;
        const after = new Map(before);
        for (const e of moved) {
          marked.current.set(e.id, to);
          after.set(e.id, { ...e, state: to });
        }
        heardNow.current = after;
        setHeard(after);
        const by = to === 'seen' ? -1 : 1;
        setFresh((f) => {
          const next = { ...f };
          for (const e of moved)
            next[e.formId] = Math.max(0, (next[e.formId] ?? 0) + by);
          return next;
        });
        setStanding((all) => {
          const next = new Map(all);
          for (const key of new Set(
            moved.map((e) => `${e.formId}/${e.clientId}`),
          )) {
            const [form, client] = key.split('/') as [string, string];
            const was = next.get(form);
            if (!was) continue;
            const story = (from: ReadonlyMap<string, Entry>) =>
              standingOf(
                [...from.values()]
                  .filter((e) => e.formId === form && e.clientId === client)
                  .sort((x, y) => x.sentOn.localeCompare(y.sentOn)),
              );
            const from = story(before);
            const now = story(after);
            if (from === now) continue;
            next.set(form, {
              ...was,
              tally: {
                ...was.tally,
                [from]: Math.max(0, was.tally[from] - 1),
                [now]: was.tally[now] + 1,
              },
            });
          }
          return next;
        });
      };
      put(seen ? 'seen' : 'new');
      void actions()
        .then((server) => server.studioMarkRead(workspaceId, [...ids], seen))
        .catch(() => false)
        .then((ok) => {
          if (!ok) put(seen ? 'new' : 'seen');
        });
    },
    [workspaceId],
  );
  const people = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients],
  );
  const personOf = useCallback<Studio['personOf']>(
    (id) => {
      const name = names.get(id);
      return (
        people.get(id) ??
        (name === undefined ? null : { id, name: { ar: name, en: name } })
      );
    },
    [names, people],
  );
  const askedIn = useCallback<Studio['askedIn']>(
    (e) => versions.get(`${e.formId}@${e.version}`) ?? null,
    [versions],
  );

  const firstForm = forms.find((f) => f.role === 'onboarding') ?? null;
  const weeklyForm = forms.find((f) => f.role === 'checkin') ?? null;
  const barred = useCallback<Studio['barred']>(
    (form, moment) => {
      if (moment === 'join' && role === 'trainer') return SAY.ownersOnly[lang];
      if (moment !== 'checkin')
        return form.before === 'checkin' ? SAY.wasWeekly[lang] : null;
      if (!form.live) return SAY.publishFirst[lang];
      if (
        !ADHERENCE_IDS.every((id) =>
          form.live!.questions.some((q) => q.id === id),
        )
      )
        return SAY.needsRatings[lang];
      return form.rule || (form.before && form.before !== 'checkin')
        ? SAY.usedOtherwise[lang]
        : null;
    },
    [lang, role],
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
    retryLoad,
    forms,
    form: open,
    clients,
    entries,
    clientsLoad,
    retryClients: () => {
      setClientsLoad('loading');
      void readClients();
    },
    personOf,
    unread,
    tally: (reading && standing.get(reading)?.tally) || null,
    more: moreOf === null ? null : { load: loadMore, state: turning },
    moreUnread: () => {
      if (reading)
        void listen(reading, { answers: whole.has(reading) }).catch(
          () => undefined,
        );
    },
    replies: !reading
      ? 'ready'
      : (story ? known : whole).has(reading)
        ? 'ready'
        : trouble.has(reading) || trouble.has(`${reading}/who`)
          ? 'error'
          : 'loading',
    retryReplies: hear,
    story: story && trouble.has(story) ? 'error' : 'loading',
    retryStory: hear,
    askedIn,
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
    retrySave: () => void saver.flushAll(),
    createForm,
    publish,
    archive,
    restore,
    remove,
    setRule,
    catchUp,
    sendNow,
    sending,
    weekly: facts.checkins ? { form: weeklyForm } : null,
    barred,
    firstForm,
    asleep: (rule) =>
      // The first form goes out with the approval itself, and by hand is by hand.
      rule.moment !== 'hand' &&
      rule.moment !== 'join' &&
      !(rule.moment === 'checkin' ? facts.automaticWeekly : facts.automatic),
    masterIntake:
      role === 'po' ? `/forms?workspace=${workspaceId}&tab=master` : null,
    markSeen,
    person,
    preview: `/form-preview/${workspaceId}`,
    phoneStyle,
  };
  return (
    <StudioScope value={value} suggest={null}>
      {children}
    </StudioScope>
  );
}

const BLANK: Omit<StudioFacts, 'forms'> = {
  today: '2026-01-01',
  firstFormId: null,
  checkins: false,
  checkinHeldBy: null,
  automatic: true,
  automaticWeekly: true,
};
const versionsOf = (r: StudioReplies | null) =>
  new Map<string, Asked>(
    r?.versions.map((v) => [
      `${v.formId}@${v.version}`,
      { sections: v.sections, questions: v.questions },
    ]) ?? [],
  );
