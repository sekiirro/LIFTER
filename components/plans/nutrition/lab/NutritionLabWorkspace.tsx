'use client';

/*
 * Nutrition Lab (S93 redesign). Plans | Cycle & meals | Meal editor.
 * Document state, autosave and publish come from useNutritionLabWrite; every
 * total comes from computeDocumentValues (exact decimal arithmetic).
 */
import {
  Apple,
  CalendarDays,
  ChevronLeft,
  FileText,
  Focus,
  LayoutTemplate,
  Plus,
  Printer,
  Save,
  Upload,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { dirFor, type Locale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import { useLocaleMessages } from '../../../../lib/i18n/LocaleProvider';
import {
  computeDocumentValues,
  type NutritionSnapshotEntry,
} from '../../../../lib/plans/nutrition/macros';
import {
  NutritionDocumentError,
  validateNutritionDocument,
  type NutritionDocumentV1,
} from '../../../../lib/plans/nutrition/schema';
import { loadLabRequestAction } from '../../../../lib/progress-coaching/food-replacement/lab-actions';
import {
  parseLabRequestId,
  type LabRequest,
} from '../../../../lib/progress-coaching/food-replacement/lab-request';
import { LabFrame, type LabPanel } from '../../../lab/LabFrame';
import { AlertConfirm } from '../../../client-record/AlertConfirm';
import { Button } from '../../../ds/Button';
import { TextField } from '../../../ds/TextField';
import { nutritionCopy } from '../../../food-library/nutrition-copy';
import { templatesHref } from '../../../../lib/food-library/model';
import { Sheet } from '../../../ui/sheet-c25/Sheet';
import { AlertDialog } from '../../../ui/AlertDialog';
import { ToastSave } from '../../../ui/ToastSave';
import { normalizeQuantityInput } from '../display';
import {
  addCycle,
  addMeal,
  appendNutritionFood,
  daySlots,
  entryIdentity,
  removeCycle,
  removeItem,
  removeMeal,
  renameCycle,
  renameMeal,
  reorderCycles,
  replaceItemFood,
  setItemNote,
  setItemQuantity,
  snapshotMapFromEntries,
  unitContextFromEntries,
} from '../model';
import { useNutritionLabWrite } from '../use-nutrition-lab-write';
import { Empty } from './controls';
import { CycleMealsPanel, cycleName } from './CycleMealsPanel';
import { CycleOrderDialog, RevisionDialog, TextDialog } from './dialogs';
import type { PickedFood } from './FoodPicker';
import { FormSubmissions, type NutritionSubmission } from './FormSubmissions';
import { TemplatePicker } from './TemplatePicker';
import { MealEditorPanel } from './MealEditorPanel';
import { NutritionAlternativesPanel } from './NutritionAlternativesPanel';
import { findRequestItem, RequestBanner } from './RequestBanner';
import './nutrition-lab.css';

export type LabPlanRow = {
  id: string;
  title: { ar?: string; en?: string } | null;
  cycles: number;
  editedLabel: string;
  /** The current draft is exactly what was last published. */
  published: boolean;
};
export type LabRevision = {
  id: string;
  number: number;
  publishedLabel: string;
  printHref: string;
};

type Props = {
  locale: Locale;
  workspaceId: string;
  userId: string;
  base: string;
  plans: LabPlanRow[];
  selectedPlanId?: string;
  revisions: LabRevision[];
  submissions?: NutritionSubmission[] | null;
  clientName?: string;
  createAction: (formData: FormData) => Promise<void>;
  templateAction?: (formData: FormData) => Promise<{ status: string } | void>;
  nutrition?: {
    initial: NutritionDocumentV1;
    foods: NutritionSnapshotEntry[];
    version: number;
    published: number;
    publishedDraftVersion: number;
  };
};

type M = ReturnType<typeof getMessages>;
export type Naming =
  | { kind: 'plan' | 'cycle' | 'rename-cycle' | 'meal' }
  | { kind: 'rename-meal'; id: string }
  | { kind: 'food-note'; id: string };
export type Removal = { kind: 'meal' | 'food' | 'cycle'; id: string };

const newId = () => crypto.randomUUID();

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

function panelsFor(
  m: M,
  planCount: number,
  nodes: [ReactNode, ReactNode, ReactNode],
): LabPanel[] {
  return [
    {
      id: 'plans',
      label: m['s92.lab.plans'],
      icon: <FileText aria-hidden size={16} />,
      count: planCount,
      defaultSize: 300,
      minSize: 240,
      maxSize: 440,
      collapsible: true,
      node: nodes[0],
    },
    {
      id: 'meals',
      label: m['s93.nlab.cycleMeals'],
      icon: <CalendarDays aria-hidden size={16} />,
      defaultSize: 372,
      minSize: 300,
      maxSize: 560,
      collapsible: true,
      node: nodes[1],
    },
    {
      id: 'foods',
      label: m['s93.nlab.editor'],
      icon: <UtensilsCrossed aria-hidden size={16} />,
      minSize: 480,
      collapsible: true,
      node: nodes[2],
    },
  ];
}

function PlansPanel({
  m,
  locale,
  base,
  plans,
  planId,
  revisions,
  onCreate,
  creating,
  onOpen,
  onPreview,
  onTemplate,
  workspaceId,
  clientName,
  submissions,
}: {
  onTemplate?: () => void;
  workspaceId: string;
  clientName: string;
  submissions: NutritionSubmission[] | null;
  m: M;
  locale: Locale;
  base: string;
  plans: LabPlanRow[];
  planId?: string;
  revisions: LabRevision[];
  onCreate: () => void;
  creating: boolean;
  onOpen: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
  onPreview: (revision: LabRevision) => void;
}) {
  const [viewing, setViewing] = useState<string | null>(null);
  return (
    <div
      className="nl-plans nl-with-footer"
      data-viewing={viewing ? true : undefined}
    >
      <div className="nl-plans-main" data-collapsed={viewing ? '' : undefined}>
        <div className="nl-plans-inner" inert={viewing ? true : undefined}>
          <div className="nl-plan-actions">
            <button
              type="button"
              className="nl-create"
              disabled={creating}
              onClick={onCreate}
              data-testid="create-plan"
            >
              <Plus aria-hidden size={15} />
              {m['s93.nlab.createPlan']}
            </button>
            {onTemplate && (
              <button
                type="button"
                className="nl-create"
                data-variant="quiet"
                onClick={onTemplate}
                data-testid="plan-from-template"
              >
                <LayoutTemplate aria-hidden size={15} />
                {m['s100.cl.tplOpen']}
              </button>
            )}
          </div>
          {plans.length === 0 ? (
            <p className="nl-muted">{m['s92.lab.noPlanBody']}</p>
          ) : (
            <ul className="nl-planlist">
              {plans.map((plan) => {
                const href = `${base}&plan=${plan.id}`;
                const name =
                  plan.title?.[locale] ||
                  plan.title?.en ||
                  plan.title?.ar ||
                  m['s93.nlab.untitled'];
                return (
                  <li key={plan.id}>
                    <Link
                      href={href}
                      className="nl-plan"
                      aria-current={plan.id === planId ? 'page' : undefined}
                      onClick={(event) => onOpen(event, href)}
                    >
                      <span className="nl-food-icon" aria-hidden="true">
                        <FileText size={15} />
                      </span>
                      <span className="nl-result-text">
                        <strong dir="auto">{name}</strong>
                        <span>
                          <bdi>
                            {m['s93.nlab.planLine']
                              .replace('{n}', String(plan.cycles))
                              .replace('{date}', plan.editedLabel)}
                          </bdi>
                        </span>
                      </span>
                      <span
                        className="nl-pill"
                        data-state={plan.published ? 'published' : 'draft'}
                      >
                        {plan.published
                          ? m['s93.nlab.published']
                          : m['s93.nlab.draft']}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {planId && (
            <details className="nl-fold" open>
              <summary>
                {m['s93.nlab.versions'].replace(
                  '{n}',
                  String(revisions.length),
                )}
              </summary>
              {revisions.length === 0 ? (
                <p className="nl-muted">{m['s92.lab.noRevisions']}</p>
              ) : (
                <ul>
                  {revisions.map((revision) => (
                    <li key={revision.id}>
                      <button
                        type="button"
                        className="nl-revision"
                        aria-label={`${m['s93.nlab.preview'].replace('{n}', String(revision.number))} · ${revision.publishedLabel}`}
                        onClick={() => onPreview(revision)}
                      >
                        <span>
                          {m['s93.nlab.version'].replace(
                            '{n}',
                            String(revision.number),
                          )}{' '}
                          · {revision.publishedLabel}
                        </span>
                        <Printer aria-hidden size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          )}
        </div>
      </div>
      <div className="nl-panel-footer">
        <FormSubmissions
          m={m}
          locale={locale}
          workspaceId={workspaceId}
          clientName={clientName}
          submissions={submissions}
          viewingId={viewing}
          onView={setViewing}
        />
      </div>
    </div>
  );
}

/** Create Plan asks for a name, then runs the page's server action. */
function useCreatePlan(createAction?: Props['createAction']) {
  const [creating, start] = useTransition();
  return {
    creating,
    create: (name: string) =>
      start(async () => {
        const data = new FormData();
        data.set('name', name);
        await createAction?.(data);
      }),
  };
}

function Title({
  title,
  children,
}: {
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="nl-title">
      <span className="nl-title-icon" aria-hidden="true">
        <Apple size={18} />
      </span>
      <div>
        {typeof title === 'string' ? <h2>{title}</h2> : title}
        {children}
      </div>
    </div>
  );
}

export function NutritionLabWorkspace(props: Props) {
  const [step, setStep] = useState(props.selectedPlanId ? 1 : 0);
  const { locale } = useLocaleMessages(props.locale);
  const [naming, setNaming] = useState(false);
  const [templating, setTemplating] = useState(false);
  const { create, creating } = useCreatePlan(props.createAction);
  const { nutrition, selectedPlanId } = props;
  if (nutrition && selectedPlanId)
    return (
      <PlanLab
        key={selectedPlanId}
        {...props}
        locale={locale}
        nutrition={nutrition}
        planId={selectedPlanId}
        step={step}
        setStep={setStep}
      />
    );
  const m = getMessages(locale);
  return (
    <div className="nl-root" data-testid="nutrition-lab">
      <div className="nl-toolbar">
        <Title title={m['s92.lab.title']} />
      </div>
      <LabFrame
        className="nl-frame"
        ariaLabel={m['s92.lab.title']}
        dir={dirFor(locale)}
        step={step}
        onStepChange={setStep}
        mobileTabs
        storageKey={`lifter.lab.nutrition.${props.userId}`}
        labels={frameLabels(m)}
        panels={panelsFor(m, props.plans.length, [
          <PlansPanel
            key="plans"
            m={m}
            locale={locale}
            base={props.base}
            plans={props.plans}
            revisions={props.revisions}
            creating={creating}
            onCreate={() => setNaming(true)}
            onTemplate={
              props.templateAction ? () => setTemplating(true) : undefined
            }
            onOpen={() => setStep(1)}
            onPreview={() => {}}
            workspaceId={props.workspaceId}
            clientName={props.clientName ?? ''}
            submissions={props.submissions ?? null}
          />,
          <Empty
            key="meals"
            title={m['s92.lab.noPlanTitle']}
            body={m['s92.lab.noPlanBody']}
          />,
          <Empty
            key="foods"
            title={m['s92.lab.pickMealTitle']}
            body={m['s92.lab.pickMealBody']}
          />,
        ])}
      />
      {templating && props.templateAction && (
        <TemplatePicker
          m={m}
          locale={locale}
          workspaceId={props.workspaceId}
          action={props.templateAction}
          onClose={() => setTemplating(false)}
        />
      )}
      {naming && (
        <TextDialog
          m={m}
          title={m['s93.nlab.createPlan']}
          label={m['s93.nlab.planName']}
          submitLabel={m['s93.nlab.create']}
          onSubmit={create}
          onClose={() => setNaming(false)}
        />
      )}
    </div>
  );
}

export function NutritionTemplateLab({
  locale: initialLocale,
  workspaceId,
  initial,
  foods,
  id,
  version,
  templateName,
}: {
  locale: Locale;
  workspaceId: string;
  initial: NutritionDocumentV1;
  foods: NutritionSnapshotEntry[];
  id?: string;
  version: number;
  templateName: string;
}) {
  const { locale } = useLocaleMessages(initialLocale);
  const [step, setStep] = useState(0);
  return (
    <PlanLab
      locale={locale}
      workspaceId={workspaceId}
      userId={workspaceId}
      base={templatesHref(workspaceId)}
      plans={[]}
      revisions={[]}
      planId={id ?? 'new'}
      nutrition={{
        initial,
        foods,
        version,
        published: 0,
        publishedDraftVersion: 0,
      }}
      step={step}
      setStep={setStep}
      templateName={templateName}
    />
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
  submissions,
  clientName,
  createAction,
  templateAction,
  nutrition,
  step,
  setStep,
  templateName,
}: Omit<Props, 'createAction'> & {
  createAction?: Props['createAction'];
  templateName?: string;
  nutrition: NonNullable<Props['nutrition']>;
  planId: string;
  step: number;
  setStep: (n: number) => void;
}) {
  const m = getMessages(locale);
  const dir = dirFor(locale);
  const router = useRouter();
  const lab = useNutritionLabWrite({
    initial: nutrition.initial,
    workspaceId,
    id: planId === 'new' ? undefined : planId,
    version: nutrition.version,
    templateName,
    published: nutrition.published,
    publishedDraftVersion: nutrition.publishedDraftVersion,
  });
  const { document, setDocument: commit, dirty, busy, status, write } = lab;
  const { create, creating } = useCreatePlan(createAction);
  const isTemplate = templateName !== undefined;
  const editorStep = isTemplate ? 1 : 2;
  const [leavingTemplate, setLeavingTemplate] = useState(false);
  const templateCopy = nutritionCopy(locale);
  const templateDirty = dirty || lab.name !== templateName;
  const navigateTemplateBack = () => {
    if (busy) return;
    if (templateDirty || hasInvalid) setLeavingTemplate(true);
    else router.push(base);
  };

  const [foods, setFoods] = useState(nutrition.foods);
  const addFoods = useCallback((found: NutritionSnapshotEntry[]) => {
    setFoods((current) => {
      const key = (entry: NutritionSnapshotEntry) => {
        const { foodId, version } = entryIdentity(entry);
        return `${foodId}:${version}:${entry.kind === 'basis' ? '' : entry.unitKey}`;
      };
      const known = new Set(current.map(key));
      const fresh = found.filter((entry) => !known.has(key(entry)));
      return fresh.length ? [...current, ...fresh] : current;
    });
  }, []);

  const [dayIndex, setDayIndex] = useState(0);
  const [mealId, setMealId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [invalid, setInvalid] = useState<Record<string, string>>({});
  const [naming, setNaming] = useState<Naming | null>(null);
  const [templating, setTemplating] = useState(false);
  const [picker, setPicker] = useState<{ replace?: string } | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [altItem, setAltItem] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [preview, setPreview] = useState<LabRevision | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const stepBeforeFocus = useRef(step);
  const addFoodRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const snapshotMap = useMemo(() => snapshotMapFromEntries(foods), [foods]);
  const context = useMemo(() => unitContextFromEntries(foods), [foods]);
  const slots = useMemo(() => daySlots(document), [document]);
  const slot = slots.find((s) => s.dayIndex === dayIndex) ?? slots[0]!;
  const values = useMemo(() => {
    try {
      return computeDocumentValues(document, snapshotMap);
    } catch {
      return null;
    }
  }, [document, snapshotMap]);
  const meal =
    slot.meals.find((entry) => entry.id === mealId) ?? slot.meals[0] ?? null;
  const hasMeals = slots.some((s) => s.meals.length > 0);
  const hasInvalid = Object.keys(invalid).length > 0;
  const canPublish =
    !dirty &&
    !busy &&
    !hasInvalid &&
    hasMeals &&
    !lab.isPublished &&
    status !== 'stale';

  // TP-BG-16: `?request=` opens the lab on the food a client asked to replace.
  const [request, setRequest] = useState<LabRequest | null>(null);
  const requestedInitial = useRef(false);
  useEffect(() => {
    const requestId = parseLabRequestId(window.location.search);
    if (!requestId || isTemplate) return;
    let live = true;
    void loadLabRequestAction({ workspaceId, planId, requestId })
      .then((loaded) => {
        if (!live || !loaded) return;
        const found = findRequestItem(nutrition.initial, loaded.itemId);
        if (found) {
          requestedInitial.current = true;
          setDayIndex(found.slot.dayIndex);
          setMealId(found.meal.id);
          setStep(editorStep);
        }
        setRequest(loaded);
      })
      .catch(() => {
        /* The lab stays as it is; the request remains in the inbox. */
      });
    return () => {
      live = false;
    };
    // Once per opened plan: later document edits must not move the selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, planId]);

  const selectionKey = `lifter.lab.nutrition.${userId}.${planId}.selection`;
  const restored = useRef(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (requestedInitial.current) {
        restored.current = true;
        return;
      }
      try {
        const saved = JSON.parse(
          window.localStorage.getItem(selectionKey) ?? '{}',
        ) as { dayIndex?: number; mealId?: string | null };
        if (typeof saved.dayIndex === 'number') setDayIndex(saved.dayIndex);
        if (typeof saved.mealId === 'string') setMealId(saved.mealId);
      } catch {
        /* storage unavailable: selection stays in memory */
      }
      restored.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectionKey]);
  useEffect(() => {
    if (!restored.current) return;
    try {
      window.localStorage.setItem(
        selectionKey,
        JSON.stringify({ dayIndex, mealId }),
      );
    } catch {
      /* storage unavailable */
    }
  }, [selectionKey, dayIndex, mealId]);

  /** Leaving the plan must not drop an edit still waiting to autosave. */
  async function leave(event: MouseEvent<HTMLAnchorElement>, href: string) {
    setStep(1);
    if (!dirty || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (await write('draft')) router.push(href);
  }

  function clearInvalid(itemId: string) {
    setDrafts((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([id]) => id !== itemId),
      ),
    );
    setInvalid((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([id]) => id !== itemId),
      ),
    );
  }

  /** Commit only documents the schema accepts; returns the rejection code. */
  function tryCommit(next: NutritionDocumentV1) {
    try {
      validateNutritionDocument(next, context);
    } catch (error) {
      return error instanceof NutritionDocumentError ? error.code : 'quantity';
    }
    commit(next);
    return null;
  }

  function setQuantity(itemId: string, raw: string) {
    const code = tryCommit(
      setItemQuantity(document, itemId, normalizeQuantityInput(raw)),
    );
    if (!code) return clearInvalid(itemId);
    setDrafts((current) => ({ ...current, [itemId]: raw }));
    setInvalid((current) => ({ ...current, [itemId]: code }));
  }

  function closePicker() {
    setPicker(null);
    requestAnimationFrame(() => addFoodRef.current?.focus());
  }

  function pickFood(food: PickedFood): string | null {
    if (!meal) return 'structure';
    const replace = picker?.replace;
    const next = replace
      ? replaceItemFood(document, replace, food)
      : appendNutritionFood(document, meal.id, {
          id: newId(),
          ...food,
          note: null,
          alternatives: [],
        });
    const code = tryCommit(next);
    if (code) return code;
    if (replace) {
      clearInvalid(replace);
      closePicker();
    }
    return null;
  }

  function selectCycle(index: number) {
    setDayIndex(index);
    setMealId(null);
    setPicker(null);
  }

  function selectMeal(id: string) {
    setMealId(id);
    setPicker(null);
    setStep(editorStep);
  }

  function submitName(value: string) {
    if (!naming) return;
    if (naming.kind === 'food-note')
      return commit(setItemNote(document, naming.id, value));
    if (!value) return;
    if (naming.kind === 'plan') create(value);
    if (naming.kind === 'cycle') {
      const next = addCycle(document, value, newId);
      commit(next);
      selectCycle(next.days!.length - 1);
    }
    if (naming.kind === 'rename-cycle')
      commit(renameCycle(document, slot.dayIndex, value, newId));
    if (naming.kind === 'rename-meal')
      commit(renameMeal(document, naming.id, value));
    if (naming.kind === 'meal') {
      const id = newId();
      commit(
        addMeal(document, slot.dayIndex, {
          id,
          name: { en: value, ar: value },
          note: null,
          recipeUrl: null,
          items: [],
        }),
      );
      selectMeal(id);
    }
  }

  function confirmRemove() {
    if (!removal) return;
    if (removal.kind === 'meal') commit(removeMeal(document, removal.id));
    if (removal.kind === 'food') {
      commit(removeItem(document, removal.id));
      clearInvalid(removal.id);
    }
    if (removal.kind === 'cycle') {
      commit(removeCycle(document, slot.dayIndex));
      selectCycle(0);
    }
    setRemoval(null);
  }

  function toggleFocus() {
    if (!focusMode) stepBeforeFocus.current = step;
    setStep(focusMode ? stepBeforeFocus.current : editorStep);
    setFocusMode(!focusMode);
  }

  const noteItem =
    naming?.kind === 'food-note'
      ? slot.meals
          .flatMap((entry) => entry.items)
          .find((item) => item.id === naming.id)
      : undefined;

  function namingCopy(current: Naming) {
    switch (current.kind) {
      case 'plan':
        return {
          title: m['s93.nlab.createPlan'],
          label: m['s93.nlab.planName'],
          submit: m['s93.nlab.create'],
          initial: '',
        };
      case 'cycle':
        return {
          title: m['s93.nlab.newCycle'],
          label: m['s93.nlab.name'],
          submit: m['s93.nlab.create'],
          initial: '',
        };
      case 'meal':
        return {
          title: m['s93.nlab.addMeal'],
          label: m['s93.nlab.mealName'],
          submit: m['s93.nlab.create'],
          initial: `${m['nutritionPlan.meal']} ${slot.meals.length + 1}`,
        };
      case 'rename-cycle':
        return {
          title: m['s93.nlab.rename'],
          label: m['s93.nlab.name'],
          submit: m['s93.nlab.noteSave'],
          initial: slot.dayType?.name[locale] ?? '',
        };
      case 'rename-meal':
        return {
          title: m['s93.nlab.rename'],
          label: m['s93.nlab.mealName'],
          submit: m['s93.nlab.noteSave'],
          initial:
            slot.meals.find((entry) => entry.id === current.id)?.name[locale] ??
            '',
        };
      case 'food-note':
        return {
          title: m['s93.nlab.foodNote'],
          label: m['s93.nlab.foodNote'],
          submit: m['s93.nlab.noteSave'],
          initial: noteItem?.note ?? '',
        };
    }
  }
  const dialog = naming ? namingCopy(naming) : null;

  const focusToggle = (
    <Button
      variant="gray"
      aria-pressed={focusMode}
      aria-label={
        focusMode ? m['s92.lab.exitFocusMode'] : m['s92.lab.focusMode']
      }
      data-testid="nutrition-focus-mode"
      onClick={toggleFocus}
    >
      <Focus aria-hidden size={15} />
      <span className="nl-focus-label">
        {focusMode ? m['s92.lab.exitFocusMode'] : m['s92.lab.focusMode']}
      </span>
    </Button>
  );

  return (
    <div
      className="nl-root"
      data-testid="nutrition-lab"
      data-lab-canvas={isTemplate || undefined}
      ref={rootRef}
    >
      <div className="nl-toolbar">
        {isTemplate ? (
          <div className="nl-template-heading">
            <Button
              variant="gray"
              disabled={busy}
              onClick={navigateTemplateBack}
            >
              <ChevronLeft aria-hidden size={15} className="rtl:rotate-180" />
              <span className="max-sm:sr-only">{templateCopy.saved}</span>
            </Button>
            <Title
              title={
                <TextField
                  label={m['staff.clientDetails.templateName']}
                  placeholder={m['staff.clientDetails.templateName']}
                  hideLabel
                  size="md"
                  dir="auto"
                  maxLength={200}
                  value={lab.name}
                  disabled={busy}
                  onChange={(event) => lab.setName(event.currentTarget.value)}
                />
              }
            >
              <p
                className="nl-state"
                role="status"
                data-state={
                  status === 'failure' || status === 'stale' || hasInvalid
                    ? 'error'
                    : busy || templateDirty
                      ? 'unsaved'
                      : 'saved'
                }
              >
                {planId !== 'new' &&
                  `${templateCopy.version} ${nutrition.version} · `}
                {hasInvalid
                  ? m['s92.lab.invalidDraft']
                  : busy
                    ? m['s92.lab.saving']
                    : templateDirty
                      ? m['s92.lab.unsaved']
                      : m['s92.lab.saved']}
              </p>
            </Title>
          </div>
        ) : (
          <Title
            title={
              document.title?.[locale] ||
              document.title?.en ||
              document.title?.ar ||
              m['s92.lab.title']
            }
          >
            <p
              className="nl-state"
              role="status"
              aria-live="polite"
              data-state={
                hasInvalid || status === 'failure' || status === 'stale'
                  ? 'error'
                  : dirty || busy
                    ? 'unsaved'
                    : 'saved'
              }
            >
              {hasInvalid
                ? m['s92.lab.invalidDraft']
                : busy
                  ? m['s92.lab.saving']
                  : dirty
                    ? m['s92.lab.unsaved']
                    : m['s92.lab.saved']}
              {' · '}
              {lab.isPublished ? m['s93.nlab.published'] : m['s93.nlab.draft']}
            </p>
          </Title>
        )}
        <div className="nl-toolbar-actions">
          {focusToggle}
          {isTemplate ? (
            <Button
              disabled={
                busy || hasInvalid || !lab.name.trim() || status === 'stale'
              }
              onClick={() => void write('template')}
            >
              <Save aria-hidden size={15} />
              {locale === 'ar' ? 'احفظ القالب' : 'Save template'}
            </Button>
          ) : (
            <>
              {status === 'stale' && (
                <Button
                  variant="gray"
                  onClick={() => window.location.reload()}
                  data-testid="reload-draft"
                >
                  {m['forms.reloadDraft']}
                </Button>
              )}
              <Button
                variant="gray"
                data-testid="save-draft"
                disabled={busy || status === 'stale' || (!dirty && !hasInvalid)}
                onClick={() => {
                  if (!hasInvalid) return void write('draft');
                  rootRef.current
                    ?.querySelector<HTMLElement>('[aria-invalid="true"]')
                    ?.focus();
                }}
              >
                <Save aria-hidden size={15} />
                {m['s93.nlab.saveDraft']}
              </Button>
              <Button
                data-testid="publish-plan"
                disabled={!canPublish}
                title={
                  hasInvalid
                    ? m['s92.lab.publishInvalid']
                    : !hasMeals
                      ? m['s92.lab.publishBlocked']
                      : undefined
                }
                onClick={() => setPublishing(true)}
              >
                <Upload aria-hidden size={15} />
                {m['s93.nlab.publishPlan']}
              </Button>
            </>
          )}
        </div>
      </div>
      {(status === 'failure' || status === 'stale' || status === 'blocked') && (
        <p role="alert" className="nl-error">
          {
            m[
              status === 'stale'
                ? 'forms.conflictBody'
                : status === 'blocked'
                  ? 's93.nlab.publishBlocked'
                  : 'forms.saveFailed'
            ]
          }
        </p>
      )}
      {request && (
        <RequestBanner
          key={request.id}
          locale={locale}
          m={m}
          workspaceId={workspaceId}
          planId={planId}
          clientName={clientName ?? ''}
          request={request}
          document={document}
          foods={foods}
          draftVersion={lab.draftVersion}
          dirty={dirty || status === 'stale' || hasInvalid}
          busy={busy}
          onFoods={addFoods}
          onApproved={(draft) => lab.adopt(draft.document, draft.version)}
        />
      )}
      <LabFrame
        className="nl-frame"
        ariaLabel={m['s92.lab.title']}
        dir={dir}
        focusMode={focusMode}
        focusRails
        mobileTabs
        step={step}
        onStepChange={setStep}
        storageKey={`lifter.lab.nutrition.${isTemplate ? 'template.' : ''}${userId}`}
        labels={frameLabels(m)}
        panels={panelsFor(m, plans.length, [
          <PlansPanel
            key="plans"
            m={m}
            locale={locale}
            base={base}
            plans={plans.map((plan) =>
              plan.id === planId
                ? {
                    ...plan,
                    title: document.title,
                    cycles: slots.length,
                    published: lab.isPublished,
                  }
                : plan,
            )}
            planId={planId}
            revisions={revisions}
            creating={creating}
            onCreate={() => setNaming({ kind: 'plan' })}
            onTemplate={templateAction ? () => setTemplating(true) : undefined}
            onOpen={leave}
            onPreview={setPreview}
            workspaceId={workspaceId}
            clientName={clientName ?? ''}
            submissions={submissions ?? null}
          />,
          <CycleMealsPanel
            key="meals"
            m={m}
            locale={locale}
            document={document}
            slots={slots}
            slot={slot}
            mealId={meal?.id ?? null}
            values={values}
            commit={commit}
            onSelectCycle={selectCycle}
            onSelectMeal={selectMeal}
            onName={setNaming}
            onRemove={setRemoval}
            onOrderCycles={() => setOrdering(true)}
          />,
          <MealEditorPanel
            key="foods"
            m={m}
            locale={locale}
            workspaceId={workspaceId}
            document={document}
            meal={meal}
            dayKcal={values?.days[String(slot.dayIndex)]?.kcal}
            values={values}
            foods={foods}
            snapshotMap={snapshotMap}
            drafts={drafts}
            invalid={invalid}
            picker={picker}
            addFoodRef={addFoodRef}
            commit={commit}
            tryCommit={tryCommit}
            clearInvalid={clearInvalid}
            onQuantity={setQuantity}
            onPicker={setPicker}
            onClosePicker={closePicker}
            onPickFood={pickFood}
            onFoods={addFoods}
            onName={setNaming}
            onRemove={setRemoval}
            onAlternatives={setAltItem}
            requestedItemId={request?.itemId}
          />,
        ]).slice(isTemplate ? 1 : 0)}
      />
      <AlertDialog
        open={leavingTemplate}
        onOpenChange={setLeavingTemplate}
        title={locale === 'ar' ? 'تخرج من غير حفظ؟' : 'Leave without saving?'}
        description={
          locale === 'ar'
            ? 'التعديلات هتضيع لو خرجت دلوقتي.'
            : 'Your changes will be lost if you leave now.'
        }
        cancelLabel={locale === 'ar' ? 'كمّل تعديل' : 'Keep editing'}
        confirmLabel={locale === 'ar' ? 'تجاهل التعديلات' : 'Discard changes'}
        onConfirm={() => router.push(base)}
      />
      {status === 'success' && !dirty && !hasInvalid && (
        <ToastSave state="success" successText={m['toast.success']} />
      )}
      {templating && templateAction && (
        <TemplatePicker
          m={m}
          locale={locale}
          workspaceId={workspaceId}
          action={templateAction}
          onClose={() => setTemplating(false)}
        />
      )}
      {naming && dialog && (
        <TextDialog
          m={m}
          title={dialog.title}
          label={dialog.label}
          initial={dialog.initial}
          multiline={naming.kind === 'food-note'}
          submitLabel={dialog.submit}
          onSubmit={submitName}
          onClose={() => setNaming(null)}
        />
      )}
      {ordering && (
        <CycleOrderDialog
          m={m}
          cycles={slots.map((entry) => ({
            key: `${entry.dayIndex}`,
            name: cycleName(m, locale, document, entry),
          }))}
          onReorder={(from, to) => {
            commit(reorderCycles(document, from, to));
            selectCycle(to);
          }}
          onClose={() => setOrdering(false)}
        />
      )}
      {preview && (
        <RevisionDialog
          m={m}
          locale={locale}
          planId={planId}
          revision={preview}
          onClose={() => setPreview(null)}
        />
      )}
      <AlertConfirm
        open={publishing}
        title={m['s93.nlab.publishTitle']}
        description={m['s93.nlab.publishBody']}
        confirmLabel={m['s93.nlab.publish']}
        cancelLabel={m['dialog.cancel']}
        loading={busy}
        confirmDisabled={busy}
        onCancel={() => setPublishing(false)}
        onConfirm={() =>
          void write('publish').finally(() => setPublishing(false))
        }
      />
      <AlertConfirm
        open={removal !== null}
        tone="destructive"
        title={
          removal?.kind === 'cycle'
            ? m['s93.nlab.deleteCycle']
            : removal?.kind === 'meal'
              ? m['s92.lab.deleteMealTitle']
              : m['s92.lab.deleteFoodTitle']
        }
        description={
          removal?.kind === 'cycle'
            ? m['s93.nlab.deleteCycleBody']
            : removal?.kind === 'meal'
              ? m['s92.lab.deleteMealBody']
              : m['s92.lab.deleteFoodBody']
        }
        confirmLabel={m['nutritionAlternatives.remove']}
        cancelLabel={m['dialog.cancel']}
        onCancel={() => setRemoval(null)}
        onConfirm={confirmRemove}
      />
      <Sheet
        open={altItem !== null}
        onOpenChange={(open) => !open && setAltItem(null)}
        title={m['s92.lab.alternatives']}
        closeLabel={m['registration.close']}
        size="lg"
      >
        {altItem && (
          <NutritionAlternativesPanel
            locale={locale}
            document={document}
            itemId={altItem}
            foods={foods}
            disabled={status === 'stale'}
            newId={newId}
            onDocumentChange={commit}
          />
        )}
      </Sheet>
    </div>
  );
}
