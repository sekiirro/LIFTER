'use client';

/*
 * TP-BG-16: the food-replacement request the trainer is resolving. The replacement picked here is
 * sent to the approve operation, which writes it into the draft; publishing stays a separate step.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Locale } from '../../../../lib/design/preferences';
import type { getMessages } from '../../../../lib/i18n';
import {
  snapshotMapKey,
  type NutritionSnapshotEntry,
} from '../../../../lib/plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../../../../lib/plans/nutrition/types';
import { approveLabRequestAction } from '../../../../lib/progress-coaching/food-replacement/lab-actions';
import {
  approvalOutcome,
  type LabApproval,
  type LabRequest,
} from '../../../../lib/progress-coaching/food-replacement/lab-request';
import { MAX_ALTERNATIVES_PER_ITEM } from '../../../../lib/progress-coaching/food-replacement/validation';
import { Button } from '../../../ds/Button';
import { foodName, unitText } from '../display';
import { daySlots, snapshotMapFromEntries } from '../model';
import { cycleName } from './CycleMealsPanel';
import { FoodPicker, type PickedFood } from './FoodPicker';
import './request-banner.css';

type M = ReturnType<typeof getMessages>;

/** Where the requested item sits in the draft, if it is still there. */
export function findRequestItem(document: NutritionDocumentV1, itemId: string) {
  for (const slot of daySlots(document))
    for (const meal of slot.meals)
      for (const item of meal.items)
        if (item.id === itemId) return { slot, meal, item };
  return null;
}

const COPY = {
  en: {
    title: 'Resolving {client}’s request',
    client: 'the client',
    replace: 'Replace {food} in {place}.',
    gone: 'The food this request is about is no longer in the draft. Decline it from the requests inbox if nothing else is needed.',
    said: 'Client’s note',
    choose: 'Choose replacement',
    change: 'Change replacement',
    chosen: 'Replacement',
    swap: 'This food already has {max} alternatives. Replace one of them',
    pickOne: 'Select an alternative',
    approve: 'Approve request',
    approving: 'Approving…',
    draftOnly:
      'Approving saves the alternative to the draft. The client sees it only after you use “{publish}”.',
    saving: 'Waiting for your draft to finish saving.',
    reload: 'Reload',
    outcome: {
      approved:
        'Approved and saved to the draft. It stays a draft until you use “{publish}”; the request closes then.',
      prepared:
        'The replacement is already in the draft. Use “{publish}” to send it and close the request.',
      conflict:
        'The draft changed since you opened it. Reload, then approve again.',
      closed: 'This request is already closed.',
      denied: 'This request was not found, or you don’t have access to it.',
      missing: 'This food is no longer in the draft.',
      cap: 'Choose which existing alternative to replace.',
      food: 'This food or portion can’t be used here. Choose another.',
      failed: 'The request could not be approved. Try again.',
    } satisfies Record<LabApproval, string>,
  },
  ar: {
    title: 'طلب {client}',
    client: 'العميل',
    replace: 'بدّل {food} في {place}.',
    gone: 'الأكلة اللي في الطلب مبقتش موجودة في المسودة. لو مفيش حاجة تانية، ارفض الطلب من صفحة الطلبات.',
    said: 'رسالة العميل',
    choose: 'اختار البديل',
    change: 'غيّر البديل',
    chosen: 'البديل',
    swap: 'الأكلة دي عليها {max} بدايل بالفعل. بدّل واحد منهم',
    pickOne: 'اختار بديل',
    approve: 'وافق على الطلب',
    approving: 'بنوافق…',
    draftOnly:
      'الموافقة بتحفظ البديل في المسودة. العميل مش هيشوفه غير لما تدوس «{publish}».',
    saving: 'استنى لحد ما المسودة تتحفظ.',
    reload: 'حمّل تاني',
    outcome: {
      approved:
        'تمت الموافقة واتحفظ في المسودة. هتفضل مسودة لحد ما تدوس «{publish}»، وساعتها الطلب يتقفل.',
      prepared:
        'البديل موجود في المسودة بالفعل. دوس «{publish}» عشان يوصل للعميل والطلب يتقفل.',
      conflict: 'المسودة اتغيرت من وقت ما فتحتها. حمّل تاني ووافق من جديد.',
      closed: 'الطلب ده اتقفل بالفعل.',
      denied: 'الطلب ده مش موجود أو مش متاح ليك.',
      missing: 'الأكلة دي مبقتش موجودة في المسودة.',
      cap: 'اختار البديل القديم اللي هيتغير.',
      food: 'الأكلة أو الكمية دي مينفعش تتستخدم هنا. اختار غيرها.',
      failed: 'معرفناش نوافق على الطلب. جرّب تاني.',
    } satisfies Record<LabApproval, string>,
  },
} as const;

/** Outcomes after which another approval attempt makes no sense. */
const FINAL: ReadonlySet<LabApproval> = new Set([
  'approved',
  'prepared',
  'conflict',
  'closed',
  'denied',
  'missing',
]);

export function RequestBanner({
  locale,
  m,
  workspaceId,
  planId,
  clientName,
  request,
  document,
  foods,
  draftVersion,
  dirty,
  busy,
  onFoods,
  onApproved,
}: {
  locale: Locale;
  m: M;
  workspaceId: string;
  planId: string;
  clientName: string;
  request: LabRequest;
  document: NutritionDocumentV1;
  foods: NutritionSnapshotEntry[];
  draftVersion: number;
  dirty: boolean;
  busy: boolean;
  onFoods: (found: NutritionSnapshotEntry[]) => void;
  onApproved: (draft: {
    document: NutritionDocumentV1;
    version: number;
  }) => void;
}) {
  const c = COPY[locale];
  const titleId = useId();
  const replaceId = useId();
  const root = useRef<HTMLElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [choice, setChoice] = useState<PickedFood | null>(null);
  const [replace, setReplace] = useState('');
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<LabApproval | null>(
    request.draftPrepared ? 'prepared' : null,
  );
  const operation = useRef({ of: '', key: '' });
  const latest = useRef(document);
  useEffect(() => {
    latest.current = document;
  }, [document]);
  useEffect(() => root.current?.focus(), []);

  const map = useMemo(() => snapshotMapFromEntries(foods), [foods]);
  const found = findRequestItem(document, request.itemId);
  const label = (food: PickedFood) => {
    const entry =
      map[snapshotMapKey(food.foodId, food.foodVersion, food.quantity.unit)];
    return {
      name:
        foodName(entry, locale) || m['nutritionAlternatives.unavailableFood'],
      quantity: `${food.quantity.value} ${unitText(food.quantity.unit, entry, locale, m)}`,
    };
  };
  const full =
    !!found && found.item.alternatives.length >= MAX_ALTERNATIVES_PER_ITEM;
  const replaced = found?.item.alternatives.some((alt) => alt.id === replace)
    ? replace
    : null;
  const publish = m['s93.nlab.publishPlan'];
  const open = !!found && !(outcome && FINAL.has(outcome));

  function pick(food: PickedFood) {
    const { value } = food.quantity;
    if (!/^\d+(\.\d{1,3})?$/.test(value) || !/[1-9]/.test(value)) return false;
    setChoice(food);
    setChoosing(false);
    setOutcome(null);
    return true;
  }

  async function approve() {
    if (!choice || sending) return;
    const input = {
      requestId: request.id,
      foodId: choice.foodId,
      foodVersion: choice.foodVersion,
      quantity: choice.quantity,
      replaceAlternativeId: full ? replaced : null,
      expectedDraftVersion: draftVersion,
    };
    // A retry of the same approval reuses its key so the database can replay it.
    const of = JSON.stringify(input);
    if (operation.current.of !== of)
      operation.current = { of, key: crypto.randomUUID() };
    const before = latest.current;
    setSending(true);
    setOutcome(null);
    try {
      const result = await approveLabRequestAction(
        { workspaceId, planId },
        { ...input, operationKey: operation.current.key },
      );
      let next = approvalOutcome(result.status);
      if (next === 'approved') {
        // Never overwrite an edit made while the approval was running.
        if (result.draft && latest.current === before) onApproved(result.draft);
        else next = 'conflict';
      }
      setOutcome(next);
    } catch {
      setOutcome('failed');
    } finally {
      setSending(false);
      root.current?.focus();
    }
  }

  const meal = found
    ? [
        found.meal.name[locale] || found.meal.name.en,
        cycleName(m, locale, document, found.slot),
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <section
      ref={root}
      tabIndex={-1}
      className="nl-request"
      aria-labelledby={titleId}
      data-testid="request-banner"
      data-outcome={outcome ?? undefined}
    >
      <h3 id={titleId}>
        {c.title.replace('{client}', clientName.trim() || c.client)}
      </h3>
      <p>
        {found
          ? c.replace
              .replace('{food}', `⁨${label(found.item).name}⁩`)
              .replace('{place}', `⁨${meal}⁩`)
          : c.gone}
      </p>
      <p className="nl-request-note">
        {c.said}: <bdi>{request.text}</bdi>
      </p>
      {open && choice && (
        <p data-testid="request-choice">
          {c.chosen}: <bdi>{label(choice).name}</bdi> ·{' '}
          <bdi>{label(choice).quantity}</bdi>
        </p>
      )}
      {open && full && (
        <label className="nl-request-swap" htmlFor={replaceId}>
          <span>
            {c.swap.replace('{max}', String(MAX_ALTERNATIVES_PER_ITEM))}
          </span>
          <select
            id={replaceId}
            className="nl-select"
            value={replaced ?? ''}
            onChange={(event) => setReplace(event.target.value)}
          >
            <option value="">{c.pickOne}</option>
            {found.item.alternatives.map((alt) => (
              <option key={alt.id} value={alt.id}>
                {label(alt).name} · {label(alt).quantity}
              </option>
            ))}
          </select>
        </label>
      )}
      <p role="status" className="nl-request-status">
        {outcome
          ? c.outcome[outcome].replace('{publish}', publish)
          : open && (dirty || busy)
            ? c.saving
            : open
              ? c.draftOnly.replace('{publish}', publish)
              : ''}
      </p>
      <div className="nl-request-actions">
        {open && (
          <>
            <Button
              variant="gray"
              disabled={sending}
              aria-expanded={choosing}
              data-testid="request-choose"
              onClick={() => setChoosing((value) => !value)}
            >
              {choice ? c.change : c.choose}
            </Button>
            {choice && (
              <Button
                data-testid="request-approve"
                disabled={
                  sending || dirty || busy || choosing || (full && !replaced)
                }
                onClick={() => void approve()}
              >
                {sending ? c.approving : c.approve}
              </Button>
            )}
          </>
        )}
        {outcome === 'conflict' && (
          <Button variant="gray" onClick={() => window.location.reload()}>
            {c.reload}
          </Button>
        )}
      </div>
      {open && choosing && (
        <FoodPicker
          locale={locale}
          m={m}
          workspaceId={workspaceId}
          foods={foods}
          onFoods={onFoods}
          onPick={pick}
          onClose={() => setChoosing(false)}
        />
      )}
    </section>
  );
}
