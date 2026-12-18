'use client';

/*
 * P07 WO Workout Lab (S92). Three resizable panels: Plans | Days | Exercises (LAB-01), on the P06 LabFrame.
 * Data, permissions and write actions are unchanged: document edits go through lib/workout-planner/document.ts,
 * autosave/publish through useWorkoutLabWrite (same server actions as the WorkoutLab client mode it replaces).
 */
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  ListPlus,
  Maximize2,
  Minimize2,
  Plus,
  Printer,
  Replace,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useFormStatus } from 'react-dom';
import { dirFor, type Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { useLocaleMessages } from '../../../lib/i18n/LocaleProvider';
import { searchWorkoutLabExercisesAction } from '../../../app/(app)/exercise-library/actions';
import {
  addWorkoutDay,
  addWorkoutItem,
  duplicateWorkoutDay,
  duplicateWorkoutItem,
  moveWorkoutItem,
  parseWorkoutDocumentV1,
  removeWorkoutAlternative,
  removeWorkoutDay,
  removeWorkoutItem,
  reorderWorkoutAlternative as reorderAlternative,
  reorderWorkoutDay,
  reorderWorkoutItemsInDay,
  updatePlanNotes,
  updateWorkoutDay,
  updateWorkoutItem,
  updateWorkoutSet,
  type WorkoutDocumentV1,
  type WorkoutExerciseReference,
} from '../../../lib/workout-planner/document';
import { addWorkoutAlternative } from '../../../lib/workout-planner/alternatives';
import {
  isValidLoadText,
  parseRepsDraft,
  parseRestDraft,
  parseRirDraft,
  summarizeWorkoutDay,
  summarizeWorkoutPlan,
} from '../../../lib/workout-planner/lab-view';
import { cn } from '../../../lib/utils';
import {
  ActionButton,
  type ActionStatus,
} from '../../client-record/ActionButton';
import { AlertConfirm } from '../../client-record/AlertConfirm';
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
} from '../../client-record/morphing-popover';
import { Button } from '../../ds/Button';
import { StatusPill } from '../../ds/StatusPill';
import * as Sortable from '../../lab/Sortable';
import { LabFrame } from '../../lab/LabFrame';
import { PublishHold } from '../../lab/PublishHold';
import { Sheet } from '../../ui/sheet-c25/Sheet';
import { ToastSave } from '../../ui/ToastSave';
import { LabSelect } from '../LabSelect';
import type { WorkoutLabExercise } from '../workout-lab-catalog';
import { useWorkoutLabWrite } from '../use-workout-lab-write';
import './workout-lab.css';

export type LabPlanRow = {
  id: string;
  createdLabel: string;
  published: boolean;
  version?: number;
};
export type LabRevision = { id: string; number: number; printHref: string };

type Props = {
  locale: Locale;
  workspaceId: string;
  userId: string;
  base: string;
  plans: LabPlanRow[];
  selectedPlanId?: string;
  revisions: LabRevision[];
  createAction: () => Promise<void>;
  workout?: {
    initial: WorkoutDocumentV1;
    exercises: WorkoutLabExercise[] | null;
    version: number;
    published: number;
  };
};

type M = ReturnType<typeof getMessages>;
type Day = WorkoutDocumentV1['days'][number];
type Item = Day['items'][number];
type Reps = { value: number } | { min: number; max: number };
type RepsDraft = Record<string, string>;
type Invalid = {
  message: string;
  lastSaved: string;
  dayId: string;
  itemId: string;
  fieldKey: string;
};

/** Locale-aware pluralization (AR zero/one/two/few/many/other) with Western digits. */
function pluralTemplate(m: M, locale: Locale, baseKey: string, total: number) {
  const category =
    total === 0 ? 'zero' : new Intl.PluralRules(locale).select(total);
  const key = `${baseKey}.${category}` as keyof M;
  const fallback = `${baseKey}.other` as keyof M;
  const template = (m[key] ?? m[fallback] ?? m[baseKey as keyof M]) as string;
  return template.replace('{n}', String(total));
}

function count(
  m: M,
  locale: Locale,
  kind: 'sessions' | 'exercises' | 'sets',
  total: number,
) {
  return pluralTemplate(m, locale, `s92.wl.${kind}Count`, total);
}

function frameLabels(m: M) {
  return {
    group: m['s92.lab.panelsGroup'],
    back: m['s92.lab.back'],
    resize: (panel: string) => m['s92.lab.resize'].replace('{panel}', panel),
    collapse: (panel: string) =>
      m['s92.lab.collapse'].replace('{panel}', panel),
    expand: (panel: string) => m['s92.lab.expand'].replace('{panel}', panel),
    collapsed: m['s92.lab.collapsed'],
  };
}

function useNarrow(ref: RefObject<HTMLElement | null>, max: number) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setNarrow((entry?.contentRect.width ?? max) < max),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, max]);
  return narrow;
}

function dayLabel(m: M, day: Day, index: number) {
  const title = typeof day.title === 'string' ? day.title.trim() : '';
  if (title) return title;
  return day.kind === 'rest'
    ? m['s92.wl.restDay']
    : m['s92.wl.dayN'].replace('{n}', String(index + 1));
}

function repsText(reps: Reps | undefined) {
  if (!reps) return '';
  return 'value' in reps ? String(reps.value) : `${reps.min}–${reps.max}`;
}

/** C41 ActionButton bound to real form pending state for Create Plan. */
function CreatePlanSubmit({
  label,
  pendingLabel,
}: {
  label: string;
  pendingLabel: string;
}) {
  const { pending } = useFormStatus();
  return (
    <ActionButton
      type="submit"
      tone="filled"
      status={pending ? 'pending' : 'idle'}
      pendingLabel={pendingLabel}
      icon={<Plus aria-hidden size={15} />}
      className="wl-create-btn"
    >
      {label}
    </ActionButton>
  );
}

export function WorkoutLabWorkspace(props: Props) {
  const [step, setStep] = useState(props.selectedPlanId ? 1 : 0);
  const { locale } = useLocaleMessages(props.locale);
  const { workout, selectedPlanId } = props;
  if (workout && selectedPlanId)
    return (
      <PlanLab
        key={selectedPlanId}
        {...props}
        locale={locale}
        workout={workout}
        planId={selectedPlanId}
        step={step}
        setStep={setStep}
      />
    );
  const m = getMessages(locale);
  const hasAnyPlans = props.plans.length > 0;
  return (
    <div className="wl-root" data-testid="workout-lab">
      <LabFrame
        ariaLabel={m['s92.wl.title']}
        dir={dirFor(locale)}
        step={step}
        onStepChange={setStep}
        storageKey={`lifter.lab.workout.${props.userId}`}
        labels={frameLabels(m)}
        panels={[
          {
            id: 'plans',
            label: m['s92.lab.plans'],
            defaultSize: 224,
            minSize: 184,
            maxSize: 360,
            collapsible: true,
            node: (
              <PlansBody
                m={m}
                plans={props.plans}
                base={props.base}
                revisions={props.revisions}
                createAction={props.createAction}
                onPick={() => setStep(1)}
              />
            ),
          },
          {
            id: 'days',
            label: m['s92.wl.days'],
            defaultSize: 248,
            minSize: 208,
            maxSize: 420,
            collapsible: true,
            node: (
              <Placeholder
                title={hasAnyPlans ? m['s92.wl.noPlanTitle'] : m['s92.wl.days']}
                body={m['s92.wl.noPlanBody']}
                quiet={!hasAnyPlans}
              />
            ),
          },
          {
            id: 'exercises',
            label: m['s92.wl.exercises'],
            minSize: 420,
            node: (
              <Placeholder
                title={m['s92.wl.pickDayTitle']}
                body={m['s92.wl.pickDayBody']}
                quiet={!hasAnyPlans}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

function Placeholder({
  title,
  body,
  quiet,
  children,
}: {
  title: string;
  body: string;
  quiet?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn('wl-empty', quiet && 'wl-empty-quiet')}>
      <p className="wl-empty-title">{title}</p>
      <p className="wl-empty-body">{body}</p>
      {children}
    </div>
  );
}

function PlansBody({
  m,
  plans,
  planId,
  base,
  revisions,
  createAction,
  onPick,
}: Pick<Props, 'plans' | 'base' | 'revisions' | 'createAction'> & {
  m: M;
  planId?: string;
  onPick: () => void;
}) {
  const n = (v: number) => String(v);
  if (plans.length === 0) {
    return (
      <div className="wl-plans">
        <Placeholder
          title={m['staff.clientDetails.noPlans']}
          body={m['staff.clientDetails.noPlans.workout.description']}
        >
          <form action={createAction} className="wl-plans-empty-cta">
            <CreatePlanSubmit
              label={m['staff.clientDetails.newPlan']}
              pendingLabel={m['s92.lab.saving']}
            />
          </form>
        </Placeholder>
      </div>
    );
  }
  return (
    <div className="wl-plans">
      <form action={createAction} className="wl-plans-new">
        <CreatePlanSubmit
          label={m['staff.clientDetails.newPlan']}
          pendingLabel={m['s92.lab.saving']}
        />
      </form>
      <ul className="wl-list" aria-label={m['s92.lab.plans']}>
        {plans.map((plan) => {
          const selected = plan.id === planId;
          return (
            <li key={plan.id}>
              <Link
                href={`${base}&plan=${plan.id}`}
                scroll={false}
                prefetch={false}
                className="wl-plan"
                data-selected={selected || undefined}
                aria-current={selected ? 'page' : undefined}
                onClick={onPick}
              >
                <span className="wl-plan-main">
                  <bdi>{plan.createdLabel}</bdi>
                  <span className="wl-plan-meta">
                    <StatusPill tone={plan.published ? 'green' : 'gray'} dot>
                      {
                        m[
                          plan.published
                            ? 'forms.staffStatus.published'
                            : 'forms.staffStatus.draft'
                        ]
                      }
                    </StatusPill>
                    {plan.version !== undefined && (
                      <span className="wl-muted">
                        {m['forms.version'].replace(
                          '{version}',
                          n(plan.version),
                        )}
                      </span>
                    )}
                  </span>
                </span>
                <ChevronRight aria-hidden size={16} className="wl-chevron" />
              </Link>
            </li>
          );
        })}
      </ul>
      {planId && (
        <section className="wl-revisions" aria-label={m['s92.lab.revisions']}>
          <h3 className="wl-subhead">{m['s92.lab.revisions']}</h3>
          {revisions.length === 0 ? (
            <p className="wl-muted wl-pad">{m['s92.lab.noRevisions']}</p>
          ) : (
            <ul className="wl-list">
              {revisions.map((rev) => {
                const label = m['s92.lab.revision'].replace(
                  '{n}',
                  n(rev.number),
                );
                return (
                  <li key={rev.id}>
                    <Link
                      prefetch={false}
                      href={rev.printHref}
                      className="wl-plan"
                    >
                      <span className="wl-plan-main">
                        <span>{label}</span>
                        <span className="wl-muted">
                          {m['s92.lab.revisionPrint']}
                        </span>
                      </span>
                      <Printer aria-hidden size={16} className="wl-muted" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function IconBtn({
  label,
  children,
  danger,
  ...rest
}: {
  label: string;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  'aria-expanded'?: boolean;
  'data-active'?: boolean;
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className={cn('wl-icon', danger && 'wl-icon-danger')}
      aria-label={label}
      title={label}
      {...rest}
    >
      {children}
    </button>
  );
}

/** C37 MorphingPopover with canonical with-textarea spring (0.3s, bounce 0.05) + shared layoutId label. */
function NotePopover({
  label,
  hint,
  empty,
  done,
  value,
  onChange,
  testId,
  align = 'start',
  up = false,
  compact = false,
  icon,
}: {
  label: string;
  hint: string;
  empty: string;
  done: string;
  value: string;
  onChange: (value: string) => void;
  testId: string;
  align?: 'start' | 'end';
  /** Open upward (rows at the bottom of a scrolling panel). */
  up?: boolean;
  compact?: boolean;
  icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const noteId = useId();
  return (
    <MorphingPopover
      open={open}
      onOpenChange={setOpen}
      transition={{ type: 'spring', bounce: 0.05, duration: 0.3 }}
      className="wl-note"
    >
      <MorphingPopoverTrigger
        className={cn('wl-note-trigger', compact && 'wl-note-trigger-compact')}
        aria-label={label}
        title={label}
        data-active={(compact && Boolean(value.trim())) || undefined}
      >
        {compact ? (
          <>
            <span className="sr-only">{label}</span>
            {icon}
          </>
        ) : (
          <>
            <motion.span
              layoutId={`note-label-${noteId}`}
              className="wl-note-label"
            >
              {label}
            </motion.span>
            <span className="wl-note-preview" dir="auto">
              {value.trim() || empty}
            </span>
          </>
        )}
      </MorphingPopoverTrigger>
      <MorphingPopoverContent
        className={cn(
          'wl-note-pop',
          align === 'end' && 'wl-note-pop-end',
          up && 'wl-note-pop-up',
        )}
        aria-label={label}
      >
        <label className="wl-note-field">
          <motion.span
            layoutId={`note-label-${noteId}`}
            className="wl-subhead-inline"
          >
            {label}
          </motion.span>
          <textarea
            rows={4}
            data-testid={testId}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
        <div className="wl-note-foot">
          <span className="wl-muted">{hint}</span>
          <Button size="sm" variant="tinted" onClick={() => setOpen(false)}>
            {done}
          </Button>
        </div>
      </MorphingPopoverContent>
    </MorphingPopover>
  );
}

function PlanLab({
  locale,
  workspaceId,
  userId,
  base,
  plans,
  planId,
  revisions,
  createAction,
  workout,
  step,
  setStep,
}: Props & {
  workout: NonNullable<Props['workout']>;
  planId: string;
  step: number;
  setStep: (n: number) => void;
}) {
  const m = getMessages(locale);
  const reduceMotion = useReducedMotion();
  const dir = dirFor(locale);
  const { exercises } = workout;
  const lab = useWorkoutLabWrite({
    initial: workout.initial,
    planId,
    version: workout.version,
    published: workout.published,
  });
  const { document, setDocument, dirty, busy, publishing, status } = lab;
  const [dayId, setDayId] = useState<string | null>(
    workout.initial.days[0]?.id ?? null,
  );
  const [drafts, setDrafts] = useState<RepsDraft>({});
  const [invalid, setInvalid] = useState<Record<string, Invalid>>({});
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);
  const [deleteDay, setDeleteDay] = useState<string | null>(null);
  const [deleteItem, setDeleteItem] = useState<string | null>(null);
  const [deleteSet, setDeleteSet] = useState<{
    itemId: string;
    setId: string;
    ordinal: number;
    itemName: string;
  } | null>(null);
  const [deleteAlt, setDeleteAlt] = useState<{
    itemId: string;
    altIndex: number;
    altLabel: string;
    itemName: string;
  } | null>(null);
  const [expandedDesc, setExpandedDesc] = useState<Record<string, boolean>>({});
  const [collapsedExercises, setCollapsedExercises] = useState<
    Record<string, boolean>
  >({});
  const [focusMode, setFocusMode] = useState(false);
  const previousFocusStep = useRef(step);
  const [adding, setAdding] = useState(false);
  const [announce, setAnnounce] = useState('');

  const rootRef = useRef<HTMLDivElement>(null);
  const addDayBtnRef = useRef<HTMLButtonElement>(null);
  const addExerciseBtnRef = useRef<HTMLButtonElement>(null);
  const dialogTriggerRef = useRef<HTMLElement | null>(null);
  const small = useNarrow(rootRef, 900);

  const days = document.days;
  const day = days.find((d) => d.id === dayId) ?? null;
  const dayIndex = day ? days.indexOf(day) : -1;
  const plan = useMemo(() => summarizeWorkoutPlan(document), [document]);
  const dayCounts = day ? summarizeWorkoutDay(day) : null;
  const hasExercises = plan.exercises > 0;
  const hasInvalid = Object.keys(invalid).length > 0;
  const invalidDayIds = useMemo(
    () => new Set(Object.values(invalid).map((entry) => entry.dayId)),
    [invalid],
  );
  const n = (v: number) => String(v);

  // Preserve the selected session for this user's plan across reloads without
  // introducing a client/server hydration difference.
  useEffect(() => {
    let frame = 0;
    try {
      const saved = window.localStorage.getItem(
        `lifter.lab.workout.${userId}.${planId}.day`,
      );
      if (saved) {
        frame = window.requestAnimationFrame(() => {
          if (days.some((entry) => entry.id === saved)) setDayId(saved);
        });
      }
    } catch {
      /* session-only if storage is unavailable */
    }
    return () => {
      if (typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(frame);
      }
    };
  }, [userId, planId, days]);
  useEffect(() => {
    if (!dayId) return;
    try {
      window.localStorage.setItem(
        `lifter.lab.workout.${userId}.${planId}.day`,
        dayId,
      );
    } catch {
      /* session-only if storage is unavailable */
    }
  }, [userId, planId, dayId]);

  /** Prune orphaned draft/error keys after remove/kind-change and keep dayId fresh after move (P07-S03). */
  function reconcileFieldState(nextDoc: WorkoutDocumentV1) {
    const itemDay = new Map<string, string>();
    const setDay = new Map<string, string>();
    for (const d of nextDoc.days) {
      if (d.kind !== 'session') continue;
      for (const it of d.items) {
        itemDay.set(it.id, d.id);
        for (const s of it.sets) setDay.set(s.id, d.id);
      }
    }
    const ownerDay = (key: string): string | undefined => {
      if (key.startsWith('load-')) return setDay.get(key.slice(5));
      if (key.startsWith('reps-value-')) return itemDay.get(key.slice(11));
      if (key.startsWith('reps-min-')) return itemDay.get(key.slice(9));
      if (key.startsWith('reps-max-')) return itemDay.get(key.slice(9));
      if (key.startsWith('reps-')) return itemDay.get(key.slice(5));
      if (key.startsWith('rest-')) return itemDay.get(key.slice(5));
      if (key.startsWith('rir-')) return itemDay.get(key.slice(4));
      return undefined;
    };
    setDrafts((prev) => {
      let changed = false;
      const next: RepsDraft = {};
      for (const [k, v] of Object.entries(prev)) {
        if (ownerDay(k)) next[k] = v;
        else changed = true;
      }
      return changed ? next : prev;
    });
    setInvalid((prev) => {
      let changed = false;
      const next: Record<string, Invalid> = {};
      for (const [k, entry] of Object.entries(prev)) {
        const currentDayId = ownerDay(k);
        if (!currentDayId) {
          changed = true;
        } else if (currentDayId !== entry.dayId) {
          next[k] = { ...entry, dayId: currentDayId };
          changed = true;
        } else {
          next[k] = entry;
        }
      }
      return changed ? next : prev;
    });
  }

  /** Apply a document edit; the document validator is the only authority (rejections surface, never throw). */
  function commit(update: () => WorkoutDocumentV1): boolean {
    try {
      const nextDoc = update();
      setDocument(nextDoc);
      reconcileFieldState(nextDoc);
      setRejected(false);
      return true;
    } catch {
      setRejected(true);
      return false;
    }
  }

  useEffect(() => {
    if (!pendingFocus) return;
    const el =
      rootRef.current?.querySelector<HTMLElement>(
        `[data-wl-field][data-testid="${pendingFocus}"]`,
      ) ??
      rootRef.current?.querySelector<HTMLElement>(
        '[data-wl-field][aria-invalid="true"]',
      );
    if (!el) return;
    el.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    el.focus();
    setPendingFocus(null);
  }, [pendingFocus, dayId, step]);

  function setField(key: string, value: string | null) {
    setDrafts((d) => {
      const c = { ...d };
      if (value === null) delete c[key];
      else c[key] = value;
      return c;
    });
  }
  function setInvalidField(key: string, value: Invalid | null) {
    setInvalid((d) => {
      const c = { ...d };
      if (value === null) delete c[key];
      else c[key] = value;
      return c;
    });
  }

  function addDay(kind: 'session' | 'rest') {
    const id = crypto.randomUUID();
    if (
      commit(() =>
        addWorkoutDay(document, { id, kind, title: '', notes: '', items: [] }),
      )
    ) {
      setDayId(id);
      setStep(2);
    }
  }

  /** Navigate to the first invalid field across any day/mobile step and focus it (P07-S03). */
  function focusFirstInvalid() {
    let target: Invalid | undefined;
    outer: for (const d of days) {
      for (const it of d.items) {
        for (const k of [`reps-${it.id}`, `rest-${it.id}`, `rir-${it.id}`]) {
          if (invalid[k]) {
            target = invalid[k];
            break outer;
          }
        }
        for (const s of it.sets) {
          if (invalid[`load-${s.id}`]) {
            target = invalid[`load-${s.id}`];
            break outer;
          }
        }
      }
    }
    target ??= Object.values(invalid)[0];
    if (!target) {
      rootRef.current
        ?.querySelector<HTMLElement>('[data-wl-field][aria-invalid="true"]')
        ?.focus();
      return;
    }
    setAdding(false);
    if (target.dayId !== dayId) setDayId(target.dayId);
    setStep(2);
    setPendingFocus(target.fieldKey);
  }

  const saveState: ActionStatus = busy
    ? 'pending'
    : status === 'failure' || status === 'stale' || hasInvalid
      ? 'error'
      : status === 'success' && !dirty
        ? 'success'
        : 'idle';
  const canPublish =
    !dirty &&
    !busy &&
    !publishing &&
    !hasInvalid &&
    hasExercises &&
    status !== 'stale' &&
    status !== 'failure';

  const toolbar = (
    <div className="wl-toolbar">
      <div className="wl-toolbar-state" role="status" aria-live="polite">
        <StatusPill tone={hasInvalid ? 'red' : 'gray'} dot>
          {m['forms.staffStatus.draft']}
        </StatusPill>
        <span className={hasInvalid ? 'wl-error' : 'wl-muted'}>
          {hasInvalid
            ? m['s92.lab.invalidDraft']
            : busy
              ? m['s92.lab.saving']
              : dirty
                ? m['s92.lab.unsaved']
                : m['s92.lab.saved']}
        </span>
      </div>
      <div className="wl-toolbar-actions">
        <Button
          variant="gray"
          aria-pressed={focusMode}
          data-testid="workout-focus-mode"
          onClick={() =>
            setFocusMode((value) => {
              if (!value) {
                previousFocusStep.current = step;
                setStep(2);
                return true;
              }
              setStep(previousFocusStep.current);
              return false;
            })
          }
        >
          {focusMode ? (
            <EyeOff aria-hidden size={15} />
          ) : (
            <Eye aria-hidden size={15} />
          )}
          {focusMode ? m['s92.lab.exitFocusMode'] : m['s92.lab.focusMode']}
        </Button>
        {status === 'stale' && (
          <Button
            variant="gray"
            onClick={() => window.location.reload()}
            data-testid="reload-draft"
          >
            {m['forms.reloadDraft']}
          </Button>
        )}
        <ActionButton
          tone="gray"
          status={saveState}
          disabled={status === 'stale' || (!dirty && !hasInvalid)}
          pendingLabel={m['s92.lab.saving']}
          successLabel={m['s92.lab.saved']}
          errorLabel={hasInvalid ? m['s92.wl.fixErrors'] : m['s92.lab.retry']}
          onClick={() => {
            if (hasInvalid) {
              focusFirstInvalid();
              return;
            }
            void lab.saveDraft('save_draft');
          }}
        >
          {m['planner.saveAsDraft']}
        </ActionButton>
        <PublishHold
          disabled={!canPublish}
          disabledReason={
            hasInvalid
              ? m['s92.lab.publishInvalid']
              : m['s92.wl.publishBlocked']
          }
          labels={{
            idle: m['s92.lab.publishIdle'],
            holding: m['s92.lab.publishHolding'],
            publishing: m['s92.lab.publishing'],
            published: m['s92.lab.published'],
            help: m['s92.lab.publishHelp'],
          }}
          onPublish={() => lab.publish()}
        />
      </div>
    </div>
  );

  const dayActionsLabel = (name: string) =>
    m['s92.wl.dayActions'].replace('{name}', name);

  const daysPanel = (
    <div className="wl-daylist">
      <div className="wl-plan-head">
        <p className="wl-summary" data-testid="plan-summary">
          {[
            count(m, locale, 'sessions', plan.sessions),
            count(m, locale, 'exercises', plan.exercises),
            count(m, locale, 'sets', plan.workingSets),
          ].join(' · ')}
        </p>
        <NotePopover
          label={m['s92.wl.planNotes']}
          hint={m['s92.lab.noteHint']}
          empty={m['s92.lab.noteEmpty']}
          done={m['s92.lab.noteDone']}
          value={document.notes ?? ''}
          testId="plan-notes"
          onChange={(value) => commit(() => updatePlanNotes(document, value))}
        />
      </div>
      <div className="wl-row-head">
        <Button
          ref={addDayBtnRef}
          size="sm"
          variant="tinted"
          data-testid="add-session"
          onClick={() => addDay('session')}
        >
          <Plus aria-hidden size={14} />
          {m['s92.wl.addSession']}
        </Button>
        <Button
          size="sm"
          variant="gray"
          data-testid="add-rest-day"
          onClick={() => addDay('rest')}
        >
          <Plus aria-hidden size={14} />
          {m['s92.wl.addRestDay']}
        </Button>
      </div>
      {days.length === 0 ? (
        <Placeholder
          title={m['s92.wl.noDaysTitle']}
          body={m['s92.wl.noDaysBody']}
        />
      ) : (
        <ol className="wl-list" data-testid="day-list">
          {days.map((entry, index) => {
            const selected = entry.id === dayId;
            const dayHasError = invalidDayIds.has(entry.id);
            const name = dayLabel(m, entry, index);
            const counts = summarizeWorkoutDay(entry);
            return (
              <li
                key={entry.id}
                className="wl-day-row"
                data-selected={selected || undefined}
                data-invalid={dayHasError || undefined}
                data-testid={`day-${entry.id}`}
              >
                <button
                  type="button"
                  className="wl-day-main"
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => {
                    setDayId(entry.id);
                    setAdding(false);
                    setStep(2);
                  }}
                >
                  <span className="wl-day-name" dir="auto">
                    {name}
                    {dayHasError && (
                      <span
                        className="wl-day-invalid-dot"
                        title={m['s92.wl.dayHasInvalid']}
                        aria-label={m['s92.wl.dayHasInvalid']}
                      />
                    )}
                  </span>
                  <span className="wl-muted">
                    {entry.kind === 'rest'
                      ? m['s92.wl.kindRest']
                      : `${count(m, locale, 'exercises', counts.exercises)} · ${count(m, locale, 'sets', counts.workingSets)}`}
                  </span>
                </button>
                {selected && (
                  <div
                    className="wl-day-actions"
                    role="group"
                    aria-label={dayActionsLabel(name)}
                  >
                    <IconBtn
                      label={m['s92.wl.moveDayUp'].replace('{name}', name)}
                      disabled={index === 0}
                      onClick={() =>
                        commit(() =>
                          reorderWorkoutDay(document, entry.id, 'up'),
                        )
                      }
                    >
                      <ArrowUp aria-hidden size={15} />
                    </IconBtn>
                    <IconBtn
                      label={m['s92.wl.moveDayDown'].replace('{name}', name)}
                      disabled={index === days.length - 1}
                      onClick={() =>
                        commit(() =>
                          reorderWorkoutDay(document, entry.id, 'down'),
                        )
                      }
                    >
                      <ArrowDown aria-hidden size={15} />
                    </IconBtn>
                    <IconBtn
                      label={m['s92.wl.duplicateDay'].replace('{name}', name)}
                      onClick={() =>
                        commit(() =>
                          duplicateWorkoutDay(document, entry.id, () =>
                            crypto.randomUUID(),
                          ),
                        )
                      }
                    >
                      <Copy aria-hidden size={15} />
                    </IconBtn>
                    <IconBtn
                      label={m['s92.wl.removeDay'].replace('{name}', name)}
                      danger
                      onClick={(e) => {
                        dialogTriggerRef.current = e.currentTarget;
                        setDeleteDay(entry.id);
                      }}
                    >
                      <Trash2 aria-hidden size={15} />
                    </IconBtn>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );

  /* ---------- exercise editing ---------- */

  function commitReps(
    ownerDayId: string,
    item: Item,
    key: string,
    raw: string,
    lastSaved: string,
  ) {
    const current = item.reps as Reps | undefined;
    const isRange = !!current && 'min' in current;
    const text = (k: string, fallback: string) =>
      drafts[`${k}-${item.id}`] ?? fallback;
    const minNow = isRange ? String(current.min) : '';
    const maxNow = isRange ? String(current.max) : '';
    const valueNow = current && 'value' in current ? String(current.value) : '';
    const next =
      key === 'value'
        ? { mode: 'fixed' as const, value: raw }
        : {
            mode: 'range' as const,
            min: key === 'min' ? raw : text('reps-min', minNow),
            max: key === 'max' ? raw : text('reps-max', maxNow),
          };
    const clearing =
      (next.mode === 'fixed' && next.value.trim() === '') ||
      (next.mode === 'range' &&
        next.min.trim() === '' &&
        next.max.trim() === '');
    const parsed = clearing ? undefined : parseRepsDraft(next);
    if (parsed === null) {
      const fieldKey = `reps-${key}-${item.id}`;
      setField(fieldKey, raw);
      setInvalidField(`reps-${item.id}`, {
        message: m['s92.wl.invalidReps'],
        lastSaved: lastSaved || valueNow,
        dayId: ownerDayId,
        itemId: item.id,
        fieldKey,
      });
      return;
    }
    if (
      commit(() =>
        updateWorkoutItem(document, item.id, {
          reps: parsed as Reps | undefined,
        }),
      )
    ) {
      for (const k of ['value', 'min', 'max'])
        setField(`reps-${k}-${item.id}`, null);
      setInvalidField(`reps-${item.id}`, null);
    }
  }

  function commitSimple(
    ownerDayId: string,
    item: Item,
    field: 'rest' | 'rir',
    raw: string,
    lastSaved: string,
  ) {
    const parsed = field === 'rest' ? parseRestDraft(raw) : parseRirDraft(raw);
    const key = `${field}-${item.id}`;
    if (parsed === null) {
      setField(key, raw);
      setInvalidField(key, {
        message:
          m[field === 'rest' ? 's92.wl.invalidRest' : 's92.wl.invalidRir'],
        lastSaved,
        dayId: ownerDayId,
        itemId: item.id,
        fieldKey: key,
      });
      return;
    }
    if (
      commit(() =>
        updateWorkoutItem(
          document,
          item.id,
          field === 'rest' ? { restSec: parsed } : { rir: parsed },
        ),
      )
    ) {
      setField(key, null);
      setInvalidField(key, null);
    }
  }

  function commitLoad(
    ownerDayId: string,
    itemId: string,
    setId: string,
    mode: 'added_weight' | 'assisted',
    unit: 'kg' | 'lb',
    raw: string,
    lastSaved: string,
  ) {
    const key = `load-${setId}`;
    if (!isValidLoadText(raw)) {
      setField(key, raw);
      setInvalidField(key, {
        message: m['s92.wl.invalidLoad'],
        lastSaved,
        dayId: ownerDayId,
        itemId,
        fieldKey: key,
      });
      return;
    }
    if (
      commit(() =>
        updateWorkoutSet(document, setId, {
          load: { mode, value: raw, unit },
        }),
      )
    ) {
      setField(key, null);
      setInvalidField(key, null);
    }
  }

  function mutateItem(itemId: string, change: (item: Item) => void) {
    commit(() => {
      const current = parseWorkoutDocumentV1(document);
      const target = current.days
        .flatMap((d) => d.items)
        .find((i) => i.id === itemId);
      if (!target) throw new Error('invalid_document');
      change(target);
      return parseWorkoutDocumentV1(current);
    });
  }

  const addExercise = (option: WorkoutLabExercise): boolean => {
    if (!day) return false;
    const ok = commit(() =>
      addWorkoutItem(document, day.id, {
        id: crypto.randomUUID(),
        exercise: option.reference,
        name: option.label,
        alternatives: [],
        sets: [],
      }),
    );
    if (ok) setAnnounce(m['s92.wl.added'].replace('{name}', option.label));
    return ok;
  };

  const closeDesktopPicker = () => {
    setAdding(false);
    requestAnimationFrame(() => addExerciseBtnRef.current?.focus());
  };

  const picker = (
    <ExerciseSearch
      key={day?.id ?? 'none'}
      locale={locale}
      workspaceId={workspaceId}
      m={m}
      exercises={exercises}
      onAdd={addExercise}
      onClose={small ? undefined : closeDesktopPicker}
    />
  );

  const otherSessionDays = (current: Day) =>
    days.filter((d) => d.kind === 'session' && d.id !== current.id);

  function exerciseRow(item: Item, index: number, current: Day) {
    const itemName = typeof item.name === 'string' ? item.name : '';
    const itemDesc =
      typeof item.description === 'string' ? item.description.trim() : '';
    const longDesc = itemDesc.length > 140;
    const isDescExpanded = !!expandedDesc[item.id];
    const reps = item.reps as Reps | undefined;
    const isRange = !!reps && 'min' in reps;
    const sets = item.sets;
    let workingNo = 0;
    const isCollapsed = Boolean(collapsedExercises[item.id]);
    const moveTargets = otherSessionDays(current);
    const meta = [
      count(m, locale, 'sets', sets.length),
      reps ? `${repsText(reps)} ${m['s92.wl.repsUnit']}` : null,
      typeof item.restSec === 'number'
        ? m['s92.wl.restMeta'].replace('{n}', String(item.restSec))
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
    const repsInvalid = invalid[`reps-${item.id}`];
    const restInvalid = invalid[`rest-${item.id}`];
    const rirInvalid = invalid[`rir-${item.id}`];
    return (
      <Sortable.Item key={item.id} value={item.id} asChild>
        <li
          className="wl-ex"
          data-testid={`exercise-${item.id}`}
          data-collapsed={isCollapsed || undefined}
        >
          <div className="wl-ex-top">
            <Sortable.ItemHandle
              className="wl-handle"
              aria-roledescription={m['s92.wl.sortableHandle']}
              aria-label={m['s92.wl.dragExercise'].replace('{name}', itemName)}
            >
              <GripVertical aria-hidden size={16} />
            </Sortable.ItemHandle>
            <div className="wl-ex-title">
              <span className="wl-ex-name" dir="auto">
                {itemName}
              </span>
              <span className="wl-muted">{meta}</span>
            </div>
            <div
              className="wl-ex-actions"
              role="group"
              aria-label={dayActionsLabel(itemName)}
            >
              <AlternativePopover
                label={m['s92.wl.addAlternatives']}
                locale={locale}
                title={m['s92.wl.manageAlternatives']}
                limitLabel={m['s92.wl.alternativeLimit']}
                searchLabel={m['s92.wl.searchExercises']}
                placeholder={m['s92.wl.searchPlaceholder']}
                noResults={m['s92.wl.noResults'].replace('{q}', '')}
                unavailable={m['s92.wl.libraryUnavailable']}
                m={m}
                workspaceId={workspaceId}
                options={exercises}
                value={item.alternatives as WorkoutExerciseReference[]}
                onToggle={(option) => {
                  const refs = item.alternatives as WorkoutExerciseReference[];
                  const found = refs.findIndex(
                    (ref) =>
                      ref.identity_id === option.reference.identity_id &&
                      ref.source === option.reference.source &&
                      ref.workspace_id === option.reference.workspace_id,
                  );
                  if (found >= 0)
                    commit(() =>
                      removeWorkoutAlternative(document, item.id, found),
                    );
                  else
                    mutateItem(item.id, (target) => {
                      target.alternatives = addWorkoutAlternative(
                        target.alternatives as WorkoutExerciseReference[],
                        option.reference,
                      );
                    });
                }}
                onRemove={(index) => {
                  const ref = (item.alternatives as WorkoutExerciseReference[])[
                    index
                  ];
                  const altLabel =
                    exercises?.find(
                      (option) =>
                        option.reference.identity_id === ref?.identity_id,
                    )?.label ??
                    m['s92.wl.alternativeN'].replace('{n}', String(index + 1));
                  setDeleteAlt({
                    itemId: item.id,
                    altIndex: index,
                    altLabel,
                    itemName,
                  });
                }}
                onMove={(from, to) =>
                  commit(() => reorderAlternative(document, item.id, from, to))
                }
              />
              <ExerciseChoicePopover
                label={m['s92.wl.replaceExercise']}
                locale={locale}
                title={m['s92.wl.chooseReplacement']}
                searchLabel={m['s92.wl.searchExercises']}
                placeholder={m['s92.wl.searchPlaceholder']}
                noResults={m['s92.wl.noResults'].replace('{q}', '')}
                unavailable={m['s92.wl.libraryUnavailable']}
                m={m}
                workspaceId={workspaceId}
                options={exercises}
                onChoose={(option) =>
                  commit(() =>
                    updateWorkoutItem(document, item.id, {
                      exercise: option.reference,
                      name: option.label,
                      description: '',
                    }),
                  )
                }
              />
              <NotePopover
                label={m['s92.wl.exerciseNote']}
                hint={m['s92.lab.noteHint']}
                empty={m['s92.lab.noteEmpty']}
                done={m['s92.lab.noteDone']}
                value={typeof item.notes === 'string' ? item.notes : ''}
                testId={`exercise-note-${item.id}`}
                up
                compact
                icon={<StickyNote aria-hidden size={16} />}
                onChange={(value) =>
                  commit(() =>
                    updateWorkoutItem(document, item.id, { notes: value }),
                  )
                }
              />
              <IconBtn
                label={m['s92.wl.duplicateExercise'].replace(
                  '{name}',
                  itemName,
                )}
                onClick={() =>
                  commit(() =>
                    duplicateWorkoutItem(document, item.id, () =>
                      crypto.randomUUID(),
                    ),
                  )
                }
              >
                <Copy aria-hidden size={15} />
              </IconBtn>
              <IconBtn
                label={m['s92.wl.removeExercise'].replace('{name}', itemName)}
                danger
                onClick={(e) => {
                  dialogTriggerRef.current = e.currentTarget;
                  setDeleteItem(item.id);
                }}
              >
                <Trash2 aria-hidden size={15} />
              </IconBtn>
              <IconBtn
                label={
                  isCollapsed
                    ? m['s92.wl.expandExercise'].replace('{name}', itemName)
                    : m['s92.wl.collapseExercise'].replace('{name}', itemName)
                }
                aria-expanded={!isCollapsed}
                onClick={() =>
                  setCollapsedExercises((previous) => ({
                    ...previous,
                    [item.id]: !previous[item.id],
                  }))
                }
              >
                {isCollapsed ? (
                  <Eye aria-hidden size={15} />
                ) : (
                  <EyeOff aria-hidden size={15} />
                )}
              </IconBtn>
            </div>
          </div>
          <AnimatePresence initial={false}>
            {!isCollapsed && (
              <motion.div
                key="exercise-details"
                className="wl-ex-details"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { duration: 0.18, ease: 'easeOut' }
                }
                style={{ overflow: 'hidden' }}
              >
                {itemDesc && (
                  <div
                    className="wl-ex-desc-wrap"
                    data-testid={`exercise-desc-${item.id}`}
                  >
                    <p
                      className={cn(
                        'wl-ex-desc',
                        longDesc && !isDescExpanded && 'wl-ex-desc-clamp',
                      )}
                      dir="auto"
                    >
                      {itemDesc}
                    </p>
                    {longDesc && (
                      <button
                        type="button"
                        className="wl-desc-toggle"
                        aria-expanded={isDescExpanded}
                        onClick={() =>
                          setExpandedDesc((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }))
                        }
                      >
                        {isDescExpanded
                          ? m['s92.wl.showLess']
                          : m['s92.wl.showMore']}
                      </button>
                    )}
                  </div>
                )}

                <div className="wl-presc">
                  <div className="wl-presc-reps">
                    <LabSelect
                      locale={locale}
                      label={m['s92.wl.repsMode']}
                      value={isRange ? 'range' : 'fixed'}
                      options={[
                        { value: 'fixed', label: m['s92.wl.repsFixed'] },
                        { value: 'range', label: m['s92.wl.repsRange'] },
                      ]}
                      dataField="reps-mode"
                      onChange={(mode) => {
                        const base =
                          reps && 'min' in reps
                            ? reps.min
                            : reps && 'value' in reps
                              ? reps.value
                              : 8;
                        for (const k of ['value', 'min', 'max'])
                          setField(`reps-${k}-${item.id}`, null);
                        setInvalidField(`reps-${item.id}`, null);
                        commit(() =>
                          updateWorkoutItem(document, item.id, {
                            reps:
                              mode === 'fixed'
                                ? { value: base }
                                : { min: base, max: Math.min(100, base + 2) },
                          }),
                        );
                      }}
                    />
                    {isRange ? (
                      <>
                        <NumInput
                          label={m['s92.wl.repsMin']}
                          fieldKey={`reps-min-${item.id}`}
                          value={
                            drafts[`reps-min-${item.id}`] ?? String(reps.min)
                          }
                          invalid={repsInvalid}
                          describedBy={`err-reps-${item.id}`}
                          onChange={(raw) =>
                            commitReps(
                              current.id,
                              item,
                              'min',
                              raw,
                              String(reps.min),
                            )
                          }
                        />
                        <span className="wl-muted" aria-hidden>
                          –
                        </span>
                        <NumInput
                          label={m['s92.wl.repsMax']}
                          fieldKey={`reps-max-${item.id}`}
                          value={
                            drafts[`reps-max-${item.id}`] ?? String(reps.max)
                          }
                          invalid={repsInvalid}
                          describedBy={`err-reps-${item.id}`}
                          onChange={(raw) =>
                            commitReps(
                              current.id,
                              item,
                              'max',
                              raw,
                              String(reps.max),
                            )
                          }
                        />
                      </>
                    ) : (
                      <NumInput
                        label={m['s92.wl.reps']}
                        fieldKey={`reps-value-${item.id}`}
                        value={
                          drafts[`reps-value-${item.id}`] ??
                          (reps && 'value' in reps ? String(reps.value) : '')
                        }
                        invalid={repsInvalid}
                        describedBy={`err-reps-${item.id}`}
                        onChange={(raw) =>
                          commitReps(
                            current.id,
                            item,
                            'value',
                            raw,
                            reps && 'value' in reps ? String(reps.value) : '',
                          )
                        }
                      />
                    )}
                  </div>
                  <label className="wl-field">
                    <span className="wl-muted">{m['s92.wl.rest']}</span>
                    <NumInput
                      label={m['s92.wl.rest']}
                      fieldKey={`rest-${item.id}`}
                      step={15}
                      value={
                        drafts[`rest-${item.id}`] ?? String(item.restSec ?? '')
                      }
                      invalid={restInvalid}
                      describedBy={`err-rest-${item.id}`}
                      bare
                      onChange={(raw) =>
                        commitSimple(
                          current.id,
                          item,
                          'rest',
                          raw,
                          String(item.restSec ?? ''),
                        )
                      }
                    />
                  </label>
                  <label className="wl-field">
                    <span className="wl-muted">{m['s92.wl.rir']}</span>
                    <NumInput
                      label={m['s92.wl.rir']}
                      fieldKey={`rir-${item.id}`}
                      value={drafts[`rir-${item.id}`] ?? String(item.rir ?? '')}
                      invalid={rirInvalid}
                      describedBy={`err-rir-${item.id}`}
                      bare
                      onChange={(raw) =>
                        commitSimple(
                          current.id,
                          item,
                          'rir',
                          raw,
                          String(item.rir ?? ''),
                        )
                      }
                    />
                  </label>
                </div>
                {(
                  [
                    ['reps', repsInvalid],
                    ['rest', restInvalid],
                    ['rir', rirInvalid],
                  ] as const
                ).map(([k, err]) =>
                  err ? (
                    <p
                      key={k}
                      id={`err-${k}-${item.id}`}
                      className="wl-error wl-field-error"
                      role="alert"
                    >
                      {err.message}{' '}
                      <span className="wl-muted">
                        (
                        {m['s92.lab.lastSavedValue'].replace(
                          '{value}',
                          err.lastSaved || '—',
                        )}
                        )
                      </span>
                    </p>
                  ) : null,
                )}

                <div
                  className="wl-sets"
                  role="group"
                  aria-label={m['s92.wl.sets']}
                >
                  {sets.length === 0 ? (
                    <p className="wl-muted wl-nosets">{m['s92.wl.noSets']}</p>
                  ) : (
                    <>
                      <div className="wl-set-head" aria-hidden="true">
                        <span>{m['s92.wl.colSet']}</span>
                        <span>{m['s92.wl.colType']}</span>
                        <span>{m['s92.wl.colLoad']}</span>
                        <span>{m['s92.wl.colValue']}</span>
                        <span>{m['s92.wl.colUnit']}</span>
                        <span>{m['s92.wl.colReps']}</span>
                        <span />
                      </div>
                      {sets.map((set) => {
                        const load = set.load as
                          | { mode: 'bodyweight' }
                          | {
                              mode: 'added_weight' | 'assisted';
                              value: string;
                              unit: 'kg' | 'lb';
                            };
                        const warm = set.type === 'warmup';
                        if (!warm) workingNo += 1;
                        const ordinal = sets.indexOf(set) + 1;
                        const loadKey = `load-${set.id}`;
                        const loadErr = invalid[loadKey];
                        const sharedReps = reps ? repsText(reps) : '—';
                        return (
                          <div
                            key={set.id}
                            className="wl-set"
                            data-testid={`set-${set.id}`}
                            data-warmup={warm || undefined}
                            data-bw={load.mode === 'bodyweight' || undefined}
                          >
                            <span
                              className="wl-set-no"
                              title={m['s92.wl.setN'].replace(
                                '{n}',
                                n(ordinal),
                              )}
                            >
                              <span className="sr-only">
                                {m['s92.wl.setN'].replace('{n}', n(ordinal))}
                              </span>
                              <span aria-hidden>
                                {warm ? m['s92.wl.warmupShort'] : n(workingNo)}
                              </span>
                            </span>
                            <div className="wl-set-type">
                              <LabSelect
                                locale={locale}
                                label={m['s92.wl.setType']}
                                value={set.type}
                                options={[
                                  {
                                    value: 'working',
                                    label: m['s92.wl.working'],
                                  },
                                  {
                                    value: 'warmup',
                                    label: m['s92.wl.warmup'],
                                  },
                                ]}
                                dataField="set-type"
                                onChange={(type) =>
                                  commit(() =>
                                    updateWorkoutSet(document, set.id, {
                                      type: type as 'warmup' | 'working',
                                    }),
                                  )
                                }
                              />
                            </div>
                            <div className="wl-set-mode">
                              <LabSelect
                                locale={locale}
                                label={m['s92.wl.loadMode']}
                                value={load.mode}
                                options={[
                                  {
                                    value: 'bodyweight',
                                    label: m['s92.wl.bodyweight'],
                                  },
                                  {
                                    value: 'added_weight',
                                    label: m['s92.wl.addedWeight'],
                                  },
                                  {
                                    value: 'assisted',
                                    label: m['s92.wl.assisted'],
                                  },
                                ]}
                                dataField="load-mode"
                                onChange={(mode) => {
                                  setField(loadKey, null);
                                  setInvalidField(loadKey, null);
                                  commit(() =>
                                    updateWorkoutSet(document, set.id, {
                                      load:
                                        mode === 'bodyweight'
                                          ? { mode: 'bodyweight' }
                                          : {
                                              mode: mode as
                                                'added_weight' | 'assisted',
                                              value:
                                                load.mode === 'bodyweight'
                                                  ? '10.0'
                                                  : load.value,
                                              unit:
                                                load.mode === 'bodyweight'
                                                  ? 'kg'
                                                  : load.unit,
                                            },
                                    }),
                                  );
                                }}
                              />
                            </div>
                            {load.mode !== 'bodyweight' ? (
                              <>
                                <div className="wl-set-val">
                                  <NumInput
                                    label={m['s92.wl.loadValue']}
                                    fieldKey={loadKey}
                                    decimal
                                    value={drafts[loadKey] ?? load.value}
                                    invalid={loadErr}
                                    describedBy={`err-${loadKey}`}
                                    className="wl-set-value"
                                    onChange={(raw) =>
                                      commitLoad(
                                        current.id,
                                        item.id,
                                        set.id,
                                        load.mode as
                                          'added_weight' | 'assisted',
                                        load.unit,
                                        raw,
                                        load.value,
                                      )
                                    }
                                  />
                                </div>
                                <div className="wl-set-unit">
                                  <LabSelect
                                    locale={locale}
                                    label={m['s92.wl.unit']}
                                    value={load.unit}
                                    options={[
                                      { value: 'kg', label: m['s92.wl.kg'] },
                                      { value: 'lb', label: m['s92.wl.lb'] },
                                    ]}
                                    dataField="load-unit"
                                    onChange={(unit) =>
                                      commit(() =>
                                        updateWorkoutSet(document, set.id, {
                                          load: {
                                            mode: load.mode as
                                              'added_weight' | 'assisted',
                                            value: load.value,
                                            unit: unit as 'kg' | 'lb',
                                          },
                                        }),
                                      )
                                    }
                                  />
                                </div>
                              </>
                            ) : (
                              <>
                                <span
                                  className="wl-set-val wl-set-dash"
                                  aria-hidden="true"
                                >
                                  —
                                </span>
                                <span
                                  className="wl-set-unit wl-set-dash"
                                  aria-hidden="true"
                                >
                                  —
                                </span>
                              </>
                            )}
                            <span
                              className="wl-set-reps"
                              title={m['s92.wl.repsSharedHint']}
                              aria-label={`${m['s92.wl.reps']}: ${sharedReps}`}
                            >
                              <span
                                className="wl-set-reps-lbl"
                                aria-hidden="true"
                              >
                                {m['s92.wl.colReps']}
                              </span>
                              <span dir="ltr">{sharedReps}</span>
                            </span>
                            <IconBtn
                              label={m['s92.wl.removeSet'].replace(
                                '{n}',
                                n(ordinal),
                              )}
                              danger
                              onClick={(e) => {
                                dialogTriggerRef.current = e.currentTarget;
                                setDeleteSet({
                                  itemId: item.id,
                                  setId: set.id,
                                  ordinal,
                                  itemName,
                                });
                              }}
                            >
                              <Trash2 aria-hidden size={15} />
                            </IconBtn>
                            {loadErr && (
                              <p
                                id={`err-${loadKey}`}
                                className="wl-error wl-set-error"
                                role="alert"
                              >
                                {loadErr.message}{' '}
                                <span className="wl-muted">
                                  (
                                  {m['s92.lab.lastSavedValue'].replace(
                                    '{value}',
                                    loadErr.lastSaved,
                                  )}
                                  )
                                </span>
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </>
                  )}
                  <button
                    type="button"
                    className="wl-link wl-add-set"
                    data-testid={`add-set-${item.id}`}
                    onClick={() =>
                      mutateItem(item.id, (target) => {
                        target.sets.push({
                          id: crypto.randomUUID(),
                          type: 'working',
                          load: { mode: 'bodyweight' },
                        });
                      })
                    }
                  >
                    <Plus aria-hidden size={14} />
                    {m['s92.wl.addSet']}
                  </button>
                </div>

                <div className="wl-ex-foot">
                  {moveTargets.length > 0 && (
                    <div className="wl-move">
                      <LabSelect
                        locale={locale}
                        label={m['s92.wl.moveToDay']}
                        value=""
                        options={moveTargets.map((target) => ({
                          value: target.id,
                          label: dayLabel(m, target, days.indexOf(target)),
                        }))}
                        dataField="move-to-day"
                        onChange={(target) =>
                          commit(() =>
                            moveWorkoutItem(document, item.id, target),
                          )
                        }
                      />
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </li>
      </Sortable.Item>
    );
  }

  const exercisesPanel = !day ? (
    <Placeholder
      title={m['s92.wl.pickDayTitle']}
      body={m['s92.wl.pickDayBody']}
    />
  ) : (
    <div className="wl-exlist">
      <div className="wl-ex-head">
        <div className="wl-ex-headrow">
          <input
            type="text"
            className="wl-input wl-title-input"
            data-testid="day-title"
            dir="auto"
            aria-label={m['s92.wl.dayTitle']}
            placeholder={dayLabel(m, { ...day, title: '' }, dayIndex)}
            maxLength={120}
            value={typeof day.title === 'string' ? day.title : ''}
            onChange={(e) =>
              commit(() =>
                updateWorkoutDay(document, day.id, { title: e.target.value }),
              )
            }
          />
          <div className="wl-kind">
            <LabSelect
              locale={locale}
              label={m['s92.wl.dayKind']}
              value={day.kind}
              options={[
                { value: 'session', label: m['s92.wl.kindSession'] },
                { value: 'rest', label: m['s92.wl.kindRest'] },
              ]}
              dataField="day-kind"
              onChange={(kind) =>
                commit(() =>
                  updateWorkoutDay(document, day.id, {
                    kind: kind as 'session' | 'rest',
                  }),
                )
              }
            />
          </div>
        </div>
        <div className="wl-ex-headrow">
          <NotePopover
            label={m['s92.wl.dayNotes']}
            hint={m['s92.lab.noteHint']}
            empty={m['s92.lab.noteEmpty']}
            done={m['s92.lab.noteDone']}
            value={typeof day.notes === 'string' ? day.notes : ''}
            testId={`day-notes-${day.id}`}
            onChange={(value) =>
              commit(() => updateWorkoutDay(document, day.id, { notes: value }))
            }
          />
          {dayCounts && day.kind === 'session' && (
            <span className="wl-muted" data-testid="day-summary">
              {count(m, locale, 'exercises', dayCounts.exercises)} ·{' '}
              {count(m, locale, 'sets', dayCounts.workingSets)}
            </span>
          )}
        </div>
      </div>
      {day.kind === 'rest' ? (
        <Placeholder
          title={m['s92.wl.restDay']}
          body={m['s92.wl.restDayBody']}
        />
      ) : (
        <>
          <div className="wl-row-head">
            <h3 className="wl-subhead-inline">
              {count(m, locale, 'exercises', day.items.length)}
            </h3>
            <Button
              ref={addExerciseBtnRef}
              size="sm"
              variant="tinted"
              onClick={() => setAdding((v) => !v)}
              aria-expanded={adding}
              data-testid="add-exercise-toggle"
            >
              <Plus aria-hidden size={14} />
              {m['s92.wl.addExercise']}
            </Button>
            {day.items.length > 0 && (
              <div
                className="wl-exercise-bulk-actions"
                role="group"
                aria-label={m['s92.wl.exerciseActions']}
              >
                <Button
                  size="sm"
                  variant="gray"
                  onClick={() => setCollapsedExercises({})}
                  data-testid="expand-all-exercises"
                >
                  <Maximize2 aria-hidden size={14} />
                  {m['s92.wl.expandAll']}
                </Button>
                <Button
                  size="sm"
                  variant="gray"
                  onClick={() =>
                    setCollapsedExercises(
                      Object.fromEntries(
                        day.items.map((item) => [item.id, true]),
                      ),
                    )
                  }
                  data-testid="collapse-all-exercises"
                >
                  <Minimize2 aria-hidden size={14} />
                  {m['s92.wl.collapseAll']}
                </Button>
              </div>
            )}
          </div>
          {adding && !small && <div className="wl-picker-dock">{picker}</div>}
          {day.items.length === 0 ? (
            <Placeholder
              title={m['s92.wl.noExercisesTitle']}
              body={m['s92.wl.noExercisesBody']}
            />
          ) : (
            <Sortable.Root
              value={day.items}
              onValueChange={(next) =>
                commit(() =>
                  reorderWorkoutItemsInDay(
                    document,
                    day.id,
                    next.map((entry) => entry.id),
                  ),
                )
              }
              getItemValue={(entry) => entry.id}
              orientation="vertical"
              accessibility={{
                screenReaderInstructions: {
                  draggable: m['s92.wl.dndInstructions'],
                },
                announcements: {
                  onDragStart: ({ active }) => {
                    const entry = day.items.find((e) => e.id === active.id);
                    return m['s92.wl.dndPickUp'].replace(
                      '{name}',
                      String(entry?.name ?? ''),
                    );
                  },
                  onDragOver: ({ active, over }) => {
                    if (!over) return '';
                    const entry = day.items.find((e) => e.id === active.id);
                    const pos =
                      day.items.findIndex((e) => e.id === over.id) + 1;
                    return m['s92.wl.dndMove']
                      .replace('{name}', String(entry?.name ?? ''))
                      .replace('{pos}', String(pos));
                  },
                  onDragEnd: ({ active, over }) => {
                    const entry = day.items.find((e) => e.id === active.id);
                    const pos = over
                      ? day.items.findIndex((e) => e.id === over.id) + 1
                      : 1;
                    return m['s92.wl.dndDrop']
                      .replace('{name}', String(entry?.name ?? ''))
                      .replace('{pos}', String(pos));
                  },
                  onDragCancel: () => m['s92.wl.dndCancel'],
                },
              }}
            >
              <Sortable.Content asChild>
                <ol className="wl-list" data-testid="exercise-list">
                  {day.items.map((item, index) =>
                    exerciseRow(item, index, day),
                  )}
                </ol>
              </Sortable.Content>
              <Sortable.Overlay
                style={{ width: 'min(260px, 80vw)', height: 'auto' }}
              >
                {({ value }) => {
                  const entry = day.items.find((e) => e.id === value);
                  return entry ? (
                    <div className="wl-drag" dir={dir}>
                      <strong dir="auto">{String(entry.name)}</strong>
                      <span className="wl-muted">
                        {count(m, locale, 'sets', entry.sets.length)}
                      </span>
                    </div>
                  ) : null;
                }}
              </Sortable.Overlay>
            </Sortable.Root>
          )}
        </>
      )}
    </div>
  );

  const deleteDayTarget = deleteDay
    ? days.find((d) => d.id === deleteDay)
    : null;

  const restoreDialogFocus = (fallback?: RefObject<HTMLElement | null>) => {
    const trigger = dialogTriggerRef.current;
    dialogTriggerRef.current = null;
    requestAnimationFrame(() => {
      if (trigger && trigger.isConnected) trigger.focus();
      else fallback?.current?.focus();
    });
  };

  return (
    <div className="wl-root" data-testid="workout-lab" ref={rootRef}>
      {toolbar}
      <p className="sr-only" role="status" aria-live="polite">
        {m['s92.wl.summaryLive']
          .replace('{sessions}', count(m, locale, 'sessions', plan.sessions))
          .replace('{exercises}', count(m, locale, 'exercises', plan.exercises))
          .replace('{sets}', count(m, locale, 'sets', plan.workingSets))}
      </p>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      <LabFrame
        ariaLabel={m['s92.wl.title']}
        dir={dir}
        focusMode={focusMode}
        step={step}
        onStepChange={setStep}
        storageKey={`lifter.lab.workout.${userId}`}
        labels={frameLabels(m)}
        panels={[
          {
            id: 'plans',
            label: m['s92.lab.plans'],
            defaultSize: 224,
            minSize: 184,
            maxSize: 360,
            collapsible: true,
            node: (
              <PlansBody
                m={m}
                plans={plans}
                planId={planId}
                base={base}
                revisions={revisions}
                createAction={createAction}
                onPick={() => setStep(1)}
              />
            ),
          },
          {
            id: 'days',
            label: m['s92.wl.days'],
            defaultSize: 248,
            minSize: 208,
            maxSize: 420,
            collapsible: true,
            node: daysPanel,
          },
          {
            id: 'exercises',
            label: m['s92.wl.exercises'],
            minSize: 420,
            collapsible: true,
            node: exercisesPanel,
          },
        ]}
      />
      {rejected && (
        <p role="alert" className="wl-error wl-pad">
          {m['s92.wl.changeRejected']}
        </p>
      )}
      {(status === 'failure' || status === 'stale') && (
        <p role="alert" className="wl-error wl-pad">
          {m[status === 'stale' ? 'forms.conflictBody' : 'forms.saveFailed']}
        </p>
      )}
      {status === 'success' && !dirty && !hasInvalid && (
        <ToastSave state="success" successText={m['toast.success']} />
      )}
      <AlertConfirm
        open={deleteDay !== null}
        tone="destructive"
        title={m['s92.wl.deleteDayTitle']}
        description={`${
          deleteDayTarget
            ? dayLabel(m, deleteDayTarget, days.indexOf(deleteDayTarget))
            : ''
        } — ${m['s92.wl.deleteDayBody']}`}
        confirmLabel={m['s92.wl.remove']}
        cancelLabel={m['dialog.cancel']}
        onCancel={() => {
          setDeleteDay(null);
          restoreDialogFocus(addDayBtnRef);
        }}
        onConfirm={() => {
          if (deleteDay) {
            const removed = deleteDay;
            if (commit(() => removeWorkoutDay(document, removed))) {
              if (removed === dayId) {
                setDayId(null);
                setStep(1);
              }
            }
          }
          setDeleteDay(null);
          dialogTriggerRef.current = null;
          requestAnimationFrame(() => addDayBtnRef.current?.focus());
        }}
      />
      <AlertConfirm
        open={deleteItem !== null}
        tone="destructive"
        title={m['s92.wl.deleteExerciseTitle']}
        description={m['s92.wl.deleteExerciseBody']}
        confirmLabel={m['s92.wl.remove']}
        cancelLabel={m['dialog.cancel']}
        onCancel={() => {
          setDeleteItem(null);
          restoreDialogFocus(addExerciseBtnRef);
        }}
        onConfirm={() => {
          if (deleteItem) {
            const removed = deleteItem;
            commit(() => removeWorkoutItem(document, removed));
            for (const prefix of [
              'reps-min',
              'reps-max',
              'reps-value',
              'rest',
              'rir',
            ])
              setField(`${prefix}-${removed}`, null);
            for (const prefix of ['reps', 'rest', 'rir'])
              setInvalidField(`${prefix}-${removed}`, null);
          }
          setDeleteItem(null);
          dialogTriggerRef.current = null;
          requestAnimationFrame(() => addExerciseBtnRef.current?.focus());
        }}
      />
      <AlertConfirm
        open={deleteSet !== null}
        tone="destructive"
        title={
          deleteSet
            ? m['s92.wl.deleteSetTitle'].replace('{n}', n(deleteSet.ordinal))
            : ''
        }
        description={
          deleteSet
            ? `${deleteSet.itemName} — ${m['s92.wl.deleteSetBody'].replace('{n}', n(deleteSet.ordinal))}`
            : ''
        }
        confirmLabel={m['s92.wl.remove']}
        cancelLabel={m['dialog.cancel']}
        onCancel={() => {
          setDeleteSet(null);
          restoreDialogFocus(addExerciseBtnRef);
        }}
        onConfirm={() => {
          if (deleteSet) {
            const { itemId, setId } = deleteSet;
            const loadKey = `load-${setId}`;
            setField(loadKey, null);
            setInvalidField(loadKey, null);
            mutateItem(itemId, (target) => {
              target.sets = target.sets.filter((s) => s.id !== setId);
            });
            setDeleteSet(null);
            dialogTriggerRef.current = null;
            requestAnimationFrame(() => {
              const ex = rootRef.current?.querySelector<HTMLElement>(
                `[data-testid="exercise-${itemId}"]`,
              );
              const nextBtn =
                ex?.querySelector<HTMLElement>('.wl-set .wl-icon-danger') ??
                ex?.querySelector<HTMLElement>(
                  `[data-testid="add-set-${itemId}"]`,
                );
              (nextBtn ?? addExerciseBtnRef.current)?.focus();
            });
            return;
          }
          setDeleteSet(null);
        }}
      />
      <AlertConfirm
        open={deleteAlt !== null}
        tone="destructive"
        title={m['s92.wl.deleteAltTitle']}
        description={
          deleteAlt
            ? m['s92.wl.deleteAltBody']
                .replace('{alt}', deleteAlt.altLabel)
                .replace('{name}', deleteAlt.itemName)
            : ''
        }
        confirmLabel={m['s92.wl.remove']}
        cancelLabel={m['dialog.cancel']}
        onCancel={() => {
          setDeleteAlt(null);
          restoreDialogFocus(addExerciseBtnRef);
        }}
        onConfirm={() => {
          if (deleteAlt) {
            const { itemId, altIndex } = deleteAlt;
            commit(() => removeWorkoutAlternative(document, itemId, altIndex));
            setDeleteAlt(null);
            dialogTriggerRef.current = null;
            requestAnimationFrame(() => {
              const ex = rootRef.current?.querySelector<HTMLElement>(
                `[data-testid="exercise-${itemId}"]`,
              );
              const nextBtn =
                ex?.querySelector<HTMLElement>('.wl-chip-x') ??
                ex?.querySelector<HTMLElement>(
                  `[data-testid="add-set-${itemId}"]`,
                );
              (nextBtn ?? addExerciseBtnRef.current)?.focus();
            });
            return;
          }
          setDeleteAlt(null);
        }}
      />
      <Sheet
        open={adding && small}
        onOpenChange={(o) => !o && setAdding(false)}
        title={m['s92.wl.addExercise']}
        closeLabel={m['registration.close']}
        size="lg"
      >
        {picker}
      </Sheet>
    </div>
  );
}

/** Whole-number / decimal text field with an invalid state; the caller owns validation and drafts. */
function NumInput({
  label,
  fieldKey,
  value,
  onChange,
  invalid,
  describedBy,
  decimal,
  step,
  bare,
  className,
}: {
  label: string;
  fieldKey: string;
  value: string;
  onChange: (raw: string) => void;
  invalid?: Invalid;
  describedBy?: string;
  decimal?: boolean;
  step?: number;
  bare?: boolean;
  className?: string;
}) {
  return (
    <input
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      dir="ltr"
      className={cn('wl-input', bare && 'wl-input-bare', className)}
      data-wl-field=""
      data-testid={fieldKey}
      data-step={step}
      placeholder="—"
      aria-label={label}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={invalid ? describedBy : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** n8n-style right-hand search: one-line results with an add action; filters the loaded library sample. */
function ExerciseSearch({
  locale,
  workspaceId,
  m,
  exercises,
  onAdd,
  onClose,
}: {
  locale: Locale;
  workspaceId: string;
  m: M;
  exercises: WorkoutLabExercise[] | null;
  onAdd: (option: WorkoutLabExercise) => boolean;
  onClose?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [failed, setFailed] = useState(false);
  const { results, loading, unavailable } = useExerciseSearch(
    exercises,
    workspaceId,
    locale,
    query,
  );

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <section className="wl-picker" aria-label={m['s92.wl.searchExercises']}>
      <div className="wl-picker-head">
        <label className="wl-search">
          <Search aria-hidden size={16} />
          <input
            type="search"
            className="wl-search-input"
            placeholder={m['s92.wl.searchPlaceholder']}
            aria-label={m['s92.wl.searchExercises']}
            value={query}
            data-testid="exercise-search"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {onClose && (
          <button
            type="button"
            className="wl-icon"
            aria-label={m['s92.lab.closePicker']}
            onClick={onClose}
          >
            <X aria-hidden size={16} />
          </button>
        )}
      </div>
      {unavailable || exercises === null ? (
        <p className="wl-error wl-pad" role="alert">
          {m['s92.wl.libraryUnavailable']}
        </p>
      ) : loading && results.length === 0 ? (
        <p className="wl-muted wl-pad" role="status">
          {m['s92.lab.searching']}
        </p>
      ) : exercises.length === 0 ? (
        <p className="wl-muted wl-pad">{m['s92.wl.libraryEmpty']}</p>
      ) : (
        <>
          <div className="wl-picker-meta">
            <span className="wl-muted">
              {pluralTemplate(
                m,
                locale,
                's92.wl.searchScope',
                exercises.length,
              )}
            </span>
            <span className="sr-only" role="status" aria-live="polite">
              {pluralTemplate(m, locale, 's92.wl.resultsCount', results.length)}
            </span>
          </div>
          {failed && (
            <p className="wl-error wl-pad" role="alert">
              {m['s92.wl.changeRejected']}
            </p>
          )}
          {results.length === 0 ? (
            <p className="wl-muted wl-pad">
              {m['s92.wl.noResults'].replace('{q}', query)}
            </p>
          ) : (
            <ul className="wl-results" aria-label={m['s92.wl.searchExercises']}>
              {results.map((option) => (
                <li key={option.value}>
                  <button
                    type="button"
                    className="wl-result"
                    aria-label={m['s92.wl.addNamed'].replace(
                      '{name}',
                      option.label,
                    )}
                    onClick={() => setFailed(!onAdd(option))}
                  >
                    <span className="wl-result-name" dir="auto">
                      {option.label}
                    </span>
                    <Plus aria-hidden size={16} className="wl-result-add" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function ExerciseChoicePopover({
  label,
  locale,
  title,
  searchLabel,
  placeholder,
  noResults,
  unavailable,
  m,
  workspaceId,
  options,
  onChoose,
}: {
  label: string;
  locale: Locale;
  title: string;
  searchLabel: string;
  placeholder: string;
  noResults: string;
  unavailable: string;
  m: M;
  workspaceId: string;
  options: WorkoutLabExercise[] | null;
  onChoose: (option: WorkoutLabExercise) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const {
    results,
    loading,
    unavailable: searchUnavailable,
  } = useExerciseSearch(options, workspaceId, locale, query);
  return (
    <MorphingPopover
      open={open}
      onOpenChange={setOpen}
      className="wl-action-popover"
    >
      <MorphingPopoverTrigger
        className="wl-icon"
        aria-label={label}
        title={label}
      >
        <Replace aria-hidden size={16} />
      </MorphingPopoverTrigger>
      <MorphingPopoverContent className="wl-action-pop" aria-label={title}>
        <strong className="wl-subhead-inline">{title}</strong>
        <label className="wl-search">
          <Search aria-hidden size={16} />
          <input
            className="wl-search-input"
            type="search"
            aria-label={searchLabel}
            placeholder={placeholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {options === null || searchUnavailable ? (
          <p className="wl-error" role="alert">
            {unavailable}
          </p>
        ) : loading && results.length === 0 ? (
          <p className="wl-muted" role="status">
            {m['s92.lab.searching']}
          </p>
        ) : results.length === 0 ? (
          <p className="wl-muted">
            {query ? noResults.replace('{q}', query) : m['s92.wl.libraryEmpty']}
          </p>
        ) : (
          <ul className="wl-results" aria-label={searchLabel}>
            {results.map((option) => (
              <li key={option.value}>
                <button
                  type="button"
                  className="wl-result"
                  onClick={() => {
                    onChoose(option);
                    setOpen(false);
                  }}
                >
                  <span className="wl-result-name" dir="auto">
                    {option.label}
                  </span>
                  <Replace aria-hidden size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </MorphingPopoverContent>
    </MorphingPopover>
  );
}

function AlternativePopover({
  label,
  locale,
  title,
  limitLabel,
  searchLabel,
  placeholder,
  noResults,
  unavailable,
  m,
  workspaceId,
  options,
  value,
  onToggle,
  onRemove,
  onMove,
}: {
  label: string;
  locale: Locale;
  title: string;
  limitLabel: string;
  searchLabel: string;
  placeholder: string;
  noResults: string;
  unavailable: string;
  m: M;
  workspaceId: string;
  options: WorkoutLabExercise[] | null;
  value: WorkoutExerciseReference[];
  onToggle: (option: WorkoutLabExercise) => void;
  onRemove: (index: number) => void;
  onMove: (from: number, to: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [atLimit, setAtLimit] = useState(false);
  const {
    results,
    loading,
    unavailable: searchUnavailable,
  } = useExerciseSearch(options, workspaceId, locale, query);
  const isSelected = (option: WorkoutLabExercise) =>
    value.some(
      (ref) =>
        ref.identity_id === option.reference.identity_id &&
        ref.source === option.reference.source &&
        ref.workspace_id === option.reference.workspace_id,
    );
  return (
    <MorphingPopover
      open={open}
      onOpenChange={setOpen}
      className="wl-action-popover"
    >
      <MorphingPopoverTrigger
        className="wl-icon"
        aria-label={label}
        title={label}
        data-active={value.length > 0 || undefined}
      >
        <ListPlus aria-hidden size={16} />
      </MorphingPopoverTrigger>
      <MorphingPopoverContent className="wl-action-pop" aria-label={title}>
        <strong className="wl-subhead-inline">{title}</strong>
        <label className="wl-search">
          <Search aria-hidden size={16} />
          <input
            className="wl-search-input"
            type="search"
            aria-label={searchLabel}
            placeholder={placeholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {options === null || searchUnavailable ? (
          <p className="wl-error" role="alert">
            {unavailable}
          </p>
        ) : (
          <>
            {atLimit && (
              <p className="wl-error" role="alert">
                {limitLabel}
              </p>
            )}
            {value.length > 0 && (
              <ol
                className="wl-alternative-order"
                aria-label={m['s92.wl.alternatives']}
              >
                {value.map((ref, index) => {
                  const option = options.find(
                    (candidate) =>
                      candidate.reference.identity_id === ref.identity_id &&
                      candidate.reference.source === ref.source &&
                      candidate.reference.workspace_id === ref.workspace_id,
                  );
                  const name =
                    option?.label ??
                    m['s92.wl.alternativeN'].replace('{n}', String(index + 1));
                  return (
                    <li key={`${ref.source}-${ref.identity_id}`}>
                      <span dir="auto">{name}</span>
                      <IconBtn
                        label={m['s92.wl.moveAlternativeUp'].replace(
                          '{name}',
                          name,
                        )}
                        disabled={index === 0}
                        onClick={() => onMove(index, index - 1)}
                      >
                        <ArrowUp aria-hidden size={14} />
                      </IconBtn>
                      <IconBtn
                        label={m['s92.wl.moveAlternativeDown'].replace(
                          '{name}',
                          name,
                        )}
                        disabled={index === value.length - 1}
                        onClick={() => onMove(index, index + 1)}
                      >
                        <ArrowDown aria-hidden size={14} />
                      </IconBtn>
                      <button
                        type="button"
                        className="wl-icon wl-icon-danger"
                        aria-label={m['s92.wl.removeAlternative'].replace(
                          '{n}',
                          String(index + 1),
                        )}
                        onClick={() => onRemove(index)}
                      >
                        <X aria-hidden size={14} />
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
            {loading && results.length === 0 ? (
              <p className="wl-muted" role="status">
                {m['s92.lab.searching']}
              </p>
            ) : results.length === 0 ? (
              <p className="wl-muted">
                {query
                  ? noResults.replace('{q}', query)
                  : m['s92.wl.libraryEmpty']}
              </p>
            ) : (
              <ul className="wl-results" aria-label={searchLabel}>
                {results.map((option) => {
                  const selected = isSelected(option);
                  return (
                    <li key={option.value}>
                      <button
                        type="button"
                        className="wl-result"
                        aria-pressed={selected}
                        onClick={() => {
                          setAtLimit(!selected && value.length >= 3);
                          if (selected || value.length < 3) onToggle(option);
                        }}
                      >
                        <span className="wl-result-name" dir="auto">
                          {option.label}
                        </span>
                        <span aria-hidden>
                          {selected ? '✓' : <Plus size={15} />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="wl-muted">{limitLabel}</p>
          </>
        )}
      </MorphingPopoverContent>
    </MorphingPopover>
  );
}

function useExerciseSearch(
  initial: WorkoutLabExercise[] | null,
  workspaceId: string,
  locale: Locale,
  query: string,
) {
  const [results, setResults] = useState<WorkoutLabExercise[]>(initial ?? []);
  const [resultsQuery, setResultsQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    const request = ++generation.current;
    const normalized = query.trim();
    if (!normalized) return;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setUnavailable(false);
      void searchWorkoutLabExercisesAction({
        workspaceId,
        locale,
        query: normalized,
      })
        .then((response) => {
          if (request !== generation.current) return;
          setLoading(false);
          if (response.status === 'ok') {
            setResults(response.data);
            setResultsQuery(normalized);
            setUnavailable(false);
          } else {
            setUnavailable(true);
          }
        })
        .catch(() => {
          if (request !== generation.current) return;
          setLoading(false);
          setUnavailable(true);
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [initial, locale, query, workspaceId]);

  const searching = query.trim().length > 0;
  const visibleResults = searching
    ? resultsQuery === query.trim()
      ? results
      : []
    : (initial ?? []);
  return {
    results: visibleResults,
    loading: searching && loading,
    unavailable: searching ? unavailable : initial === null,
  };
}
