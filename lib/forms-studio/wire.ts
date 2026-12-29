/** The studio's facts the way the database keeps them, and the way a coach reads them. Pure, no I/O. */
import type { StaffFormDraft } from '../forms/staff-contracts';
import type { FormAnswerSet } from '../forms/types';
import { housed, lostIn, refused } from './check';
import { addDays, type Day } from './dates';
import type { DeliveryClient, Moment, Rule } from './delivery';
import type { StudioForm } from './model';
import type { Entry, EntryState } from './review';

export type Definition = Partial<
  Pick<StaffFormDraft, 'title' | 'sections' | 'questions' | 'deadlineDays'>
>;
export type StoredTrigger =
  | 'manual'
  | 'joining'
  | 'onboarding'
  | 'renewal'
  | 'recurring'
  | 'weekly_checkin'
  | 'once';
export type StoredAudience =
  'all_active_clients' | 'new_clients' | 'specific_clients';
export type StoredRule = {
  audience: StoredAudience;
  clientIds: string[];
  trigger: StoredTrigger;
  timing: Record<string, unknown>;
};
export type StoredForm = {
  id: string;
  revision: number;
  status: StaffFormDraft['status'];
  editedOn: Day;
  liveVersion?: number;
  publishedOn?: Day;
  rule?: StoredRule & {
    version: number;
    paused: boolean;
    since: Day;
    /** Whether the next published version is sent from then on. */
    follows?: boolean;
  };
  draftRule?: StoredRule;
  /** The rule it had, when that is switched off. */
  before?: StoredTrigger;
  removable?: boolean;
  draft: Definition;
  /** Null when the last published version reads the same as the draft. */
  live: Definition | null;
};
export type StoredClient = Omit<DeliveryClient, 'name'> & { name: string };
export type StudioFacts = {
  today: Day;
  firstFormId: string | null;
  forms: StoredForm[];
  /** The workspace uses weekly check-ins at all. */
  checkins: boolean;
  checkinHeldBy: string | null;
  /** The daily job that sends forms is on, and the one for weekly check-ins. */
  automatic: boolean;
  automaticWeekly: boolean;
};
export type StoredReply = {
  id: string;
  formId: string;
  clientId: string;
  version: number;
  state: EntryState;
  sentOn: Day;
  dueOn: Day;
  answeredOn?: Day;
  answers: FormAnswerSet;
  age?: number;
  /** Named only: its answers come when the client is opened. */
  brief?: boolean;
};
/** How many clients stand where, on one form. Counted by the database, never from what was sent. */
export type Tally = { total: number } & Record<EntryState, number>;
export type StudioReplies = {
  /** Who replied and when, without what they wrote. */
  bare?: true;
  replies: StoredReply[];
  /** The names that belong to these replies. */
  people: Record<string, string>;
  /** Unread replies of each form. Not told when only one client was asked about. */
  fresh?: Record<string, number>;
  /** Only for a whole form: everybody on it, and where the next page starts. */
  tally?: Tally;
  next?: number | null;
  versions: ({ formId: string; version: number } & Pick<
    StaffFormDraft,
    'sections' | 'questions'
  >)[];
};

const TRIGGER: Record<Moment, StoredTrigger> = {
  join: 'onboarding',
  checkin: 'weekly_checkin',
  repeat: 'recurring',
  renew: 'renewal',
  once: 'once',
  hand: 'manual',
};
const MOMENT: Record<StoredTrigger, Moment> = {
  joining: 'join',
  onboarding: 'join',
  weekly_checkin: 'checkin',
  recurring: 'repeat',
  renewal: 'renew',
  once: 'once',
  manual: 'hand',
};
const whole = (value: unknown, low: number, high: number, or: number) => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= low && n <= high
    ? n
    : or;
};
const dayIn = (value: unknown): Day | null =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

export function ruleOf(
  stored: StoredRule & { paused?: boolean; since?: Day },
  today: Day,
): Rule {
  const moment = MOMENT[stored.trigger];
  return {
    moment,
    who:
      stored.audience === 'specific_clients'
        ? 'some'
        : stored.audience === 'new_clients'
          ? 'new'
          : 'everyone',
    clientIds: stored.clientIds,
    every: whole(stored.timing.recurrence_interval_days, 1, 365, 7),
    startsOn:
      dayIn(
        moment === 'once'
          ? stored.timing.send_on
          : stored.timing.recurrence_starts_on,
      ) ?? addDays(today, 1),
    answerIn: whole(stored.timing.client_deadline_days, 1, 14, 3),
    ...(stored.paused ? { paused: true } : {}),
    ...(stored.since ? { since: stored.since } : {}),
  };
}

export function storedRule(rule: Rule): StoredRule {
  return {
    audience:
      rule.who === 'some'
        ? 'specific_clients'
        : rule.who === 'new'
          ? 'new_clients'
          : 'all_active_clients',
    clientIds: rule.who === 'some' ? [...new Set(rule.clientIds)] : [],
    trigger: TRIGGER[rule.moment],
    timing: {
      client_deadline_days: rule.answerIn,
      ...(rule.moment === 'repeat'
        ? {
            recurrence_interval_days: rule.every,
            recurrence_starts_on: rule.startsOn,
          }
        : {}),
      ...(rule.moment === 'once' ? { send_on: rule.startsOn } : {}),
    },
  };
}
/** Picking people one by one passes through "nobody yet", which is not a rule. */
export const isWholeRule = (rule: Rule) =>
  rule.who !== 'some' || rule.clientIds.length > 0;

const draftOf = (
  id: string,
  revision: number,
  d: Definition,
): StaffFormDraft => ({
  id,
  title: { ar: d.title?.ar ?? '', en: d.title?.en ?? '' },
  sections: d.sections ?? [],
  questions: d.questions ?? [],
  deadlineDays: d.deadlineDays ?? 3,
  status: 'draft',
  revision,
});

export function formOf(
  s: StoredForm,
  facts: Pick<StudioFacts, 'today' | 'firstFormId'>,
): StudioForm {
  const first = s.id === facts.firstFormId;
  const stored = s.rule ?? (s.liveVersion ? undefined : s.draftRule);
  const rule: Rule | null = first
    ? {
        moment: 'join',
        who: 'new',
        clientIds: [],
        every: 7,
        startsOn: facts.today,
        answerIn: 3,
      }
    : stored
      ? ruleOf(stored, facts.today)
      : null;
  const live = s.liveVersion
    ? draftOf(s.id, s.liveVersion, s.live ?? s.draft)
    : null;
  return {
    draft: housed(draftOf(s.id, s.revision, s.draft)),
    live,
    ...(live && refused(live) ? { shut: true, lost: lostIn(live) } : {}),
    publishedOn: s.publishedOn ?? null,
    editedOn: s.editedOn,
    rule,
    ...(first
      ? { role: 'onboarding' as const }
      : s.rule?.trigger === 'weekly_checkin'
        ? { role: 'checkin' as const }
        : {}),
    ...(s.status === 'retired' ? { archived: true } : {}),
    // A new client always gets the first form as it was published last; every other rule names its version.
    ...(!first && s.rule && s.liveVersion && s.rule.version < s.liveVersion
      ? { behind: true }
      : {}),
    ...(s.rule ? { sends: s.rule.version } : {}),
    ...(s.rule?.follows === false ? { follows: false } : {}),
    ...(s.before ? { before: MOMENT[s.before] } : {}),
    ...(s.removable ? { removable: true } : {}),
  };
}

/** A person has one name here, whatever the language of the page. */
export const clientOf = ({ name, ...rest }: StoredClient): DeliveryClient => ({
  ...rest,
  name: { ar: name, en: name },
});
export const entryOf = (r: StoredReply): Entry => r;

/** What is written to the database, and what decides whether there is anything to write. */
export const definitionOf = (form: StaffFormDraft): Required<Definition> => ({
  title: form.title,
  sections: form.sections,
  questions: form.questions,
  deadlineDays: form.deadlineDays,
});
