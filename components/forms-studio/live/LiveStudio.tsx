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
import type { Entry } from '../../../lib/forms-studio/review';
import { same } from '../../../lib/forms-studio/same';
import { createSaver } from '../../../lib/forms-studio/saver';
import {
  clientOf,
  definitionOf,
  formOf,
  isWholeRule,
  storedRule,
  type StudioFacts,
  type StudioReplies,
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
  type Page,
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
const NEWS = 'news';
const VIEWS: readonly string[] = ['edit', 'answers', 'send'];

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
  role,
  first,
  phoneStyle,
}: {
  workspaceId: string;
  role: StudioRole;
  /** Null while the page is still opening. */
  first: StudioFirst | null;
  phoneStyle?: CSSProperties;
}) {
  return (
    <LiveScope
      key={workspaceId}
      workspaceId={workspaceId}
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
  role,
  first,
  phoneStyle,
  children,
}: Parameters<typeof LiveStudio>[0] & { children: ReactNode }) {
  const { locale } = useShellCopy();
  const lang = locale as Lang;
  const ar = lang === 'ar';
  const params = useSearchParams();
  const asked = params.get('view');
  const page: Page =
    asked && VIEWS.includes(asked) ? (asked as Page) : 'library';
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
  const [facts, setFacts] = useState<Omit<StudioFacts, 'forms' | 'clients'>>(
    () => first?.facts ?? BLANK,
  );
  const [clients, setClients] = useState<DeliveryClient[]>(
    () => first?.facts?.clients.map(clientOf) ?? [],
  );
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
    setClients(now.clients.map(clientOf));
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
          const answer = await (
            await actions()
          ).studioSendNow(workspaceId, id, globalThis.crypto.randomUUID());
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
          (await (
            await actions()
          )
            .studioArchive(workspaceId, id, globalThis.crypto.randomUUID())
            .catch(() => null));
        if (revision) return saver.moved(before.draft, revision);
        change(id, () => before);
        tell(SAY.noArchive);
      });
    },
    [change, formNow, inTurn, saver, tell, workspaceId],
  );
  const restore = useCallback<Studio['restore']>(
    (id, rule = null) => {
      const before = formNow(id);
      if (!before) return;
      change(id, (f) => ({ ...f, archived: false }));
      void inTurn(id, async () => {
        const revision = await (
          await actions()
        )
          .studioRestore(workspaceId, id, globalThis.crypto.randomUUID())
          .catch(() => null);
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
    [change, formNow, inTurn, saver, setRule, tell, workspaceId],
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
  const [heard, setHeard] = useState<ReadonlyMap<string, Entry[]>>(
    () => new Map(first?.replies ? [[NEWS, first.replies.replies]] : []),
  );
  const [versions, setVersions] = useState<ReadonlyMap<string, Asked>>(() =>
    versionsOf(first?.replies ?? null),
  );
  const [trouble, setTrouble] = useState<string | null>(null);
  const listen = useCallback(
    async (id: string | null) => {
      const answer = await (await actions()).studioReplies(workspaceId, id);
      if (!answer) throw new Error('forms_replies_unavailable');
      setVersions((v) => new Map([...v, ...versionsOf(answer)]));
      setHeard((h) => new Map(h).set(id ?? NEWS, answer.replies));
    },
    [workspaceId],
  );
  const open = forms.find((f) => f.draft.id === formId) ?? null;
  const reading = open?.live && page !== 'library' ? open.draft.id : null;
  const fetched = useRef(new Set<string>());
  const hearForm = useCallback(
    (id: string) => {
      setTrouble(null);
      listen(id).catch(() => {
        fetched.current.delete(id);
        setTrouble(id);
      });
    },
    [listen],
  );
  useEffect(() => {
    if (!reading || fetched.current.has(reading)) return;
    fetched.current.add(reading);
    void listen(reading).catch(() => {
      fetched.current.delete(reading);
      setTrouble(reading);
    });
  }, [listen, reading]);
  // Coming back to the page after a while: new replies are there without a reload.
  useEffect(() => {
    let last = Date.now();
    const back = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60_000)
        return;
      last = Date.now();
      void listen(null).catch(() => {});
      if (reading) void listen(reading).catch(() => {});
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [listen, reading]);
  const entries = useMemo(() => {
    const known = new Set(clients.map((c) => c.id));
    const whole = [...heard].filter(([id]) => id !== NEWS);
    const news = (heard.get(NEWS) ?? []).filter(
      (e) => !whole.some(([id]) => id === e.formId),
    );
    return [...news, ...whole.flatMap(([, list]) => list)].filter((e) =>
      known.has(e.clientId),
    );
  }, [clients, heard]);
  const markSeen = useCallback<Studio['markSeen']>(
    (id, seen = true) => {
      const put = (state: Entry['state']) =>
        setHeard(
          (h) =>
            new Map(
              [...h].map(([key, list]) => [
                key,
                list.map((e) => (e.id === id ? { ...e, state } : e)),
              ]),
            ),
        );
      put(seen ? 'seen' : 'new');
      void actions()
        .then((server) => server.studioMarkRead(workspaceId, [id], seen))
        .catch(() => false)
        .then((ok) => {
          if (!ok) put(seen ? 'new' : 'seen');
        });
    },
    [workspaceId],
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
    replies: !reading
      ? 'ready'
      : heard.has(reading)
        ? 'ready'
        : trouble === reading
          ? 'error'
          : 'loading',
    retryReplies: () => {
      if (!reading) return;
      fetched.current.add(reading);
      hearForm(reading);
    },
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
    preview: `/form-preview/${workspaceId}`,
    phoneStyle,
  };
  return (
    <StudioScope value={value} suggest={null}>
      {children}
    </StudioScope>
  );
}

const BLANK: Omit<StudioFacts, 'forms' | 'clients'> = {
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
