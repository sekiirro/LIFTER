'use client';

/*
 * P11W question settings. Editable only for drafts; otherwise a read-only summary (published / retired content is immutable, FR-004).
 * Fields use C15 LabelInput, C42 Select and the C06 checkbox appearance. Repeatable rows (options, feedback bands, conditions) are
 * page markup over those components (recorded no-match in PRE-DESIGN-AUDIT.md).
 */
import { StudioRuleTester } from './StudioRuleTester';
import { useId, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  GitBranch,
  Plus,
  TriangleAlert,
  X,
} from 'lucide-react';
import { LabelInput } from '../../auth/LabelInput';
import { Select } from '../../ui/Select';
import { RuleGroupBuilder } from './RuleGroupBuilder';
import {
  DerivedOptionSetsEditor,
  usesOptionSets,
} from './DerivedOptionSetsEditor';
import { RowCheckbox } from '../../clients-table/RowCheckbox';
import '../../clients-table/clients-table.css';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';
import {
  COMPATIBLE_RENDERERS_BY_TYPE,
  RENDERER_LABELS,
  resolveQuestionPresentation,
} from '../../../lib/forms/presentation';
import {
  APPROVED_FORM_BOUNDS,
  type FormAnswerType,
  type QuestionRendererKey,
} from '../../../lib/forms/validation';
import {
  conditionValueText,
  summarizeRule,
  syncDerivedOptionSetsForSource,
} from '../../../lib/forms/rule-tree';
import {
  ANSWER_TYPES,
  EMPTY_COPY,
  MEAL_COUNT_ID,
  TRAINING_TIMING_ID,
  configureAnswerType,
  eligibleConditionSources,
  findInvalidDependencies,
  formatWesternNumber,
  hasChoices,
  isNonAnswerable,
  nextUniqueChoiceValue,
  patchQuestion,
  renameQuestionId,
  typeCharLimit,
  validateQuestionId,
} from '../../../lib/forms/builder-model';

const num = (text: string): number | undefined => {
  if (text.trim() === '') return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : undefined;
};

export function QuestionInspector({
  locale,
  form,
  question,
  number,
  editable,
  onChange,
  onRenameId,
  onClose,
  bare = false,
  studioLanguage,
  onMoveRuleSource,
}: {
  locale: Locale;
  form: StaffFormDraft;
  question: StaffFormQuestion;
  number: number;
  editable: boolean;
  onChange: (form: StaffFormDraft) => void;
  onRenameId?: (
    oldId: string,
    nextId: string,
    nextForm: StaffFormDraft,
  ) => void;
  onClose: () => void;
  bare?: boolean;
  studioLanguage?: Locale | 'both';
  onMoveRuleSource?: (sourceId: string, targetId: string) => void;
}) {
  const m = getMessages(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const uid = useId();
  const q = question;
  const [panel, setPanel] = useState<'settings' | 'logic'>('settings');
  const panels = [
    ['settings', locale === 'ar' ? 'الإعدادات' : 'Settings'],
    ['logic', locale === 'ar' ? 'المنطق' : 'Logic'],
  ] as const;
  const [idState, setIdState] = useState<{
    forId: string;
    draft: string;
    error: string;
  }>({ forId: q.id, draft: q.id, error: '' });
  const idDraft = idState.forId === q.id ? idState.draft : q.id;
  const idError = idState.forId === q.id ? idState.error : '';
  const idInputRef = useRef<HTMLInputElement | null>(null);
  const conditionalToggleRef = useRef<HTMLDivElement | null>(null);
  const [ruleAnnouncement, setRuleAnnouncement] = useState('');

  const patch = (update: (item: StaffFormQuestion) => StaffFormQuestion) =>
    onChange(patchQuestion(form, q.id, update));
  const typeLabel = (t: FormAnswerType) => m[`forms.answerType.${t}`];
  const maxChars = typeCharLimit(q.type);
  const nonAnswerable = isNonAnswerable(q.type);
  const others = form.questions.filter((item) => item.id !== q.id);
  const answerableOthers = eligibleConditionSources(form, q.id);
  const qDepIssues = findInvalidDependencies(form).filter(
    (d) => d.questionId === q.id,
  );
  const qDepIssue = qDepIssues[0];
  const qDepText = qDepIssue
    ? qDepIssue.code === 'condition_order'
      ? locale === 'ar'
        ? 'الشرط معتمد على سؤال جاي بعد السؤال ده — اختار سؤال سابق'
        : 'Depends on a question later in the form — pick an earlier question'
      : qDepIssue.code === 'self_condition'
        ? locale === 'ar'
          ? 'السؤال ماينفعش يعتمد على نفسه'
          : 'A question cannot depend on itself'
        : qDepIssue.code === 'condition_cycle'
          ? locale === 'ar'
            ? 'الشرط عامل دايرة مع سؤال تاني'
            : 'Conditions form a circular loop'
          : locale === 'ar'
            ? 'الشرط بيشير لسؤال غير صالح أو ممسوح'
            : 'Condition points to a missing or non-answerable question'
    : null;

  function commitQuestionId() {
    const check = validateQuestionId(form, q.id, idDraft);
    if (!check.ok) {
      const msgKey =
        check.reason === 'blank'
          ? 's93.fm.idBlank'
          : check.reason === 'format'
            ? 's93.fm.idFormat'
            : check.reason === 'duplicate'
              ? 's93.fm.idDuplicate'
              : 's93.fm.idReserved';
      setIdState({ forId: q.id, draft: idDraft, error: m[msgKey] });
      return;
    }
    setIdState({ forId: check.id, draft: check.id, error: '' });
    if (check.id === q.id) {
      return;
    }
    const nextForm = renameQuestionId(form, q.id, check.id);
    if (onRenameId) {
      onRenameId(q.id, check.id, nextForm);
    } else {
      onChange(nextForm);
    }
  }

  const tabs = studioLanguage && (
    <div aria-label={m['s93.fm.settings']} className="fs-inspector-tabs">
      {panels.map(([key, name]) => (
        <button
          key={key}
          type="button"
          aria-pressed={panel === key}
          onClick={() => setPanel(key)}
        >
          {name}
        </button>
      ))}
    </div>
  );
  const heading = bare ? null : (
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-headline text-label">
        {m['s93.fm.settingsFor'].replace('{n}', formatWesternNumber(number))}
      </h3>
      <button
        type="button"
        onClick={onClose}
        aria-label={m['s93.fm.closeSettings']}
        className="inline-flex size-11 items-center justify-center rounded-full text-label-secondary hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-ring"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );

  if (!editable) {
    const rows: [string, string][] = [
      [m['forms.staffEnglishQuestion'], q.label.en || '-'],
      [m['forms.staffArabicQuestion'], q.label.ar || '-'],
      [m['forms.staffAnswerType'], typeLabel(q.type)],
      [
        m['forms.staffRequired'],
        q.required ? m['s93.fm.valueTrue'] : m['s93.fm.valueFalse'],
      ],
      [m['forms.staffQuestionId'], q.id],
    ];
    if (q.choices?.length)
      rows.push([
        m['forms.staffChoices'],
        q.choices
          .map(
            (c, i) =>
              q.optionLabels?.[i]?.[locale] || q.optionLabels?.[i]?.en || c,
          )
          .join(', '),
      ]);
    if (q.derivedOptions?.optionSets) {
      const src = others.find(
        (o) => o.id === q.derivedOptions?.sourceQuestionId,
      );
      const srcName =
        src?.label[locale] ||
        src?.label.en ||
        q.derivedOptions.sourceQuestionId ||
        '—';
      const mapped = Object.entries(q.derivedOptions.optionSets)
        .map(([k, vals]) => {
          const ki = src?.choices?.indexOf(k) ?? -1;
          const kLabel =
            (ki >= 0 &&
              (src?.optionLabels?.[ki]?.[locale] ||
                src?.optionLabels?.[ki]?.en)) ||
            k;
          const vLabels = vals
            .map((v) => {
              const vi = q.choices?.indexOf(v) ?? -1;
              return (
                (vi >= 0 &&
                  (q.optionLabels?.[vi]?.[locale] ||
                    q.optionLabels?.[vi]?.en)) ||
                v
              );
            })
            .join(locale === 'ar' ? '، ' : ', ');
          return `${kLabel}: ${vLabels}`;
        })
        .join(' · ');
      rows.push([
        m['s93.fr.derivedSummary'],
        mapped ? `${srcName} — ${mapped}` : srcName,
      ]);
    }
    const ruleSummary = q.when
      ? summarizeRule(q.when, {
          all: m['s93.fr.summaryAll'],
          any: m['s93.fr.summaryAny'],
          question: (id) => {
            const src = others.find((o) => o.id === id);
            return src?.label[locale] || src?.label.en || id;
          },
          operator: (op) =>
            ({
              equals: m['forms.staffConditionEquals'],
              notEquals: m['forms.staffConditionNotEquals'],
              contains: m['forms.staffConditionContains'],
              isAnswered: m['forms.staffConditionIsAnswered'],
            })[op].toLowerCase(),
          value: (c) => {
            const src = others.find((o) => o.id === c.questionId);
            const raw = conditionValueText(c);
            if (src && hasChoices(src.type)) {
              const i = src.choices?.indexOf(raw) ?? -1;
              return `“${(i >= 0 && (src.optionLabels?.[i]?.[locale] || src.optionLabels?.[i]?.en)) || raw}”`;
            }
            if (src?.type === 'boolean')
              return raw === 'true'
                ? m['s93.fm.valueTrue']
                : m['s93.fm.valueFalse'];
            return `“${raw}”`;
          },
        })
      : '';
    if (q.when) rows.push([m['forms.staffConditional'], ruleSummary]);
    return (
      <div className="flex flex-col gap-3">
        {heading}
        {tabs}
        <dl className="grid gap-3">
          {rows
            .filter(([key]) => {
              if (!studioLanguage) return true;
              if (panel === 'logic') return key === m['forms.staffConditional'];
              return key !== m['forms.staffConditional'];
            })
            .map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-footnote text-label-secondary">{k}</dt>
                <dd
                  className="break-words text-subheadline text-label"
                  dir="auto"
                >
                  {v}
                </dd>
              </div>
            ))}
        </dl>
      </div>
    );
  }

  const setOption = (
    index: number,
    update: (current: {
      value: string;
      en: string;
      ar: string;
      asset?: string;
    }) => {
      value: string;
      en: string;
      ar: string;
      asset?: string;
    },
  ) => {
    const prevValue = q.choices?.[index] ?? '';
    let nextValue = prevValue;
    const updated = patchQuestion(form, q.id, (item) => {
      const choices = [...(item.choices ?? [])];
      const labels = [...(item.optionLabels ?? [])];
      const assets = [...(item.assetReferences ?? [])];
      const next = update({
        value: choices[index] ?? '',
        en: labels[index]?.en ?? '',
        ar: labels[index]?.ar ?? '',
        asset: assets[index],
      });
      nextValue = next.value;
      choices[index] = next.value;
      labels[index] = { en: next.en, ar: next.ar };
      if (item.type === 'imageChoice') assets[index] = next.asset ?? '';
      return {
        ...item,
        choices,
        optionLabels: labels,
        ...(item.type === 'imageChoice' ? { assetReferences: assets } : {}),
      };
    });
    if (nextValue !== prevValue) {
      onChange({
        ...updated,
        questions: syncDerivedOptionSetsForSource(
          updated.questions,
          q.id,
          EMPTY_COPY,
          { from: prevValue, to: nextValue },
        ),
      });
    } else {
      onChange(updated);
    }
  };

  const removeOption = (index: number) => {
    const updated = patchQuestion(form, q.id, (item) => ({
      ...item,
      choices: item.choices?.filter((_, i) => i !== index),
      optionLabels: item.optionLabels?.filter((_, i) => i !== index),
      assetReferences: item.assetReferences?.filter((_, i) => i !== index),
    }));
    onChange({
      ...updated,
      questions: syncDerivedOptionSetsForSource(
        updated.questions,
        q.id,
        EMPTY_COPY,
      ),
    });
  };

  const moveOption = (index: number, offset: -1 | 1) =>
    patch((item) => {
      const target = index + offset;
      const swap = <T,>(list: readonly T[] | undefined) => {
        if (!list || target < 0 || target >= list.length) return list;
        const copy = [...list];
        [copy[index], copy[target]] = [copy[target]!, copy[index]!];
        return copy;
      };
      return {
        ...item,
        choices: swap(item.choices),
        optionLabels: swap(item.optionLabels),
        assetReferences: swap(item.assetReferences),
      };
    });

  const addOption = () =>
    patch((item) => {
      return {
        ...item,
        choices: [...(item.choices ?? []), nextUniqueChoiceValue(item.choices)],
        optionLabels: [...(item.optionLabels ?? []), EMPTY_COPY()],
        ...(item.type === 'imageChoice'
          ? { assetReferences: [...(item.assetReferences ?? []), ''] }
          : {}),
      };
    });

  const fixed = q.derivedOptions?.fixedChoices ?? [];

  const section = (title: string) =>
    bare ? (
      <h3 className="mt-2 text-footnote font-semibold uppercase tracking-wide text-label-secondary">
        {title}
      </h3>
    ) : (
      <h4 className="mt-2 text-footnote font-semibold uppercase tracking-wide text-label-secondary">
        {title}
      </h4>
    );

  const typeData = ANSWER_TYPES.map((t) => ({
    value: t,
    label: typeLabel(t),
    disabled:
      (t === 'mealCount' && q.id !== MEAL_COUNT_ID) ||
      (t === 'derivedChoice' && q.id !== TRAINING_TIMING_ID),
    description:
      (t === 'mealCount' && q.id !== MEAL_COUNT_ID) ||
      (t === 'derivedChoice' && q.id !== TRAINING_TIMING_ID)
        ? m['s93.fm.reservedType']
        : undefined,
  }));

  const logicSummaryText = q.when
    ? summarizeRule(q.when, {
        all: m['s93.fr.summaryAll'],
        any: m['s93.fr.summaryAny'],
        question: (id) => {
          const src = others.find((o) => o.id === id);
          return src?.label[locale] || src?.label.en || id;
        },
        operator: (op) =>
          ({
            equals: m['forms.staffConditionEquals'],
            notEquals: m['forms.staffConditionNotEquals'],
            contains: m['forms.staffConditionContains'],
            isAnswered: m['forms.staffConditionIsAnswered'],
          })[op].toLowerCase(),
        value: (c) => {
          const src = others.find((o) => o.id === c.questionId);
          const raw = conditionValueText(c);
          if (src && hasChoices(src.type)) {
            const i = src.choices?.indexOf(raw) ?? -1;
            return `“${(i >= 0 && (src.optionLabels?.[i]?.[locale] || src.optionLabels?.[i]?.en)) || raw}”`;
          }
          if (src?.type === 'boolean')
            return raw === 'true'
              ? m['s93.fm.valueTrue']
              : m['s93.fm.valueFalse'];
          return `“${raw}”`;
        },
      })
    : '';

  return (
    <div className="flex flex-col gap-3">
      {heading}
      {tabs}
      <div
        className="fs-inspector-fields"
        hidden={Boolean(studioLanguage) && panel !== 'settings'}
      >
        {!studioLanguage && section(m['s93.fm.general'])}
        <div hidden={studioLanguage === 'ar'}>
          <LabelInput
            label={m['forms.staffEnglishQuestion']}
            name={`${uid}-en`}
            ltrValue
            value={q.label.en}
            onValueChange={(v) =>
              patch((i) => ({ ...i, label: { ...i.label, en: v } }))
            }
            corner={14}
          />
        </div>
        <div hidden={studioLanguage === 'en'}>
          <LabelInput
            label={m['forms.staffArabicQuestion']}
            name={`${uid}-ar`}
            value={q.label.ar}
            onValueChange={(v) =>
              patch((i) => ({ ...i, label: { ...i.label, ar: v } }))
            }
            corner={14}
          />
        </div>
        <Select
          label={m['forms.staffAnswerType']}
          closeLabel={m['auth.close']}
          dir={dir}
          value={q.type}
          data={typeData}
          onChange={(next) => {
            const type = next as FormAnswerType;
            if (type === q.type) return;
            patch((i) => configureAnswerType(i, type));
          }}
        />
        {!nonAnswerable &&
          (COMPATIBLE_RENDERERS_BY_TYPE[q.type]?.length ?? 0) > 1 && (
            <Select
              label={locale === 'ar' ? 'نمط العرض' : 'Display component'}
              closeLabel={m['auth.close']}
              dir={dir}
              value={resolveQuestionPresentation(q).renderer}
              data={(COMPATIBLE_RENDERERS_BY_TYPE[q.type] ?? []).map((key) => ({
                value: key,
                label: RENDERER_LABELS[key][locale],
              }))}
              onChange={(next) => {
                const renderer = next as QuestionRendererKey;
                patch((i) => ({
                  ...i,
                  presentation: {
                    ...i.presentation,
                    renderer,
                    ...(renderer === 'tagInput' ? { allowCustom: true } : {}),
                  },
                }));
              }}
            />
          )}
        {resolveQuestionPresentation(q).renderer === 'tagInput' && (
          <Select
            label={locale === 'ar' ? 'مصدر الاقتراحات' : 'Autocomplete source'}
            closeLabel={m['auth.close']}
            dir={dir}
            value={q.presentation?.autocompleteSource ?? 'none'}
            data={[
              { value: 'none', label: locale === 'ar' ? 'بدون' : 'None' },
              {
                value: 'exercises',
                label: locale === 'ar' ? 'مكتبة التمارين' : 'Exercises catalog',
              },
              {
                value: 'foods',
                label: locale === 'ar' ? 'مكتبة الأكلات' : 'Foods catalog',
              },
            ]}
            onChange={(next) => {
              patch((i) => {
                const rest = { ...(i.presentation ?? {}) };
                if (next === 'none') {
                  delete rest.autocompleteSource;
                } else {
                  rest.autocompleteSource = next as 'exercises' | 'foods';
                }
                return { ...i, presentation: rest };
              });
            }}
          />
        )}
        <div
          role="group"
          aria-label={m['forms.staffRequired']}
          onClick={() => {
            if (nonAnswerable) return;
            patch((i) => ({ ...i, required: !i.required }));
          }}
          className={`flex min-h-11 items-center gap-3 rounded-xl px-1 py-1 ${nonAnswerable ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-fill-quaternary'}`}
        >
          <RowCheckbox
            checked={!nonAnswerable && q.required}
            onChange={(next) => {
              if (nonAnswerable) return;
              patch((i) => ({ ...i, required: next }));
            }}
            label={m['forms.staffRequired']}
          />
          <span
            className={`select-none text-subheadline ${nonAnswerable ? 'text-label-secondary' : 'text-label'}`}
          >
            {m['forms.staffRequired']}
          </span>
        </div>
        {nonAnswerable && (
          <p className="text-footnote text-label-secondary">
            {m['s93.fm.nonAnswerableNote']}
          </p>
        )}

        {q.type === 'displayOnly' && (
          <>
            <LabelInput
              label={m['forms.staffDisplayTextEnglish']}
              name={`${uid}-dt-en`}
              value={q.displayText?.en ?? ''}
              onValueChange={(v) =>
                patch((i) => ({
                  ...i,
                  displayText: { ...(i.displayText ?? EMPTY_COPY()), en: v },
                }))
              }
              corner={14}
            />
            <LabelInput
              label={m['forms.staffDisplayTextArabic']}
              name={`${uid}-dt-ar`}
              value={q.displayText?.ar ?? ''}
              onValueChange={(v) =>
                patch((i) => ({
                  ...i,
                  displayText: { ...(i.displayText ?? EMPTY_COPY()), ar: v },
                }))
              }
              corner={14}
            />
          </>
        )}
        {q.type === 'profileText' && (
          <p className="text-footnote text-label-secondary">
            {m['forms.staffReadOnlyBinding']}
          </p>
        )}
        {q.type === 'computedAge' && (
          <p className="text-footnote text-label-secondary">
            {m['forms.staffDateOfBirthBinding']}
          </p>
        )}

        {q.type === 'number' && (
          <>
            <LabelInput
              label={m['forms.staffUnitEnglish']}
              name={`${uid}-u-en`}
              value={q.unit?.en ?? ''}
              onValueChange={(v) =>
                patch((i) => ({
                  ...i,
                  unit:
                    v === '' && !i.unit?.ar
                      ? undefined
                      : { en: v, ar: i.unit?.ar ?? '' },
                }))
              }
              corner={14}
            />
            <LabelInput
              label={m['forms.staffUnitArabic']}
              name={`${uid}-u-ar`}
              value={q.unit?.ar ?? ''}
              onValueChange={(v) =>
                patch((i) => ({
                  ...i,
                  unit:
                    v === '' && !i.unit?.en
                      ? undefined
                      : { en: i.unit?.en ?? '', ar: v },
                }))
              }
              corner={14}
            />
          </>
        )}
        {(q.type === 'number' || q.type === 'slider') && (
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['min', 'forms.staffMinimumValue'],
                ['max', 'forms.staffMaximumValue'],
                ['step', 'forms.staffStep'],
              ] as const
            ).map(([key, label]) => (
              <LabelInput
                key={key}
                label={m[label]}
                name={`${uid}-${key}`}
                inputMode="decimal"
                value={
                  q.validation?.[key] === undefined
                    ? ''
                    : String(q.validation[key])
                }
                onValueChange={(v) =>
                  patch((i) => ({
                    ...i,
                    validation: { ...i.validation, [key]: num(v) },
                  }))
                }
                corner={14}
              />
            ))}
          </div>
        )}
        {q.type === 'slider' && (
          <>
            {(
              [
                ['minimum', 'forms.staffMinimumLabel'],
                ['middle', 'forms.staffMiddleLabel'],
                ['maximum', 'forms.staffMaximumLabel'],
              ] as const
            ).map(([key, label]) => (
              <LabelInput
                key={key}
                label={m[label]}
                name={`${uid}-l-${key}`}
                value={
                  typeof q.labels?.[key] === 'string'
                    ? (q.labels[key] as string)
                    : ((q.labels?.[key] as { en: string } | undefined)?.en ??
                      '')
                }
                onValueChange={(v) =>
                  patch((i) => ({
                    ...i,
                    labels: {
                      minimum: i.labels?.minimum ?? '',
                      middle: i.labels?.middle ?? '',
                      maximum: i.labels?.maximum ?? '',
                      [key]: v,
                    },
                  }))
                }
                corner={14}
              />
            ))}
            {section(m['forms.staffFeedbackBands'])}
            {(q.feedbackBands ?? []).map((band, index) => (
              <div
                key={index}
                className="grid gap-2 rounded-xl bg-fill-tertiary p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-footnote text-label-secondary">
                    {m['s93.fm.bandN'].replace(
                      '{n}',
                      formatWesternNumber(index + 1),
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={m['s93.fm.removeBand']}
                    onClick={() =>
                      patch((i) => ({
                        ...i,
                        feedbackBands: i.feedbackBands?.filter(
                          (_, n) => n !== index,
                        ),
                      }))
                    }
                    className="inline-flex size-11 items-center justify-center rounded-full text-label-secondary hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <LabelInput
                    label={m['forms.staffMinimumValue']}
                    name={`${uid}-b${index}-min`}
                    inputMode="decimal"
                    value={String(band.min)}
                    onValueChange={(v) =>
                      patch((i) => ({
                        ...i,
                        feedbackBands: i.feedbackBands?.map((b, n) =>
                          n === index ? { ...b, min: num(v) ?? b.min } : b,
                        ),
                      }))
                    }
                    corner={14}
                  />
                  <LabelInput
                    label={m['forms.staffMaximumValue']}
                    name={`${uid}-b${index}-max`}
                    inputMode="decimal"
                    value={String(band.max)}
                    onValueChange={(v) =>
                      patch((i) => ({
                        ...i,
                        feedbackBands: i.feedbackBands?.map((b, n) =>
                          n === index ? { ...b, max: num(v) ?? b.max } : b,
                        ),
                      }))
                    }
                    corner={14}
                  />
                </div>
                <LabelInput
                  label={m['forms.staffFeedbackText']}
                  name={`${uid}-b${index}-text`}
                  value={band.text}
                  onValueChange={(v) =>
                    patch((i) => ({
                      ...i,
                      feedbackBands: i.feedbackBands?.map((b, n) =>
                        n === index ? { ...b, text: v } : b,
                      ),
                    }))
                  }
                  corner={14}
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                patch((i) => ({
                  ...i,
                  feedbackBands: [
                    ...(i.feedbackBands ?? []),
                    { min: 0, max: 10, text: '' },
                  ],
                }))
              }
              className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-xl px-2 text-subheadline font-medium text-tint-text focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Plus size={16} aria-hidden="true" />
              {m['forms.staffAddFeedbackBand']}
            </button>
          </>
        )}

        {hasChoices(q.type) && (
          <details
            className="fs-adv-details"
            open={
              q.type === 'imageChoice' ||
              q.type === 'derivedChoice' ||
              usesOptionSets(q) ||
              undefined
            }
          >
            <summary className="fs-adv-summary">
              <span>
                {m['s93.fm.options']} ({q.choices?.length ?? 0})
              </span>
              <ChevronDown size={15} className="fs-adv-chevron" aria-hidden />
            </summary>
            <div className="fs-adv-body">
              {(q.type === 'singleChoice' || q.type === 'multiChoice') && (
                <DerivedOptionSetsEditor
                  locale={locale}
                  form={form}
                  question={q}
                  onChange={(next) => patch(() => next)}
                />
              )}
              {q.type === 'derivedChoice' && (
                <Select
                  label={m['forms.staffDerivedFromQuestion']}
                  closeLabel={m['auth.close']}
                  dir={dir}
                  value={q.derivedOptions?.sourceQuestionId ?? ''}
                  data={others.map((o) => ({
                    value: o.id,
                    label: o.label[locale] || o.label.en || o.id,
                  }))}
                  onChange={(next) =>
                    patch((i) => ({
                      ...i,
                      derivedOptions: {
                        fixedChoices: i.derivedOptions?.fixedChoices ?? [],
                        sourceQuestionId: next,
                      },
                    }))
                  }
                />
              )}
              {!usesOptionSets(q) && (
                <>
                  {(q.choices ?? []).map((choice, index) => {
                    const isFixed = fixed.includes(choice);
                    return (
                      <div
                        key={index}
                        className="grid gap-2 rounded-xl bg-fill-tertiary p-3"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-footnote text-label-secondary">
                            {m['s93.fm.optionN'].replace(
                              '{n}',
                              formatWesternNumber(index + 1),
                            )}
                          </span>
                          <span className="flex">
                            <button
                              type="button"
                              aria-label={m['forms.staffMoveQuestionUp']}
                              disabled={index === 0}
                              onClick={() => moveOption(index, -1)}
                              className="inline-flex size-11 items-center justify-center rounded-full text-label-secondary hover:bg-fill-secondary disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <ArrowUp size={16} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={m['forms.staffMoveQuestionDown']}
                              disabled={index === (q.choices?.length ?? 0) - 1}
                              onClick={() => moveOption(index, 1)}
                              className="inline-flex size-11 items-center justify-center rounded-full text-label-secondary hover:bg-fill-secondary disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <ArrowDown size={16} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={m['forms.staffRemoveOption']}
                              disabled={isFixed}
                              onClick={() => removeOption(index)}
                              className="inline-flex size-11 items-center justify-center rounded-full text-label-secondary hover:bg-fill-secondary disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <X size={16} aria-hidden="true" />
                            </button>
                          </span>
                        </div>
                        <LabelInput
                          label={m['forms.staffChoiceValue']}
                          name={`${uid}-o${index}-v`}
                          ltrValue
                          value={choice}
                          onValueChange={(v) =>
                            setOption(index, (o) => ({ ...o, value: v }))
                          }
                          corner={14}
                        />
                        <LabelInput
                          label={m['forms.staffEnglishOption']}
                          name={`${uid}-o${index}-en`}
                          ltrValue
                          value={q.optionLabels?.[index]?.en ?? ''}
                          onValueChange={(v) =>
                            setOption(index, (o) => ({ ...o, en: v }))
                          }
                          corner={14}
                        />
                        <LabelInput
                          label={m['forms.staffArabicOption']}
                          name={`${uid}-o${index}-ar`}
                          value={q.optionLabels?.[index]?.ar ?? ''}
                          onValueChange={(v) =>
                            setOption(index, (o) => ({ ...o, ar: v }))
                          }
                          corner={14}
                        />
                        {q.type === 'imageChoice' && (
                          <LabelInput
                            label={m['forms.staffAssetReference']}
                            name={`${uid}-o${index}-a`}
                            ltrValue
                            value={q.assetReferences?.[index] ?? ''}
                            onValueChange={(v) =>
                              setOption(index, (o) => ({ ...o, asset: v }))
                            }
                            corner={14}
                          />
                        )}
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    disabled={
                      (q.choices?.length ?? 0) >=
                      APPROVED_FORM_BOUNDS.maxChoices
                    }
                    onClick={addOption}
                    className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-xl px-2 text-subheadline font-medium text-tint-text disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Plus size={16} aria-hidden="true" />
                    {m['forms.staffAddOption']}
                  </button>
                </>
              )}
            </div>
          </details>
        )}
        {studioLanguage ? (
          <div
            className="fs-logic-summary-card"
            data-invalid={Boolean(qDepText) || undefined}
          >
            <div className="fs-logic-summary-head">
              {qDepText ? (
                <TriangleAlert size={14} aria-hidden />
              ) : (
                <GitBranch size={14} aria-hidden />
              )}
              <span>{m['forms.staffConditional']}</span>
            </div>
            <p className="fs-logic-summary-text" dir="auto">
              {logicSummaryText ||
                (locale === 'ar' ? 'ظاهر دائمًا' : 'Always visible')}
            </p>
            {qDepText ? (
              <p className="fs-logic-summary-alert" role="alert">
                {qDepText}
              </p>
            ) : null}
            <button
              type="button"
              className="fs-logic-summary-btn"
              onClick={() => setPanel('logic')}
            >
              {q.when
                ? locale === 'ar'
                  ? 'تعديل شرط الظهور'
                  : 'Edit condition'
                : locale === 'ar'
                  ? 'إضافة شرط ظهور'
                  : 'Add condition'}
            </button>
          </div>
        ) : null}

        <details
          className="fs-adv-details"
          open={Boolean(idError) || undefined}
        >
          <summary className="fs-adv-summary">
            <span>{m['s93.fm.advanced']}</span>
            <ChevronDown size={15} className="fs-adv-chevron" aria-hidden />
          </summary>
          <div className="fs-adv-body">
            {maxChars !== undefined && (
              <LabelInput
                label={`${m['forms.staffAnswerCharacterLimit']} 1-${formatWesternNumber(maxChars)}`}
                name={`${uid}-limit`}
                inputMode="numeric"
                value={String(q.charLimit ?? maxChars)}
                onValueChange={(v) => {
                  const n = num(v);
                  if (
                    n !== undefined &&
                    Number.isInteger(n) &&
                    n >= 1 &&
                    n <= maxChars
                  )
                    patch((i) => ({ ...i, charLimit: n }));
                }}
                corner={14}
              />
            )}
            <div>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <LabelInput
                    label={m['forms.staffQuestionId']}
                    name={`${uid}-id`}
                    ltrValue
                    value={idDraft}
                    invalid={Boolean(idError)}
                    describedBy={idError ? `${uid}-id-error` : undefined}
                    inputRef={idInputRef}
                    onValueChange={(v) => {
                      setIdState({ forId: q.id, draft: v, error: '' });
                    }}
                    onBlur={commitQuestionId}
                    corner={14}
                  />
                </div>
                {idDraft.trim() !== q.id && (
                  <button
                    type="button"
                    onClick={commitQuestionId}
                    className="mt-1 inline-flex min-h-11 shrink-0 items-center rounded-xl bg-fill-tertiary px-3 text-footnote font-semibold text-tint-text hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {m['s93.fm.applyId']}
                  </button>
                )}
              </div>
              {idError && (
                <p
                  id={`${uid}-id-error`}
                  role="alert"
                  className="mt-1 px-1 text-footnote text-red-text"
                >
                  {idError}
                </p>
              )}
            </div>
            <Select
              label={m['forms.staffPrivacy']}
              closeLabel={m['auth.close']}
              dir={dir}
              value={q.privacy ?? ''}
              data={[
                { value: '', label: m['forms.staffPrivacy.none'] },
                { value: 'personal', label: m['forms.staffPrivacy.personal'] },
                { value: 'health', label: m['forms.staffPrivacy.health'] },
              ]}
              onChange={(next) =>
                patch((i) => ({
                  ...i,
                  privacy:
                    next === '' ? undefined : (next as 'personal' | 'health'),
                }))
              }
            />
            <Select
              label={m['forms.staffPurpose']}
              closeLabel={m['auth.close']}
              dir={dir}
              value={q.purpose ?? ''}
              data={[
                { value: '', label: m['forms.staffPurpose.none'] },
                {
                  value: 'n12-series',
                  label: m['forms.staffPurpose.n12Series'].replace(
                    '{series}',
                    'N12',
                  ),
                },
              ]}
              onChange={(next) =>
                patch((i) => ({
                  ...i,
                  purpose: next === '' ? undefined : 'n12-series',
                }))
              }
            />
          </div>
        </details>
      </div>
      <div
        className="fs-inspector-fields"
        hidden={Boolean(studioLanguage) && panel !== 'logic'}
      >
        <div
          ref={conditionalToggleRef}
          role="group"
          aria-label={m['forms.staffConditional']}
          onClick={() => {
            const next = q.when === undefined;
            if (next && answerableOthers.length === 0) return;
            if (!next) setRuleAnnouncement(m['s93.fr.announceCleared']);
            patch((i) => ({
              ...i,
              when: next
                ? {
                    mode: 'all',
                    conditions: answerableOthers[0]
                      ? [
                          {
                            questionId: answerableOthers[0].id,
                            operator: 'isAnswered',
                          },
                        ]
                      : [],
                  }
                : undefined,
            }));
          }}
          className={`flex min-h-11 items-center gap-3 rounded-xl px-1 py-1 ${answerableOthers.length === 0 && q.when === undefined ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-fill-quaternary'}`}
        >
          <RowCheckbox
            checked={q.when !== undefined}
            disabled={answerableOthers.length === 0 && q.when === undefined}
            onChange={(next) => {
              if (next && answerableOthers.length === 0) return;
              if (!next) setRuleAnnouncement(m['s93.fr.announceCleared']);
              patch((i) => ({
                ...i,
                when: next
                  ? {
                      mode: 'all',
                      conditions: answerableOthers[0]
                        ? [
                            {
                              questionId: answerableOthers[0].id,
                              operator: 'isAnswered',
                            },
                          ]
                        : [],
                    }
                  : undefined,
              }));
            }}
            label={m['forms.staffConditional']}
          />
          <span className="select-none text-subheadline text-label">
            {m['forms.staffConditional']}
          </span>
        </div>
        {answerableOthers.length === 0 && q.when === undefined && (
          <p className="text-footnote text-label-secondary">
            {m['s93.fm.noOtherQuestion']}
          </p>
        )}
        <p role="status" aria-live="polite" className="sr-only">
          {ruleAnnouncement}
        </p>
        {q.when && (
          <RuleGroupBuilder
            locale={locale}
            form={form}
            question={q}
            rule={q.when}
            candidates={answerableOthers}
            onAnnounce={setRuleAnnouncement}
            onChange={(next) => {
              patch((i) => ({ ...i, when: next }));
              if (next === undefined) {
                requestAnimationFrame(() => {
                  conditionalToggleRef.current
                    ?.querySelector<HTMLElement>('button')
                    ?.focus();
                });
              }
            }}
          />
        )}
        {studioLanguage && panel === 'logic' && (
          <StudioRuleTester
            key={question.id}
            form={form}
            question={question}
            locale={locale}
            onMove={onMoveRuleSource}
          />
        )}
      </div>
    </div>
  );
}
