'use client';

/**
 * What every part of Forms Studio reads and asks for. Two things stand behind it: the workspace itself
 * (`live/LiveStudio`) and the sample data of the showcase (`shared/sample`). No screen knows which one it has.
 */
import { usePathname } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { Page } from '../../../lib/forms-studio/pages';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import type { Day, Lang } from '../../../lib/forms-studio/dates';
import type {
  DeliveryClient,
  Moment,
  Rule,
} from '../../../lib/forms-studio/delivery';
import type { StudioForm } from '../../../lib/forms-studio/model';
import type { Entry } from '../../../lib/forms-studio/review';
import type { Tally } from '../../../lib/forms-studio/wire';
import {
  SuggestionSource,
  type SuggestionSearch,
} from '../../forms/intake-controls/TagPreferenceInput';

export type { Page };
export type Toast = {
  id: number;
  text: string;
  undo?: () => void;
  tone?: 'plain' | 'bad';
};
export type SaveState = 'saved' | 'saving' | 'failed';
export type Load = 'ready' | 'loading' | 'error';
export type Trip = { from: StaffFormDraft; to: StaffFormDraft } | null;
/** The version a reply was written on: the questions as that client saw them. */
export type Asked = Pick<StaffFormDraft, 'sections' | 'questions'>;

export type Studio = {
  lang: Lang;
  ar: boolean;
  dir: 'rtl' | 'ltr';
  today: Day;
  page: Page;
  formId: string | null;
  clientId: string | null;
  load: Load;
  retryLoad: () => void;
  forms: StudioForm[];
  form: StudioForm | null;
  /** Everybody the sending rules are counted on. They arrive after the page. */
  clients: DeliveryClient[];
  clientsLoad: Load;
  retryClients: () => void;
  /** Who a reply is from. Known with the reply, before the list of clients is. */
  personOf: (id: string) => Pick<DeliveryClient, 'id' | 'name'> | null;
  entries: Entry[];
  /** Unread replies, exactly: of one form, or of all of them. */
  unread: (formId?: string) => number;
  /** Everybody on the open form and where they stand, also those not listed yet. */
  tally: Tally | null;
  /** More of the open form's clients, when there are more. */
  more: { load: () => void; state: Load } | null;
  /** The next unread replies of the open form, once those listed are nearly read. */
  moreUnread: () => void;
  /** Replies of the open form. The list needs only the new ones and never waits for these. */
  replies: Load;
  retryReplies: () => void;
  /** What the opened client wrote, when it is still on its way. */
  story: Load;
  retryStory: () => void;
  askedIn: (entry: Entry) => Asked | null;
  go: (next: Partial<Place>, replace?: boolean) => void;
  say: (text: string, more?: Omit<Toast, 'id' | 'text'>) => void;
  toast: Toast | null;
  clearToast: () => void;
  edit: (next: StaffFormDraft, opts?: { merge?: string }) => void;
  undo: () => Trip;
  redo: () => Trip;
  canUndo: boolean;
  canRedo: boolean;
  save: SaveState;
  retrySave: () => void;
  createForm: (from?: StudioForm, seed?: Partial<StaffFormDraft>) => string;
  /** True once clients can be sent this version. `move` false keeps sending the version before it. */
  publish: (id: string, move?: boolean) => Promise<boolean>;
  archive: (id: string) => void;
  restore: (id: string, rule?: Rule | null) => void;
  /** Gone for good. Only a draft that was never published. */
  remove: (id: string) => void;
  setRule: (id: string, rule: Rule | null) => void;
  /** Lets the sending of a form follow what was published last. */
  catchUp: (id: string) => void;
  sendNow: (id: string) => void;
  sending: boolean;
  /** Null where weekly check-ins are not used. `form` is the one in that place now, if any. */
  weekly: { form: StudioForm | null } | null;
  /** Why this form cannot be sent that way, or null. */
  barred: (form: StudioForm, moment: Moment) => string | null;
  /** The form new clients start with, when it is not this one: choosing "when they join" takes its place. */
  firstForm: StudioForm | null;
  /** Something about sending the coach should know: the job that sends this is off on this server. */
  asleep: (rule: Rule) => boolean;
  /** Where the platform owner edits the form every new workspace starts with. Null for everybody else. */
  masterIntake: string | null;
  markSeen: (ids: readonly string[], seen?: boolean) => void;
  /** Who is signed in: what they copied in this browser is theirs alone. */
  person: string;
  /** Where "try it" finds the client's page. */
  preview: string;
  /** Workspace colours for the phone, when the page around it does not carry them. */
  phoneStyle?: CSSProperties;
};
export type Place = {
  view: Page;
  form: string | null;
  client: string | null;
};

const Ctx = createContext<Studio | null>(null);
export type Words = Pick<Studio, 'lang' | 'ar' | 'dir' | 'today'>;
const WordsCtx = createContext<Words | null>(null);
const PreviewCtx = createContext<Pick<Studio, 'preview' | 'phoneStyle'>>({
  preview: '',
});

export function StudioScope({
  value,
  suggest,
  children,
}: {
  value: Studio;
  /** Null looks names up on the server, as the client's page does. */
  suggest: SuggestionSearch | null;
  children: ReactNode;
}) {
  const { lang, ar, dir, today, preview, phoneStyle } = value;
  const words = useMemo(
    () => ({ lang, ar, dir, today }),
    [lang, ar, dir, today],
  );
  const look = useMemo(() => ({ preview, phoneStyle }), [preview, phoneStyle]);
  return (
    <SuggestionSource.Provider value={suggest}>
      <WordsCtx.Provider value={words}>
        <PreviewCtx.Provider value={look}>
          <Ctx.Provider value={value}>{children}</Ctx.Provider>
        </PreviewCtx.Provider>
      </WordsCtx.Provider>
    </SuggestionSource.Provider>
  );
}
/** Language and direction only. They almost never change, so small parts that read them stay still while someone types. */
export function useWords(): Words {
  const value = useContext(WordsCtx);
  if (!value) throw new Error('useWords needs StudioScope');
  return value;
}
export const usePreview = () => useContext(PreviewCtx);
export function useStudio(): Studio {
  const value = useContext(Ctx);
  if (!value) throw new Error('useStudio needs StudioScope');
  return value;
}

/** Moving about changes the address, never the page around it. */
export function useGoTo() {
  const pathname = usePathname();
  return useCallback(
    (next: Partial<Place>, replace = false) => {
      const q = new URLSearchParams(window.location.search);
      const put = (key: string, value: string | null | undefined) => {
        if (value === undefined) return;
        if (value === null || value === 'library') q.delete(key);
        else q.set(key, value);
      };
      put('view', next.view);
      put('form', next.form);
      put('client', next.client);
      const url = `${pathname}${q.size ? `?${q}` : ''}`;
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    },
    [pathname],
  );
}

export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const id = useRef(0);
  const say = useCallback(
    (text: string, more: Omit<Toast, 'id' | 'text'> = {}) => {
      id.current += 1;
      setToast({ id: id.current, text, ...more });
    },
    [],
  );
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(
      () => setToast((now) => (now?.id === toast.id ? null : now)),
      toast.undo ? 6000 : 3200,
    );
    return () => window.clearTimeout(t);
  }, [toast]);
  const clearToast = useCallback(() => setToast(null), []);
  /** An "Undo" offered for an earlier step would now undo the wrong one. */
  const dropOffer = useCallback(
    () => setToast((t) => (t?.undo ? null : t)),
    [],
  );
  return { toast, say, clearToast, dropOffer };
}

type Step = {
  before: StaffFormDraft;
  after: StaffFormDraft;
  merge?: string;
  at: number;
};
/** One form's own steps, so undo here can never reach into another form. */
export function useSteps(formId: string | null) {
  const past = useRef<Step[]>([]);
  const future = useRef<Step[]>([]);
  const [depth, setDepth] = useState({ past: 0, future: 0 });
  const record = useCallback((before: Step[], after: Step[]) => {
    past.current = before;
    future.current = after;
    setDepth({ past: before.length, future: after.length });
  }, []);
  const last = useRef(formId);
  useEffect(() => {
    if (last.current === formId) return;
    last.current = formId;
    record([], []);
  }, [formId, record]);
  const add = useCallback(
    (before: StaffFormDraft, after: StaffFormDraft, merge?: string) => {
      const at = Date.now();
      const top = past.current.at(-1);
      if (merge && top?.merge === merge && at - top.at < 1200)
        record([...past.current.slice(0, -1), { ...top, after, at }], []);
      else
        record([...past.current.slice(-99), { before, after, merge, at }], []);
    },
    [record],
  );
  const step = useCallback(
    (way: 'undo' | 'redo'): Trip => {
      const one = way === 'undo' ? past.current.at(-1) : future.current[0];
      if (!one) return null;
      if (way === 'undo')
        record(past.current.slice(0, -1), [one, ...future.current]);
      else record([...past.current, one], future.current.slice(1));
      return way === 'undo'
        ? { from: one.after, to: one.before }
        : { from: one.before, to: one.after };
    },
    [record],
  );
  const forget = useCallback(() => record([], []), [record]);
  return {
    add,
    step,
    forget,
    canUndo: depth.past > 0,
    canRedo: depth.future > 0,
  };
}
