'use client';

/*
 * Add food (P16W, W9 from scratch). One calm page, flat sections (names, identity, nutrition, serving units, origin) and one
 * sticky action bar. Same server actions and validation as before (reviewFoodDuplicatesAction -> saveCatalogFoodAction,
 * lib/catalog/food-editor): exact duplicate blocks (existing food offered), near duplicate needs explicit confirmation,
 * the 4/4/9 kcal mismatch is a warning only, and a retry of the same draft reuses its operation key (idempotent).
 * Alternatives are not offered here: the page has no alternatives source and the server answers
 * `unsupported_alternatives` (BACKEND-GAP-2, Luna).
 */
import { ChevronLeft, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertDialog } from '../ui/AlertDialog';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  reviewFoodDuplicatesAction,
  saveCatalogFoodAction,
  type FoodDuplicateReviewResult,
} from '../../app/(dashboard)/catalog-foods/actions';
import {
  MAX_CATALOG_TEXT_LENGTH,
  clearResolvedMacroErrors,
  foodWarnings,
  validateFoodEditorDraft,
  type DuplicateCandidate,
  type FoodEditorDraft,
  type FoodEditorErrors,
} from '../../lib/catalog/food-editor';
import type { Locale } from '../../lib/design/preferences';
import { dirFor } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  fill,
  fmtNumber,
  foodsHref,
  macroTotal,
  scaleFoodValue,
  validateServingRows,
  type ServingRowError,
} from '../../lib/food-library/model';
import { buttonVariants } from '../ds/Button';
import { SegmentedControl } from '../ds/SegmentedControl';
import { TextField } from '../ds/TextField';
import { Alert } from '../ui/Alert';
import { LoadingButton } from '../ui/LoadingButton';
import { Select } from '../ui/Select';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '../ui/Item';
import {
  FoodLivePreview,
  FoodIdentitySuggestions,
  PreparationOptions,
  ProductCombobox,
} from './FoodAuthoringParts';
import { nutritionCopy } from './nutrition-copy';
import { FoodLibraryFrame } from './FoodLibraryFrame';

type Phase = 'edit' | 'review' | 'saved';
type Review = Extract<FoodDuplicateReviewResult, { status: 'exact' | 'near' }>;

export const BLANK_FOOD: FoodEditorDraft = {
  nameAr: '',
  nameEn: '',
  basis: 'g',
  productIdentity: '',
  preparationIdentity: '',
  weighingState: 'not_applicable',
  kcal: '',
  protein: '',
  carbs: '',
  fat: '',
  fiber: '',
  servings: [{ labelAr: '', labelEn: '', basisQuantity: '' }],
  alternatives: [],
};

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0">
      <legend className="float-start mb-0 w-full p-0">
        <h2 className="m-0 text-headline text-label">{title}</h2>
        {hint ? (
          <p className="m-0 pt-0.5 text-footnote font-normal text-label-secondary">
            {hint}
          </p>
        ) : null}
      </legend>
      <div className="clear-both grid min-w-0 gap-3 pt-2 [&_button]:scroll-mb-28 [&_input]:scroll-mb-28">
        {children}
      </div>
    </fieldset>
  );
}

export function AddFoodView({
  locale,
  workspaceId,
  role,
  workspaces,
  initialDraft = BLANK_FOOD,
  products = [],
  edit,
}: {
  locale: Locale;
  workspaceId: string | null;
  role: 'po' | 'workspace_owner' | 'trainer';
  workspaces: readonly { id: string; label: string }[];
  initialDraft?: FoodEditorDraft;
  products?: readonly string[];
  edit?: { id: string; version: number };
}) {
  const m = getMessages(locale);
  const router = useRouter();
  const dir = dirFor(locale);
  const base = useId();
  const [draft, setDraft] = useState(initialDraft);
  const [errors, setErrors] = useState<FoodEditorErrors>({});
  const [servingErrors, setServingErrors] = useState<ServingRowError[]>([]);
  const [origin, setOrigin] = useState('');
  const [otherPreparation, setOtherPreparation] = useState(false);
  const [originError, setOriginError] = useState(false);
  const [phase, setPhase] = useState<Phase>('edit');
  const [review, setReview] = useState<Review | null>(null);
  const [duplicateCheck, setDuplicateCheck] = useState<{
    draft: FoodEditorDraft;
    status: FoodDuplicateReviewResult['status'];
  }>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [savedName, setSavedName] = useState('');
  const [failed, setFailed] = useState<null | 'save' | 'alternatives'>(null);
  const [submitCount, setSubmitCount] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const phaseContainer = useRef<HTMLDivElement>(null);
  const prevPhase = useRef<Phase>('edit');
  const weighingRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const operation = useRef<{ fingerprint: string; key: string } | null>(null);
  const library = foodsHref({ workspaceId });
  const canOpenLibrary = role !== 'trainer';

  useEffect(() => {
    if (submitCount > 0) summary.current?.focus();
  }, [submitCount]);

  useEffect(() => {
    if (phase !== prevPhase.current) {
      prevPhase.current = phase;
      phaseContainer.current?.focus();
    }
  }, [phase]);

  const unit = draft.basis;
  const unitLabel = m[unit === 'ml' ? 's93.food.unitMl' : 's93.food.unitG'];
  const warn = foodWarnings(draft).length > 0;
  const [leave, setLeave] = useState(false);
  const dirty = draft !== initialDraft || origin !== '';
  const total = macroTotal(draft);
  const complete = Object.keys(validateFoodEditorDraft(draft)).length === 0;
  const editId = edit?.id;
  useEffect(() => {
    if (!complete || phase !== 'edit') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await reviewFoodDuplicatesAction(draft, editId).catch(
        () => ({ status: 'unavailable' as const }),
      );
      if (!cancelled) setDuplicateCheck({ draft, status: result.status });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [complete, draft, editId, phase]);
  const over = total > 100;

  useEffect(() => {
    if (!dirty || phase === 'saved') return;
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, phase]);
  function interceptLeave(event: { preventDefault: () => void }) {
    if (dirty && phase !== 'saved') {
      event.preventDefault();
      setLeave(true);
    }
  }

  function keyFor(next: FoodEditorDraft, ws: string | null, confirm: boolean) {
    const fingerprint = JSON.stringify([next, ws, confirm]);
    if (operation.current?.fingerprint !== fingerprint)
      operation.current = { fingerprint, key: crypto.randomUUID() };
    return operation.current.key;
  }

  function change<K extends keyof FoodEditorDraft>(
    key: K,
    value: FoodEditorDraft[K],
  ) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    const errorKey = (
      {
        nameAr: 'name',
        nameEn: 'name',
        productIdentity: 'productIdentity',
        preparationIdentity: 'preparationIdentity',
        kcal: 'kcal',
        protein: 'protein',
        carbs: 'carbs',
        fat: 'fat',
        fiber: 'fiber',
      } as Partial<Record<keyof FoodEditorDraft, keyof FoodEditorErrors>>
    )[key];
    if (!errorKey) return;
    setErrors((previous) => {
      const copy = { ...previous };
      delete copy[errorKey];
      return ['protein', 'carbs', 'fat'].includes(key)
        ? clearResolvedMacroErrors(copy, next)
        : copy;
    });
  }
  function setServing(
    index: number,
    key: 'labelAr' | 'labelEn' | 'basisQuantity',
    value: string,
  ) {
    setServingErrors((previous) =>
      previous.map((row, i) => {
        if (i !== index) return row;
        const copy = { ...row };
        if (key === 'basisQuantity') {
          delete copy.basisQuantity;
        } else {
          delete copy[key];
          if (copy.labelAr === 'required') delete copy.labelAr;
          if (copy.labelEn === 'required') delete copy.labelEn;
        }
        return copy;
      }),
    );
    setDraft({
      ...draft,
      servings: draft.servings.map((item, i) =>
        i === index ? { ...item, [key]: value } : item,
      ),
    });
  }

  const err = (code: string | undefined) =>
    code === 'required'
      ? m['s93.food.errorRequired']
      : code === 'too_long'
        ? m['s93.food.errorTooLong']
        : code === 'macros_exceed_basis'
          ? fill(m['s93.food.errorMacroLimit'], {
              amount: fmtNumber(100, locale),
            })
          : code
            ? m['s93.food.errorNumeric']
            : undefined;

  const servingLabelErr = (code: 'required' | 'too_long' | undefined) =>
    code === 'too_long'
      ? m['s93.food.errorTooLong']
      : code === 'required'
        ? m['s93.food.errorServingLabel']
        : undefined;

  const id = (suffix: string) => `${base}-${suffix}`;
  const servingSummaryEntries: [string, string][] = servingErrors.flatMap(
    (row, index) => {
      const prefix =
        draft.servings.length > 1
          ? `${fill(m['s93.food.servingN'], { n: fmtNumber(index + 1, locale) })} — `
          : '';
      const items: [string, string][] = [];
      if (row.labelAr)
        items.push([
          id(`serving-ar-${index}`),
          `${prefix}${m['catalog.foodServingAr']}`,
        ]);
      else if (row.labelEn)
        items.push([
          id(`serving-en-${index}`),
          `${prefix}${m['catalog.foodServingEn']}`,
        ]);
      if (row.basisQuantity)
        items.push([
          id(`serving-qty-${index}`),
          `${prefix}${m['s93.food.servingQuantity']}`,
        ]);
      return items;
    },
  );
  const summaryEntries = [
    errors.name && [id('name-ar'), m['catalog.foodNames']],
    errors.productIdentity && [id('product'), m['catalog.foodProduct']],
    errors.preparationIdentity && [id('prep'), m['catalog.foodPreparation']],
    errors.kcal && [id('kcal'), m['catalog.foodKcal']],
    errors.protein && [id('protein'), m['catalog.foodProtein']],
    errors.carbs && [id('carbs'), m['catalog.foodCarbs']],
    errors.fat && [id('fat'), m['catalog.foodFat']],
    errors.fiber && [id('fiber'), m['catalog.foodFiber']],
    ...servingSummaryEntries,
    originError && [id('origin'), m['s93.food.chooseWorkspace']],
  ].filter(Boolean) as [string, string][];

  /** Validates, reviews duplicates, saves when clean. Throws when the page ends in an error state (C41 error face). */
  async function submit() {
    if (busyRef.current) return;
    setSubmitCount((count) => count + 1);
    setFailed(null);
    const next = validateFoodEditorDraft(draft);
    const rowErrs = validateServingRows(
      draft.servings,
      MAX_CATALOG_TEXT_LENGTH,
    );
    setErrors(next);
    setServingErrors(rowErrs);
    const needsOrigin = !edit && role !== 'po' && !origin;
    setOriginError(needsOrigin);
    if (Object.keys(next).length || needsOrigin) throw new Error('invalid');
    const ws = origin || null;
    const snapshot = draft;
    busyRef.current = true;
    setBusy(true);
    let result: FoodDuplicateReviewResult;
    try {
      result = await reviewFoodDuplicatesAction(snapshot, edit?.id, true);
    } catch {
      busyRef.current = false;
      setBusy(false);
      setFailed('save');
      throw new Error('review_failed');
    }
    if (result.status === 'exact' || result.status === 'near') {
      busyRef.current = false;
      setBusy(false);
      setReview(result);
      setConfirmed(false);
      setPhase('review');
      return;
    }
    if (result.status !== 'none') {
      busyRef.current = false;
      setBusy(false);
      setFailed('save');
      throw new Error('review_failed');
    }
    await runSave(snapshot, ws, false);
  }
  async function runSave(
    snapshot: FoodEditorDraft,
    ws: string | null,
    confirm: boolean,
  ) {
    busyRef.current = true;
    setBusy(true);
    let saved;
    try {
      saved = await saveCatalogFoodAction(
        snapshot,
        ws,
        confirm,
        keyFor(snapshot, ws, confirm),
        ...(edit ? ([edit] as const) : []),
      );
    } catch {
      busyRef.current = false;
      setBusy(false);
      setFailed('save');
      setPhase('edit');
      throw new Error('save_failed');
    }
    busyRef.current = false;
    setBusy(false);
    if (saved.status === 'ok') {
      operation.current = null;
      setSavedName(
        locale === 'ar'
          ? snapshot.nameAr || snapshot.nameEn
          : snapshot.nameEn || snapshot.nameAr,
      );
      setReview(null);
      setPhase('saved');
      return;
    }
    setFailed(
      saved.status === 'unsupported_alternatives' ? 'alternatives' : 'save',
    );
    setPhase('edit');
    setReview(null);
    throw new Error('save_failed');
  }
  async function save(ws: string | null, confirm: boolean) {
    if (busyRef.current) return;
    await runSave(draft, ws, confirm);
  }

  const back = canOpenLibrary ? (
    busy ? (
      <span
        aria-disabled="true"
        className={`${buttonVariants({ variant: 'plain', size: 'md' })} -ms-2 w-fit opacity-55`}
      >
        <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
        {m['s93.food.back']}
      </span>
    ) : (
      <Link
        href={library}
        onNavigate={interceptLeave}
        className={`${buttonVariants({ variant: 'plain', size: 'md' })} -ms-2 w-fit`}
      >
        <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
        {m['s93.food.back']}
      </Link>
    )
  ) : null;

  if (phase === 'saved')
    return (
      <FoodLibraryFrame
        locale={locale}
        workspaceId={workspaceId}
        tab={null}
        title={m['s93.food.savedTitle']}
        back={back}
      >
        <div
          ref={phaseContainer}
          tabIndex={-1}
          className="grid max-w-2xl gap-4 outline-none focus-visible:outline-2 focus-visible:outline-ring"
          data-testid="food-saved"
        >
          <Alert tone="success" title={m['catalog.foodSaveSuccess']}>
            {savedName ? (
              <p className="m-0 pt-1 text-subheadline">
                <bdi>{savedName}</bdi>
              </p>
            ) : null}
          </Alert>
          <div className="flex flex-wrap gap-2">
            {!edit && (
              <button
                type="button"
                className={buttonVariants({ variant: 'filled', size: 'lg' })}
                onClick={() => {
                  setDraft(BLANK_FOOD);
                  setErrors({});
                  setServingErrors([]);
                  setOrigin('');
                  setSavedName('');
                  setPhase('edit');
                  setSubmitCount(0);
                }}
              >
                {m['s93.food.addAnother']}
              </button>
            )}
            {canOpenLibrary ? (
              <Link
                href={library}
                onNavigate={interceptLeave}
                className={buttonVariants({ variant: 'gray', size: 'lg' })}
              >
                {m['s93.food.viewLibrary']}
              </Link>
            ) : null}
          </div>
        </div>
      </FoodLibraryFrame>
    );

  const reviewDialog = (() => {
    if (phase !== 'review' || !review) return null;
    const exact = review.status === 'exact';
    const title = exact
      ? m['catalog.duplicateExactTitle']
      : m['catalog.duplicateNearTitle'];
    const c = nutritionCopy(locale);
    const labels = {
      productIdentity: c.product,
      preparationIdentity: c.preparation,
      weighingState: c.weighing,
      protein: c.protein,
      carbs: c.carbs,
      fat: c.fat,
    } as const;
    const fields = Object.keys(labels) as (keyof typeof labels)[];
    const valueOf = (key: keyof typeof labels, value: string) => {
      if (key !== 'weighingState') return value || '—';
      return value === 'raw' || value === 'cooked' || value === 'not_applicable'
        ? c[value]
        : '—';
    };
    return (
      <ResponsiveDialog
        open
        onOpenChange={(next) => {
          if (!next && !busy) setPhase('edit');
        }}
        title={title}
        closeLabel={m['auth.close']}
      >
        <div className="fl-compare-grid">
          <div className="fl-identity-summary">
            <p className="fl-caption">
              {locale === 'ar' ? 'السجل الجديد' : 'Proposed food'}
            </p>
            <strong>
              <bdi>
                {(locale === 'ar'
                  ? draft.nameAr || draft.nameEn
                  : draft.nameEn || draft.nameAr) || '—'}
              </bdi>
            </strong>
            <p>
              <bdi>{draft.productIdentity}</bdi> ·{' '}
              <bdi>{draft.preparationIdentity}</bdi>
            </p>
            <p>
              <bdi>
                {draft.kcal} {m['catalog.foodKcalUnit']}
              </bdi>
            </p>
          </div>
          <div
            ref={phaseContainer}
            tabIndex={-1}
            className="grid max-w-2xl gap-5 outline-none focus-visible:outline-2 focus-visible:outline-ring"
            data-testid="duplicate-review"
          >
            <Alert tone={exact ? 'error' : 'warning'} title={title}>
              <p className="m-0 pt-1 text-subheadline">
                {exact
                  ? m['catalog.duplicateExactDescription']
                  : m['catalog.duplicateNearDescription']}
              </p>
            </Alert>
            {review.candidates.length ? (
              <ItemGroup aria-label={title}>
                {review.candidates.map((candidate: DuplicateCandidate) => {
                  const name =
                    candidate.names[locale] ??
                    candidate.names.en ??
                    candidate.names.ar ??
                    '—';
                  const candUnit =
                    m[
                      candidate.basis === 'ml'
                        ? 's93.food.unitMl'
                        : 's93.food.unitG'
                    ];
                  return (
                    <Item
                      key={candidate.id}
                      className="rounded-xl px-2 py-2.5"
                      data-candidate-id={candidate.id}
                    >
                      <ItemContent>
                        <ItemTitle>
                          <bdi className="[overflow-wrap:anywhere]">{name}</bdi>
                        </ItemTitle>
                        <ItemDescription>
                          {fill(m['s93.food.candidatePer'], {
                            kcal: fmtNumber(candidate.kcal, locale),
                            unit: candUnit,
                          })}
                        </ItemDescription>
                        {candidate.record && (
                          <dl className="fl-facts">
                            {fields.map((key) => (
                              <Fragment key={key}>
                                <dt>{labels[key]}</dt>
                                <dd
                                  data-identity-match={[
                                    'productIdentity',
                                    'preparationIdentity',
                                    'weighingState',
                                  ].includes(key)}
                                >
                                  <bdi>
                                    {valueOf(
                                      key,
                                      candidate.record?.[key] ?? '',
                                    )}
                                  </bdi>
                                </dd>
                              </Fragment>
                            ))}
                            <dt>{c.basis}</dt>
                            <dd data-identity-match="true">
                              <bdi>100 {candUnit}</bdi>
                            </dd>
                          </dl>
                        )}
                      </ItemContent>
                      {canOpenLibrary ? (
                        <ItemActions>
                          <Link
                            href={foodsHref({ workspaceId, q: name })}
                            className={buttonVariants({
                              variant: 'gray',
                              size: 'md',
                            })}
                          >
                            {m['s93.food.findExisting']}
                          </Link>
                        </ItemActions>
                      ) : null}
                    </Item>
                  );
                })}
              </ItemGroup>
            ) : (
              <p className="m-0 text-subheadline text-label-secondary">
                {m['catalog.duplicateNoCandidates']}
              </p>
            )}
            {exact ? (
              <p className="m-0 text-footnote text-label-secondary">
                {m['s93.food.exactNoSave']}
              </p>
            ) : (
              <label className="flex items-start gap-3 text-subheadline text-label">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy}
                  onChange={(event) =>
                    setConfirmed(event.currentTarget.checked)
                  }
                  className="mt-0.5 size-5 shrink-0 accent-[var(--tint)] pointer-coarse:size-6"
                />
                <span>{m['catalog.duplicateConfirm']}</span>
              </label>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {!exact ? (
                <LoadingButton
                  disabled={!confirmed || busy}
                  pendingLabel={m['s93.food.saving']}
                  successLabel={m['s93.food.saved']}
                  onAction={() => save(origin || null, true)}
                >
                  {m['catalog.duplicateContinue']}
                </LoadingButton>
              ) : null}
              <button
                type="button"
                disabled={busy}
                className={buttonVariants({ variant: 'gray', size: 'lg' })}
                onClick={() => {
                  if (busyRef.current) return;
                  setReview(null);
                  setPhase('edit');
                }}
              >
                {m['catalog.duplicateCancel']}
              </button>
            </div>
          </div>
        </div>
      </ResponsiveDialog>
    );
  })();

  const weighingOptions = [
    { value: 'raw', label: m['catalog.foodRaw'] },
    { value: 'cooked', label: m['catalog.foodCooked'] },
    { value: 'not_applicable', label: m['catalog.foodNotApplicable'] },
  ] as const;

  function onWeighingKeyDown(event: KeyboardEvent, index: number) {
    const rtl = dir === 'rtl';
    const step =
      event.key === 'ArrowRight'
        ? rtl
          ? -1
          : 1
        : event.key === 'ArrowLeft'
          ? rtl
            ? 1
            : -1
          : event.key === 'ArrowDown'
            ? 1
            : event.key === 'ArrowUp'
              ? -1
              : 0;
    if (!step) return;
    event.preventDefault();
    const next =
      (index + step + weighingOptions.length) % weighingOptions.length;
    const target = weighingOptions[next];
    if (target) {
      change('weighingState', target.value);
      weighingRefs.current[next]?.focus();
    }
  }

  return (
    <FoodLibraryFrame
      locale={locale}
      workspaceId={workspaceId}
      tab={null}
      title={
        edit
          ? locale === 'ar'
            ? 'عدّل الأكلة'
            : 'Edit food'
          : m['s93.food.addTitle']
      }
      subtitle={
        edit
          ? locale === 'ar'
            ? 'احفظ إصدار جديد من السجل'
            : 'Save a new version of this record'
          : m['s93.food.addSubtitle']
      }
      back={back}
    >
      <div tabIndex={-1} className="fl-author-grid min-w-0 outline-none">
        <form
          noValidate
          data-testid="food-editor"
          onSubmit={(event) => {
            event.preventDefault();
            if (busyRef.current) return;
            void submit().catch(() => undefined);
          }}
          className="fl-card fl-author-form"
        >
          <fieldset
            disabled={busy}
            className="fl-author-fields m-0 grid min-w-0 border-0 p-0"
          >
            {failed ? (
              <Alert tone="error" title={m['catalog.foodSaveError']}>
                <p className="m-0 pt-1 text-subheadline">
                  {failed === 'alternatives'
                    ? m['catalog.foodAlternativeSaveUnavailable']
                    : m['catalog.foodSaveErrorDescription']}
                </p>
              </Alert>
            ) : null}
            {summaryEntries.length ? (
              <div
                ref={summary}
                tabIndex={-1}
                role="alert"
                aria-labelledby={id('summary')}
                className="rounded-xl bg-red-tinted p-4 outline-none focus-visible:outline-2 focus-visible:outline-ring"
              >
                <p
                  id={id('summary')}
                  className="m-0 text-subheadline font-semibold text-red-text"
                >
                  {m['catalog.foodErrorSummaryTitle']}
                </p>
                <ul className="m-0 mt-2 grid list-none gap-1 p-0">
                  {summaryEntries.map(([target, label]) => (
                    <li key={target}>
                      <button
                        type="button"
                        className="min-h-8 text-start text-subheadline text-red-text underline pointer-coarse:min-h-11"
                        onClick={() => document.getElementById(target)?.focus()}
                      >
                        {label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <Section
              title={m['s93.food.sectionNames']}
              hint={m['s93.food.sectionNamesHint']}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  id={id('name-ar')}
                  label={m['catalog.foodNameAr']}
                  value={draft.nameAr}
                  dir="rtl"
                  lang="ar"
                  error={err(errors.name)}
                  onChange={(e) => change('nameAr', e.currentTarget.value)}
                />
                <TextField
                  id={id('name-en')}
                  label={m['catalog.foodNameEn']}
                  value={draft.nameEn}
                  dir="ltr"
                  lang="en"
                  onChange={(e) => change('nameEn', e.currentTarget.value)}
                />
              </div>
            </Section>

            <Section
              title={m['s93.food.sectionIdentity']}
              hint={m['s93.food.sectionIdentityHint']}
            >
              <ProductCombobox
                id={id('product')}
                locale={locale}
                options={products}
                label={m['catalog.foodProduct']}
                value={draft.productIdentity}
                error={err(errors.productIdentity)}
                onChange={(value) => change('productIdentity', value)}
              />
              <div className="grid gap-1.5">
                <span className="fl-caption">
                  {m['catalog.foodPreparation']}
                </span>
                <div className="fl-chips">
                  <PreparationOptions
                    locale={locale}
                    value={draft.preparationIdentity}
                    onChange={(value) => {
                      change('preparationIdentity', value);
                      setOtherPreparation(false);
                    }}
                  />
                  <button
                    className="fl-chip"
                    type="button"
                    aria-expanded={
                      otherPreparation || Boolean(errors.preparationIdentity)
                    }
                    onClick={() => setOtherPreparation((shown) => !shown)}
                  >
                    <Plus size={14} aria-hidden />{' '}
                    {locale === 'ar' ? 'غير كده' : 'Other'}
                  </button>
                </div>
                {(otherPreparation || errors.preparationIdentity) && (
                  <TextField
                    id={id('prep')}
                    label={m['catalog.foodPreparation']}
                    value={draft.preparationIdentity}
                    error={err(errors.preparationIdentity)}
                    onChange={(event) =>
                      change('preparationIdentity', event.currentTarget.value)
                    }
                  />
                )}
              </div>
              <FoodIdentitySuggestions
                locale={locale}
                draft={draft}
                onProduct={(value) => change('productIdentity', value)}
                onPrep={(value) => change('preparationIdentity', value)}
                onState={(value) => change('weighingState', value)}
              />
              <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                <div className="grid gap-1.5">
                  <span className="text-subheadline text-label-secondary">
                    {m['catalog.foodWeighing']}
                  </span>
                  <div
                    role="radiogroup"
                    aria-label={m['catalog.foodWeighing']}
                    className="inline-flex flex-wrap gap-1 rounded-lg bg-fill-tertiary p-[var(--segment-inset)] continuous"
                  >
                    {weighingOptions.map((option, index) => {
                      const selected = draft.weighingState === option.value;
                      return (
                        <button
                          key={option.value}
                          ref={(node) => {
                            weighingRefs.current[index] = node;
                          }}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          tabIndex={selected ? 0 : -1}
                          onClick={() => change('weighingState', option.value)}
                          onKeyDown={(event) => onWeighingKeyDown(event, index)}
                          className={`min-h-[var(--control-md)] whitespace-nowrap rounded-[calc(var(--radius-lg)-var(--segment-inset))] px-3 text-subheadline font-medium transition-colors pointer-coarse:min-h-[var(--hit-min)] focus-visible:outline-2 focus-visible:outline-ring ${
                            selected
                              ? 'bg-grouped-secondary text-label shadow-[var(--segment-thumb-shadow)]'
                              : 'text-label-secondary hover:text-label'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <span className="text-subheadline text-label-secondary">
                    {m['catalog.foodBasis']}
                  </span>
                  <SegmentedControl<FoodEditorDraft['basis']>
                    aria-label={m['catalog.foodBasis']}
                    value={draft.basis}
                    onValueChange={(v) => change('basis', v)}
                    segments={[
                      {
                        value: 'g',
                        label: fill(m['catalog.foodPer100g'], {
                          amount: fmtNumber(100, locale),
                        }),
                      },
                      {
                        value: 'ml',
                        label: fill(m['catalog.foodPer100ml'], {
                          amount: fmtNumber(100, locale),
                        }),
                      },
                    ]}
                  />
                </div>
              </div>
            </Section>

            <Section
              title={fill(m['catalog.foodNutrition'], {
                amount: `${fmtNumber(100, locale)} ${unitLabel}`,
              })}
            >
              <div className="fl-nutrition-fields">
                {(
                  [
                    ['kcal', m['catalog.foodKcal']],
                    ['protein', m['catalog.foodProtein']],
                    ['carbs', m['catalog.foodCarbs']],
                    ['fat', m['catalog.foodFat']],
                    ['fiber', m['catalog.foodFiber']],
                  ] as const
                ).map(([key, label]) => (
                  <TextField
                    key={key}
                    id={id(key)}
                    label={label}
                    value={draft[key]}
                    inputMode="decimal"
                    end={
                      <small className="fl-caption">
                        {key === 'kcal'
                          ? m['catalog.foodKcalUnit']
                          : m['s93.food.unitG']}
                      </small>
                    }
                    dir="ltr"
                    error={err(errors[key])}
                    onChange={(e) => change(key, e.currentTarget.value)}
                  />
                ))}
              </div>
              <p
                className={`fl-sum-meter m-0 text-footnote ${over ? 'text-red-text' : 'text-label-secondary'}`}
                aria-live="polite"
              >
                {unit === 'g' && (
                  <span className="fl-sum-track" aria-hidden>
                    <i style={{ inlineSize: `${Math.min(100, total)}%` }} />
                  </span>
                )}
                {fill(
                  over
                    ? m['s93.food.macroTotalOver']
                    : m['s93.food.macroTotal'],
                  {
                    total: fmtNumber(total, locale),
                    max: fmtNumber(100, locale),
                    unit: unitLabel,
                  },
                )}
              </p>
              {warn ? (
                <Alert tone="warning" title={m['catalog.foodKcal']}>
                  <p className="m-0 pt-1 text-subheadline">
                    {fill(m['catalog.foodKcalWarningOnly'], {
                      protein: fmtNumber(4, locale),
                      carbs: fmtNumber(4, locale),
                      fat: fmtNumber(9, locale),
                    })}
                  </p>
                </Alert>
              ) : null}
            </Section>

            <Section
              title={m['s93.food.sectionServings']}
              hint={m['s93.food.sectionServingsHint']}
            >
              {draft.servings.map((serving, index) => {
                const rowErr = servingErrors[index];
                const calories =
                  draft.kcal.trim() && serving.basisQuantity.trim()
                    ? scaleFoodValue(
                        Number(draft.kcal),
                        Number(serving.basisQuantity),
                      )
                    : null;
                return (
                  <div key={index} className="fl-serving-editor">
                    <div className="min-w-0 sm:col-span-4">
                      <TextField
                        id={id(`serving-ar-${index}`)}
                        label={m['catalog.foodServingAr']}
                        value={serving.labelAr}
                        dir="rtl"
                        lang="ar"
                        error={servingLabelErr(rowErr?.labelAr)}
                        onChange={(e) =>
                          setServing(index, 'labelAr', e.currentTarget.value)
                        }
                      />
                    </div>
                    <div className="min-w-0 sm:col-span-4">
                      <TextField
                        id={id(`serving-en-${index}`)}
                        label={m['catalog.foodServingEn']}
                        value={serving.labelEn}
                        dir="ltr"
                        lang="en"
                        error={
                          rowErr?.labelEn === 'too_long' ||
                          (rowErr?.labelEn === 'required' && !rowErr?.labelAr)
                            ? servingLabelErr(rowErr.labelEn)
                            : undefined
                        }
                        aria-invalid={rowErr?.labelEn ? true : undefined}
                        onChange={(e) =>
                          setServing(index, 'labelEn', e.currentTarget.value)
                        }
                      />
                    </div>
                    <div
                      className={`min-w-0 ${draft.servings.length > 1 ? 'sm:col-span-3' : 'sm:col-span-4'}`}
                    >
                      <TextField
                        id={id(`serving-qty-${index}`)}
                        label={`${m['s93.food.servingQuantity']} (${unitLabel})`}
                        value={serving.basisQuantity}
                        inputMode="decimal"
                        end={<small className="fl-caption">{unitLabel}</small>}
                        dir="ltr"
                        error={
                          rowErr?.basisQuantity
                            ? m['s93.food.errorServing']
                            : undefined
                        }
                        onChange={(e) =>
                          setServing(
                            index,
                            'basisQuantity',
                            e.currentTarget.value,
                          )
                        }
                      />
                    </div>
                    <div className="fl-serving-yield fl-caption">
                      <bdi>
                        {calories === null ? '—' : fmtNumber(calories, locale)}{' '}
                        {m['catalog.foodKcalUnit']}
                      </bdi>
                    </div>
                    {draft.servings.length > 1 ? (
                      <div className="flex sm:col-span-1 sm:justify-end">
                        <button
                          type="button"
                          aria-label={`${m['catalog.foodServingRemove']}: ${fill(m['s93.food.servingN'], { n: fmtNumber(index + 1, locale) })}`}
                          className="inline-flex size-[var(--control-lg)] items-center justify-center rounded-lg text-label-secondary hover:bg-fill-tertiary pointer-coarse:size-11"
                          onClick={() => {
                            setServingErrors((prev) =>
                              prev.filter((_, i) => i !== index),
                            );
                            change(
                              'servings',
                              draft.servings.filter((_, i) => i !== index),
                            );
                          }}
                        >
                          <X aria-hidden className="size-4" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
              <div>
                <button
                  type="button"
                  className={buttonVariants({ variant: 'plain', size: 'md' })}
                  onClick={() =>
                    change('servings', [
                      ...draft.servings,
                      { labelAr: '', labelEn: '', basisQuantity: '' },
                    ])
                  }
                >
                  <Plus aria-hidden className="size-4" />
                  {m['catalog.foodServingAdd']}
                </button>
              </div>
              <div
                className="fl-chips"
                aria-label={
                  locale === 'ar'
                    ? 'أسماء حصص مقترحة'
                    : 'Suggested serving names'
                }
                role="group"
              >
                {(
                  [
                    ['1 piece', 'قطعة'],
                    ['1 cup', 'كوباية'],
                    ['1 tbsp', 'معلقة كبيرة'],
                    ['1 tsp', 'معلقة صغيرة'],
                    ['1 scoop', 'سكوب'],
                    ['1 slice', 'شريحة'],
                  ] as const
                ).map(([labelEn, labelAr]) => (
                  <button
                    key={labelEn}
                    className="fl-chip"
                    type="button"
                    onClick={() => {
                      const empty = draft.servings.findIndex(
                        (row) =>
                          !row.labelAr && !row.labelEn && !row.basisQuantity,
                      );
                      const value = { labelAr, labelEn, basisQuantity: '' };
                      change(
                        'servings',
                        empty === -1
                          ? [...draft.servings, value]
                          : draft.servings.map((row, index) =>
                              index === empty ? value : row,
                            ),
                      );
                    }}
                  >
                    {locale === 'ar' ? labelAr : labelEn}
                  </button>
                ))}
              </div>
            </Section>

            {workspaces.length ? (
              <Section
                title={m['s93.food.sectionOrigin']}
                hint={m['s93.food.sectionOriginHint']}
              >
                <div className="grid max-w-md gap-1.5">
                  <Select
                    id={id('origin')}
                    label={m['catalog.foodOriginWorkspace']}
                    placeholder={
                      role === 'po'
                        ? m['s93.food.noOrigin']
                        : m['s93.food.chooseWorkspace']
                    }
                    closeLabel={m['auth.close']}
                    dir={dir}
                    value={origin}
                    invalid={originError}
                    onChange={(value) => {
                      setOrigin(value);
                      setOriginError(false);
                    }}
                    data={[
                      ...workspaces.map((ws) => ({
                        value: ws.id,
                        label: ws.label,
                        labelNode: <bdi>{ws.label}</bdi>,
                      })),
                    ]}
                  />
                  {originError ? (
                    <p role="alert" className="m-0 text-footnote text-red-text">
                      {m['s93.food.workspaceRequired']}
                    </p>
                  ) : null}
                </div>
              </Section>
            ) : null}
          </fieldset>

          <div className="fl-author-footer">
            {canOpenLibrary ? (
              busy ? (
                <span
                  aria-disabled="true"
                  className={`${buttonVariants({ variant: 'gray', size: 'lg' })} opacity-55`}
                >
                  {m['s93.food.cancel']}
                </span>
              ) : (
                <Link
                  href={library}
                  onNavigate={interceptLeave}
                  className={buttonVariants({ variant: 'gray', size: 'lg' })}
                >
                  {m['s93.food.cancel']}
                </Link>
              )
            ) : null}
            <LoadingButton
              disabled={busy}
              pendingLabel={m['catalog.foodSaving']}
              successLabel={m['s93.food.saved']}
              onAction={submit}
            >
              {m['catalog.foodEditorSave']}
            </LoadingButton>
          </div>
        </form>
        <FoodLivePreview
          locale={locale}
          draft={draft}
          warn={warn}
          duplicate={
            complete
              ? duplicateCheck?.draft === draft
                ? duplicateCheck.status
                : 'checking'
              : undefined
          }
        />
      </div>
      {reviewDialog}
      <AlertDialog
        open={leave}
        onOpenChange={setLeave}
        title={locale === 'ar' ? 'تخرج من غير حفظ؟' : 'Leave without saving?'}
        description={
          locale === 'ar'
            ? 'التعديلات هتضيع لو خرجت دلوقتي.'
            : 'Your changes will be lost if you leave now.'
        }
        confirmLabel={locale === 'ar' ? 'تجاهل التعديلات' : 'Discard changes'}
        cancelLabel={locale === 'ar' ? 'كمّل تعديل' : 'Keep editing'}
        onConfirm={() => router.push(library)}
      />
    </FoodLibraryFrame>
  );
}
