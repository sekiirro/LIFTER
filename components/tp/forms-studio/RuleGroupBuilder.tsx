'use client';

/*
 * P11W-R nested condition builder (spec 015 FR-037, BE-15). Designed from scratch in the Apple DS.
 * A rule is a tree of groups: each group matches All or Any of its own conditions and child groups, to any depth,
 * within the approved 16-condition bound. Parts: C35 animated tabs (All / Any), C42 Select, C15 Label Input,
 * C34 Alert Dialog (destructive group removal). The recursive group layout is custom (no 21st match, see PRE-DESIGN-AUDIT.md).
 * Pure tree edits live in lib/forms/rule-tree.ts.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { LabelInput } from '../../auth/LabelInput';
import { Select } from '../../ui/Select';
import { AlertDialog } from '../../ui/AlertDialog';
import { AnimatedNavTabs } from '../../ui/AnimatedNavTabs';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';
import {
  APPROVED_FORM_BOUNDS,
  type ApplicabilityCondition,
} from '../../../lib/forms/validation';
import {
  compatibleOperators,
  formatWesternNumber,
  hasChoices,
  isNonAnswerable,
  orderedQuestions,
} from '../../../lib/forms/builder-model';
import {
  addCondition,
  addGroup,
  canAddCondition,
  conditionValueText,
  countConditions,
  getGroup,
  removeCondition,
  removeGroup,
  ruleDepth,
  setCondition,
  setMode,
  summarizeRule,
  type RuleGroup,
  type RulePath,
} from '../../../lib/forms/rule-tree';

const num = (text: string): number | undefined => {
  if (text.trim() === '') return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : undefined;
};

const pathKey = (path: RulePath) => (path.length ? path.join('.') : 'root');

type Ctx = {
  locale: Locale;
  uid: string;
  ruleQuestionId: string;
  rule: RuleGroup;
  /** Every other question in the form (labels, choices). */
  others: readonly StaffFormQuestion[];
  questionPositions: ReadonlyMap<string, number>;
  questionNumbers: ReadonlyMap<string, number>;
  currentPosition: number;
  /** Questions a condition may depend on (answerable, acyclic). */
  candidates: readonly StaffFormQuestion[];
  apply: (
    next: RuleGroup | undefined,
    announce: string,
    focusSelector?: string,
  ) => void;
  requestRemoveGroup: (path: RulePath) => void;
  getRowKey: (groupKey: string, index: number) => number;
  dropRowKey: (groupKey: string, index: number) => void;
};

function defaultCondition(
  candidates: readonly StaffFormQuestion[],
): ApplicabilityCondition | null {
  const first = candidates[0];
  return first ? { questionId: first.id, operator: 'isAnswered' } : null;
}

export function RuleGroupBuilder({
  locale,
  form,
  question,
  rule,
  candidates,
  onChange,
  onAnnounce,
}: {
  locale: Locale;
  form: StaffFormDraft;
  question: StaffFormQuestion;
  rule: RuleGroup;
  candidates: readonly StaffFormQuestion[];
  /** `undefined` clears the rule (question always shows). */
  onChange: (next: RuleGroup | undefined) => void;
  /** Optional parent live-region announcer so "rule cleared" survives unmount. */
  onAnnounce?: (message: string) => void;
}) {
  const m = getMessages(locale);
  const uid = useId();
  const [announcement, setAnnouncement] = useState('');
  const [pendingRemove, setPendingRemove] = useState<RulePath | null>(null);
  const [focusReq, setFocusReq] = useState<{
    selector: string;
    seq: number;
  } | null>(null);
  const container = useRef<HTMLDivElement | null>(null);
  const nextRowId = useRef(1);
  const rowKeys = useRef<Map<string, number[]>>(new Map());
  const others = form.questions.filter((item) => item.id !== question.id);
  const total = countConditions(rule);
  const max = APPROVED_FORM_BOUNDS.maxConditionsPerQuestion;
  const atLimit = !canAddCondition(rule);

  const getRowKey = (groupKey: string, index: number) => {
    let list = rowKeys.current.get(groupKey);
    if (!list) {
      list = [];
      rowKeys.current.set(groupKey, list);
    }
    while (list.length <= index) list.push(nextRowId.current++);
    return list[index]!;
  };

  const dropRowKey = (groupKey: string, index: number) => {
    const list = rowKeys.current.get(groupKey);
    if (list && index >= 0 && index < list.length) list.splice(index, 1);
  };

  useEffect(() => {
    if (!focusReq) return;
    const target = container.current?.querySelector<HTMLElement>(
      focusReq.selector,
    );
    target?.focus();
  }, [focusReq]);

  const emitAnnounce = (msg: string) => {
    if (onAnnounce) onAnnounce(msg);
    else setAnnouncement(msg);
  };

  const ordered = orderedQuestions(form);
  const questionNumbers = new Map<string, number>();
  {
    let n = 0;
    for (const item of ordered) {
      if (item.type !== 'displayOnly') n++;
      questionNumbers.set(item.id, n);
    }
  }

  const ctx: Ctx = {
    locale,
    ruleQuestionId: question.id,
    questionPositions: new Map(ordered.map(({ id }, index) => [id, index])),
    questionNumbers,
    currentPosition: ordered.findIndex(({ id }) => id === question.id),
    uid,
    rule,
    others,
    candidates,
    getRowKey,
    dropRowKey,
    apply: (next, announce, focusSelector) => {
      onChange(next);
      emitAnnounce(next ? announce : m['s93.fr.announceCleared']);
      if (focusSelector) {
        setFocusReq((prev) => ({
          selector: focusSelector,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
    },
    requestRemoveGroup: (path) => {
      const group = getGroup(rule, path);
      if (!group) return;
      if (countConditions(group) > 1 || (group.groups?.length ?? 0) > 0)
        setPendingRemove(path);
      else {
        const parentKey = pathKey(path.slice(0, -1));
        ctx.apply(
          removeGroup(rule, path),
          m['s93.fr.announceGroupRemoved'],
          `[data-rule-add-group="${parentKey}"], [data-rule-add="${parentKey}"]`,
        );
      }
    },
  };

  const label = (id: string) => {
    const q = others.find((o) => o.id === id);
    return q?.label[locale] || q?.label.en || id;
  };
  const summary = summarizeRule(rule, {
    all: m['s93.fr.summaryAll'],
    any: m['s93.fr.summaryAny'],
    question: label,
    operator: (op) =>
      ({
        equals: m['forms.staffConditionEquals'],
        notEquals: m['forms.staffConditionNotEquals'],
        contains: m['forms.staffConditionContains'],
        isAnswered: m['forms.staffConditionIsAnswered'],
      })[op].toLowerCase(),
    value: (condition) => {
      const q = others.find((o) => o.id === condition.questionId);
      const raw = conditionValueText(condition);
      if (q && hasChoices(q.type)) {
        const i = q.choices?.indexOf(raw) ?? -1;
        return `“${(i >= 0 && (q.optionLabels?.[i]?.[locale] || q.optionLabels?.[i]?.en)) || raw}”`;
      }
      if (q?.type === 'boolean')
        return raw === 'true' ? m['s93.fm.valueTrue'] : m['s93.fm.valueFalse'];
      return `“${raw}”`;
    },
  });

  return (
    <div
      ref={container}
      className="@container flex flex-col gap-3"
      data-testid="rule-builder"
    >
      <GroupNode ctx={ctx} path={[]} group={rule} depth={0} />

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-footnote text-label-secondary">
        <span>
          {m['s93.fr.conditionCount']
            .replace('{n}', formatWesternNumber(total))
            .replace('{max}', formatWesternNumber(max))}
        </span>
        {ruleDepth(rule) > 1 && (
          <span>
            {m['s93.fr.depth'].replace(
              '{n}',
              formatWesternNumber(ruleDepth(rule)),
            )}
          </span>
        )}
      </div>
      {atLimit && (
        <p role="status" className="text-footnote text-label-secondary">
          {m['s93.fr.limitReached'].replace('{max}', formatWesternNumber(max))}
        </p>
      )}
      <div className="min-w-0">
        <p className="text-footnote font-semibold text-label-secondary">
          {m['s93.fr.summary']}
        </p>
        <p
          className="mt-0.5 break-words text-subheadline text-label"
          dir="auto"
          data-testid="rule-summary"
        >
          {summary}
        </p>
      </div>
      {!onAnnounce && (
        <p role="status" aria-live="polite" className="sr-only">
          {announcement}
        </p>
      )}
      <AlertDialog
        open={pendingRemove !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
        title={m['s93.fr.removeGroupTitle']}
        description={m['s93.fr.removeGroupBody'].replace(
          '{n}',
          formatWesternNumber(
            pendingRemove ? countConditions(getGroup(rule, pendingRemove)) : 0,
          ),
        )}
        confirmLabel={m['s93.fr.removeGroupConfirm']}
        cancelLabel={m['s93.fr.cancel']}
        onConfirm={() => {
          if (pendingRemove) {
            const parentKey = pathKey(pendingRemove.slice(0, -1));
            ctx.apply(
              removeGroup(rule, pendingRemove),
              m['s93.fr.announceGroupRemoved'],
              `[data-rule-add-group="${parentKey}"], [data-rule-add="${parentKey}"]`,
            );
          }
          setPendingRemove(null);
        }}
      />
    </div>
  );
}

function GroupNode({
  ctx,
  path,
  group,
  depth,
}: {
  ctx: Ctx;
  path: RulePath;
  group: RuleGroup;
  depth: number;
}) {
  const { locale, rule } = ctx;
  const m = getMessages(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const nested = path.length > 0;
  const base = defaultCondition(ctx.candidates);
  const canAdd = base !== null && canAddCondition(rule);
  const key = pathKey(path);
  const groupNumber = path.map((p) => p + 1).join('.');

  return (
    <div
      role="group"
      aria-label={
        nested
          ? m['s93.fr.groupN'].replace('{n}', groupNumber)
          : m['s93.fr.showWhen']
      }
      data-depth={depth}
      className={
        nested
          ? `flex min-w-0 flex-col gap-2 border-s-2 py-1.5 ${depth <= 3 ? 'border-[var(--separator-opaque)] ps-2.5' : 'border-[var(--tint)]/40 ps-1'}`
          : 'flex min-w-0 flex-col gap-2'
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          <span className="text-subheadline font-medium text-label">
            {nested
              ? m['s93.fr.groupN'].replace('{n}', groupNumber)
              : m['s93.fr.showWhen']}
          </span>
          <AnimatedNavTabs
            label={m['s93.fr.modeLabel']}
            mode="radiogroup"
            dir={dir}
            value={group.mode}
            onValueChange={(next) =>
              ctx.apply(
                setMode(rule, path, next as 'all' | 'any'),
                m['s93.fr.announceMode'].replace(
                  '{mode}',
                  next === 'all' ? m['s93.fr.modeAll'] : m['s93.fr.modeAny'],
                ),
              )
            }
            items={[
              { id: 'all', label: m['s93.fr.modeAll'] },
              { id: 'any', label: m['s93.fr.modeAny'] },
            ]}
            tabListClassName="min-h-11 border-b-0 gap-0"
          />
          {!nested && (
            <span className="text-footnote text-label-secondary">
              {group.mode === 'all'
                ? m['s93.fr.modeAllHint']
                : m['s93.fr.modeAnyHint']}
            </span>
          )}
        </div>
        {nested && (
          <button
            type="button"
            aria-label={m['s93.fr.removeGroup']}
            onClick={() => ctx.requestRemoveGroup(path)}
            className="inline-flex size-11 items-center justify-center rounded-full text-label-secondary hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-ring pointer-fine:md:size-9"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      {group.conditions.map((condition, index) => (
        <ConditionRow
          key={`${key}-r${ctx.getRowKey(key, index)}`}
          ctx={ctx}
          path={path}
          index={index}
          totalInGroup={group.conditions.length}
          condition={condition}
        />
      ))}

      {(group.groups ?? []).map((child, index) => (
        <GroupNode
          key={`${key}-g${index}`}
          ctx={ctx}
          path={[...path, index]}
          group={child}
          depth={depth + 1}
        />
      ))}

      <div className="flex flex-wrap gap-x-1">
        <button
          type="button"
          disabled={!canAdd}
          data-rule-add={key}
          onClick={() => {
            if (!base) return;
            const next = addCondition(rule, path, base);
            ctx.apply(
              next,
              m['s93.fr.announceConditionAdded'],
              `[data-rule-focus="${key}-c${group.conditions.length}"] button`,
            );
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-subheadline font-medium text-tint-text disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring pointer-fine:md:min-h-9"
        >
          <Plus size={16} aria-hidden="true" />
          {m['s93.fr.addCondition']}
        </button>
        <button
          type="button"
          disabled={!canAdd}
          data-rule-add-group={key}
          onClick={() => {
            if (!base) return;
            const next = addGroup(
              rule,
              path,
              base,
              group.mode === 'all' ? 'any' : 'all',
            );
            ctx.apply(
              next,
              m['s93.fr.announceGroupAdded'],
              `[data-rule-focus="${[...path, group.groups?.length ?? 0].join('.')}-c0"] button`,
            );
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-subheadline font-medium text-tint-text disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring pointer-fine:md:min-h-9"
        >
          <Plus size={16} aria-hidden="true" />
          {m['s93.fr.addGroup']}
        </button>
      </div>
    </div>
  );
}

function ConditionRow({
  ctx,
  path,
  index,
  totalInGroup,
  condition,
}: {
  ctx: Ctx;
  path: RulePath;
  index: number;
  totalInGroup: number;
  condition: ApplicabilityCondition;
}) {
  const { locale, rule, others, candidates, uid } = ctx;
  const m = getMessages(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const key = pathKey(path);
  const source = others.find((o) => o.id === condition.questionId);
  const choiceSource = source && hasChoices(source.type);
  const allowedOps = source
    ? compatibleOperators(source.type)
    : (['isAnswered'] as const);
  const opLabels = {
    equals: m['forms.staffConditionEquals'],
    notEquals: m['forms.staffConditionNotEquals'],
    contains: m['forms.staffConditionContains'],
    isAnswered: m['forms.staffConditionIsAnswered'],
  };
  const edit = (next: ApplicabilityCondition) =>
    ctx.apply(
      setCondition(rule, path, index, next),
      m['s93.fr.announceConditionChanged'],
    );
  const isSourceEligible = candidates.some(
    (c) => c.id === condition.questionId,
  );
  const invalidReason = isSourceEligible
    ? null
    : condition.questionId === ctx.ruleQuestionId
      ? locale === 'ar'
        ? 'السؤال ماينفعش يعتمد على نفسه'
        : 'Cannot depend on itself'
      : !source
        ? locale === 'ar'
          ? 'السؤال المرجعي غير موجود'
          : 'Referenced question is missing'
        : isNonAnswerable(source.type)
          ? locale === 'ar'
            ? 'العنصر ده بدون إجابة'
            : 'Cannot depend on a non-answerable item'
          : (ctx.questionPositions.get(source.id) ?? -1) >= ctx.currentPosition
            ? locale === 'ar'
              ? 'السؤال ده جاي بعد السؤال الحالي — اختار سؤال سابق'
              : 'Comes later in the form — pick an earlier question'
            : locale === 'ar'
              ? 'شرط دائري غير صالح — اختار سؤال سابق'
              : 'Creates a dependency loop — pick an earlier question';
  const questionData = [
    ...candidates.map((o) => {
      const base = o.label[locale] || o.label.en || o.id;
      const n = ctx.questionNumbers.get(o.id);
      return {
        value: o.id,
        label: n && o.type !== 'displayOnly' ? `Q${n} · ${base}` : base,
      };
    }),
    ...(!isSourceEligible && condition.questionId
      ? [
          {
            value: condition.questionId,
            label: `${locale === 'ar' ? 'غير صالح:' : 'Invalid:'} ${
              source
                ? source.label[locale] || source.label.en || source.id
                : condition.questionId
            }`,
            description: invalidReason ?? undefined,
            disabled: true,
          },
        ]
      : []),
  ];

  const valueField =
    condition.operator === 'isAnswered' ? null : source?.type === 'boolean' ? (
      <Select
        label={m['forms.staffConditionValue']}
        closeLabel={m['auth.close']}
        dir={dir}
        value={String((condition as { value: unknown }).value)}
        data={[
          { value: 'true', label: m['s93.fm.valueTrue'] },
          { value: 'false', label: m['s93.fm.valueFalse'] },
        ]}
        onChange={(next) =>
          condition.operator === 'contains'
            ? undefined
            : edit({ ...condition, value: next === 'true' })
        }
      />
    ) : choiceSource ? (
      <Select
        label={m['forms.staffConditionValue']}
        closeLabel={m['auth.close']}
        dir={dir}
        value={String((condition as { value: unknown }).value)}
        data={(source.choices ?? []).map((c, n) => ({
          value: c,
          label:
            source.optionLabels?.[n]?.[locale] ||
            source.optionLabels?.[n]?.en ||
            c,
        }))}
        onChange={(next) => edit({ ...condition, value: next })}
      />
    ) : (
      <LabelInput
        label={m['forms.staffConditionValue']}
        name={`${uid}-${key}-c${index}-v`}
        value={String((condition as { value?: unknown }).value ?? '')}
        onValueChange={(v) => {
          if (condition.operator === 'contains')
            return edit({ ...condition, value: v });
          const asNumber =
            source && (source.type === 'number' || source.type === 'slider')
              ? num(v)
              : undefined;
          return edit({ ...condition, value: asNumber ?? v });
        }}
        corner={10}
      />
    );

  const operatorOptions = allowedOps.includes(condition.operator)
    ? allowedOps
    : ([...allowedOps, condition.operator] as const);

  const defaultEqualityValue = (): string | number | boolean => {
    if (source?.type === 'boolean') return true;
    if (source && (source.type === 'number' || source.type === 'slider'))
      return 0;
    if (choiceSource && source.choices?.length) return source.choices[0]!;
    return '';
  };

  return (
    <div
      role="group"
      aria-label={m['s93.fm.conditionN'].replace(
        '{n}',
        formatWesternNumber(index + 1),
      )}
      data-invalid={!isSourceEligible || undefined}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-1 gap-y-2 rounded-xl bg-background-secondary py-2.5 ps-2.5 pe-1 data-[invalid=true]:ring-1 data-[invalid=true]:ring-[var(--sys-red)]"
      data-rule-row={`${key}-c${index}`}
    >
      {invalidReason ? (
        <p
          role="alert"
          className="col-span-2 m-0 px-1 text-caption-1 font-medium text-[var(--sys-red-text)]"
        >
          {invalidReason}
        </p>
      ) : null}
      <div className="grid min-w-0 gap-2 @md:grid-cols-2">
        <div data-rule-focus={`${key}-c${index}`} className="min-w-0">
          <Select
            label={m['forms.staffConditionQuestion']}
            closeLabel={m['auth.close']}
            dir={dir}
            value={condition.questionId}
            data={questionData}
            searchable
            searchPlaceholder={
              locale === 'ar' ? 'ابحث عن سؤال…' : 'Search questions…'
            }
            noMatchesText={
              locale === 'ar' ? 'مفيش أسئلة مطابقة.' : 'No matching questions.'
            }
            onChange={(next) =>
              edit({ questionId: next, operator: 'isAnswered' })
            }
          />
        </div>
        <div className="min-w-0">
          <Select
            label={m['forms.staffConditionOperator']}
            closeLabel={m['auth.close']}
            dir={dir}
            value={condition.operator}
            data={operatorOptions.map((op) => ({
              value: op,
              label: opLabels[op],
            }))}
            onChange={(next) =>
              edit(
                next === 'isAnswered'
                  ? {
                      questionId: condition.questionId,
                      operator: 'isAnswered',
                    }
                  : next === 'contains'
                    ? {
                        questionId: condition.questionId,
                        operator: 'contains',
                        value: '',
                      }
                    : {
                        questionId: condition.questionId,
                        operator: next as 'equals' | 'notEquals',
                        value: defaultEqualityValue(),
                      },
              )
            }
          />
        </div>
        {condition.operator !== 'isAnswered' && (
          <div className="min-w-0 @md:col-span-2">{valueField}</div>
        )}
      </div>
      <button
        type="button"
        aria-label={m['forms.staffRemoveCondition']}
        onClick={() => {
          ctx.dropRowKey(key, index);
          const next = removeCondition(rule, path, index);
          const parentKey = pathKey(path.slice(0, -1));
          const focusSelector =
            totalInGroup > 1
              ? `[data-rule-focus="${key}-c${Math.max(0, index - 1)}"] button`
              : `[data-rule-add="${key}"], [data-rule-add="${parentKey}"]`;
          ctx.apply(next, m['s93.fr.announceConditionRemoved'], focusSelector);
        }}
        className="inline-flex size-11 items-center justify-center rounded-full text-label-secondary hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-ring pointer-fine:md:size-9"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
