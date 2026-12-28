'use client';

/*
 * TP-BG-16: Compact contextual food-alternative request banner above Nutrition Lab.
 * Preserves the exact request lifecycle: approving writes to the draft; publishing remains
 * a separate action in Nutrition Lab's toolbar (never duplicated here, never auto-closed).
 */
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  UtensilsCrossed,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Locale } from '../../../../../lib/design/preferences';
import type { getMessages } from '../../../../../lib/i18n';
import {
  snapshotMapKey,
  type NutritionSnapshotEntry,
} from '../../../../../lib/plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../../../../../lib/plans/nutrition/types';
import { approveLabRequestAction } from '../../../../../lib/progress-coaching/food-replacement/lab-actions';
import {
  approvalOutcome,
  type LabApproval,
  type LabRequest,
} from '../../../../../lib/progress-coaching/food-replacement/lab-request';
import { MAX_ALTERNATIVES_PER_ITEM } from '../../../../../lib/progress-coaching/food-replacement/validation';
import { foodName, unitText } from '../../display';
import { daySlots, snapshotMapFromEntries, type DaySlot } from '../../model';
import { FoodPicker, type PickedFood } from './FoodPicker';
import './request-banner.css';

type M = ReturnType<typeof getMessages>;

/** The day's own name; seven-day plans also say which day it is. */
function cycleName(
  m: M,
  locale: Locale,
  document: NutritionDocumentV1,
  slot: DaySlot,
) {
  const name = slot.dayType?.name[locale] ?? '';
  if (document.structure !== 'seven_day') return name;
  const day = m['s92.lab.dayOf'].replace('{n}', String(slot.dayIndex + 1));
  return name ? `${day} · ${name}` : day;
}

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
    gone: 'The requested food is no longer in the draft. Decline it from Food requests if nothing else is needed.',
    said: 'Client’s note',
    choose: 'Choose replacement',
    change: 'Change replacement',
    chosen: 'Replacement',
    swap: 'This food already has {max} alternatives. Replace one of them',
    pickOne: 'Select an alternative',
    approve: 'Approve request',
    approving: 'Approving…',
    expand: 'Show request details',
    collapse: 'Hide request details',
    draftOnly:
      'Approving saves the alternative to the draft. The client sees it only after you use “{publish}”.',
    saving: 'Waiting for your draft to finish saving.',
    reload: 'Reload',
    badge: {
      open: 'Open request',
      saving: 'Saving draft…',
      approved: 'Saved in draft',
      prepared: 'In draft · awaiting publish',
      conflict: 'Draft changed',
      closed: 'Closed',
      denied: 'Unavailable',
      missing: 'Food removed',
      cap: 'Limit reached',
      food: 'Invalid portion',
      failed: 'Approval failed',
    },
    outcome: {
      approved:
        'Approved. This stays a draft until you use “{publish}” in the toolbar to send it and close the request.',
      prepared:
        'The replacement is already in the draft. Use “{publish}” to send it and close this request.',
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
    gone: 'الأكلة المطلوبة مبقتش موجودة في المسودة. ارفض الطلب من صفحة طلبات البدائل لو مفيش حاجة تانية.',
    said: 'رسالة العميل',
    choose: 'اختار البديل',
    change: 'غيّر البديل',
    chosen: 'البديل',
    swap: 'الأكلة دي عليها {max} بدايل بالفعل. بدّل واحد منهم',
    pickOne: 'اختار بديل',
    approve: 'وافق على الطلب',
    approving: 'بنوافق…',
    expand: 'اعرض تفاصيل الطلب',
    collapse: 'اخفي تفاصيل الطلب',
    draftOnly:
      'الموافقة بتحفظ البديل في المسودة. العميل مش هيشوفه غير لما تدوس «{publish}».',
    saving: 'استنى لحد ما المسودة تتحفظ.',
    reload: 'حمّل تاني',
    badge: {
      open: 'طلب مفتوح',
      saving: 'بنحفظ المسودة…',
      approved: 'اتحفظ في المسودة',
      prepared: 'في المسودة · مستني النشر',
      conflict: 'المسودة اتغيرت',
      closed: 'مقفول',
      denied: 'مش متاح',
      missing: 'الأكلة اتحذفت',
      cap: 'الحد الأقصى',
      food: 'كمية غير صالحة',
      failed: 'فشلت الموافقة',
    },
    outcome: {
      approved:
        'تمت الموافقة واتحفظ في المسودة. دوس «{publish}» من الشريط عشان يوصل للعميل والطلب يتقفل.',
      prepared:
        'البديل محفوظ في المسودة. دوس «{publish}» عشان يوصل للعميل والطلب يتقفل.',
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

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  return parts
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toLocaleUpperCase();
}

function badgeToneFor(
  outcome: LabApproval | null,
  busy: boolean,
): 'info' | 'good' | 'warn' | 'bad' | 'muted' {
  if (outcome === 'approved' || outcome === 'prepared') return 'good';
  if (outcome === 'conflict' || outcome === 'cap' || outcome === 'food')
    return 'warn';
  if (outcome === 'denied' || outcome === 'missing' || outcome === 'failed')
    return 'bad';
  if (outcome === 'closed') return 'muted';
  if (busy) return 'warn';
  return 'info';
}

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
  const reduce = useReducedMotion();
  const titleId = useId();
  const bodyId = useId();
  const replaceId = useId();
  const root = useRef<HTMLElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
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
  /* The word on the lab's own button. */
  const publish = locale === 'ar' ? 'انشر' : 'Publish';
  const open = !!found && !(outcome && FINAL.has(outcome));
  const displayClient = clientName.trim() || c.client;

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

  const mealContext = found
    ? [
        found.meal.name[locale] || found.meal.name.en,
        cycleName(m, locale, document, found.slot),
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const badgeTone = badgeToneFor(outcome, open && (dirty || busy));
  const badgeLabel = outcome
    ? c.badge[outcome]
    : open && (dirty || busy)
      ? c.badge.saving
      : c.badge.open;
  const statusText = outcome
    ? c.outcome[outcome].replace('{publish}', publish)
    : open && (dirty || busy)
      ? c.saving
      : open
        ? c.draftOnly.replace('{publish}', publish)
        : '';

  const BadgeIcon =
    badgeTone === 'good'
      ? CheckCircle2
      : badgeTone === 'warn'
        ? Clock
        : badgeTone === 'bad'
          ? AlertCircle
          : Info;

  return (
    <motion.section
      ref={root}
      tabIndex={-1}
      className="nl-request"
      aria-labelledby={titleId}
      data-testid="request-banner"
      data-outcome={outcome ?? undefined}
      data-collapsed={collapsed || undefined}
      initial={reduce ? false : { opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="nl-request-bar">
        <div className="nl-request-id">
          <span className="nl-request-avatar" aria-hidden="true">
            {initialsOf(displayClient)}
          </span>
          <div className="nl-request-title-group">
            <div className="nl-request-title-row">
              <UtensilsCrossed
                size={14}
                aria-hidden="true"
                className="nl-request-icon"
              />
              <h3 id={titleId}>{c.title.replace('{client}', displayClient)}</h3>
              <span className="nl-request-badge" data-tone={badgeTone}>
                <BadgeIcon size={12} aria-hidden="true" />
                {badgeLabel}
              </span>
            </div>
            <p className="nl-request-context">
              {found
                ? c.replace
                    .replace('{food}', `\u2068${label(found.item).name}\u2069`)
                    .replace('{place}', `\u2068${mealContext}\u2069`)
                : c.gone}
            </p>
          </div>
        </div>

        <div className="nl-request-actions">
          {open && (
            <>
              <button
                type="button"
                className="nx-btn"
                disabled={sending}
                aria-expanded={choosing}
                data-testid="request-choose"
                onClick={() => {
                  setCollapsed(false);
                  setChoosing((value) => !value);
                }}
              >
                {choice ? c.change : c.choose}
              </button>
              {choice && (
                <button
                  type="button"
                  className="nx-btn"
                  data-kind="primary"
                  data-testid="request-approve"
                  disabled={
                    sending || dirty || busy || choosing || (full && !replaced)
                  }
                  onClick={() => void approve()}
                >
                  {sending ? c.approving : c.approve}
                </button>
              )}
            </>
          )}
          {outcome === 'conflict' && (
            <button
              type="button"
              className="nx-btn"
              onClick={() => window.location.reload()}
            >
              {c.reload}
            </button>
          )}
          <button
            type="button"
            className="nl-request-toggle"
            aria-expanded={!collapsed}
            aria-controls={bodyId}
            aria-label={collapsed ? c.expand : c.collapse}
            onClick={() => setCollapsed((v) => !v)}
          >
            <ChevronDown
              size={16}
              aria-hidden="true"
              style={{
                transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                transition: reduce ? 'none' : 'transform 180ms ease',
              }}
            />
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            id={bodyId}
            className="nl-request-body"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{
              duration: reduce ? 0 : 0.2,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <div className="nl-request-grid">
              <div className="nl-request-quote">
                <span className="nl-request-quote-label">{c.said}</span>
                <p dir="auto">
                  <bdi>{request.text}</bdi>
                </p>
              </div>
              <div className="nl-request-guidance">
                {statusText && (
                  <p role="status" className="nl-request-status">
                    {statusText}
                  </p>
                )}
                {open && choice && (
                  <p className="nl-request-choice" data-testid="request-choice">
                    <span>{c.chosen}:</span>{' '}
                    <strong>
                      <bdi>{label(choice).name}</bdi>
                    </strong>{' '}
                    · <bdi>{label(choice).quantity}</bdi>
                  </p>
                )}
                {open && full && (
                  <label className="nl-request-swap" htmlFor={replaceId}>
                    <span>
                      {c.swap.replace(
                        '{max}',
                        String(MAX_ALTERNATIVES_PER_ITEM),
                      )}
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
              </div>
            </div>

            {open && choosing && (
              <div className="nl-request-picker">
                <FoodPicker
                  locale={locale}
                  m={m}
                  workspaceId={workspaceId}
                  foods={foods}
                  onFoods={onFoods}
                  onPick={pick}
                  onClose={() => setChoosing(false)}
                />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
