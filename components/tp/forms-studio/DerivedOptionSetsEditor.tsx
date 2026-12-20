'use client';

/*
 * P11W-R derived option sets (spec 015 FR-037, BE-15): the options of a choice question depend on the answer
 * to an earlier single-choice question (e.g. N08 budget => food chips). Parts: C42 Select, C15 Label Input,
 * C57 tag-input (21st 23567, S93-PO-11 addition) for the per-answer option values, C06 checkbox appearance for the toggle.
 * Pure transforms live in lib/forms/rule-tree.ts (applyOptionSets keeps question.choices equal to the union, as BE-15 requires).
 */
import { useId, useState } from 'react';
import { LabelInput } from '../../auth/LabelInput';
import { Select } from '../../ui/Select';
import { AlertDialog } from '../../ui/AlertDialog';
import { TagInput, type TagInputCopy } from '../../ui/TagInput';
import { RowCheckbox } from '../../clients-table/RowCheckbox';
import '../../clients-table/clients-table.css';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';
import { APPROVED_FORM_BOUNDS } from '../../../lib/forms/validation';
import {
  EMPTY_COPY,
  eligibleConditionSources,
  formatWesternNumber,
} from '../../../lib/forms/builder-model';
import {
  applyOptionSets,
  optionSetIssues,
  optionSetUnion,
  type DerivedOptionSets,
} from '../../../lib/forms/rule-tree';

const SOURCE_TYPES = new Set(['singleChoice', 'mealCount', 'derivedChoice']);

function useTagCopy(locale: Locale): TagInputCopy {
  const m = getMessages(locale);
  const fill = (text: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (acc, [k, v]) =>
        acc.replace(
          `{${k}}`,
          typeof v === 'number' ? formatWesternNumber(v) : v,
        ),
      text,
    );
  return {
    hint: m['s93.fr.tagHint'],
    duplicate: (tag) => fill(m['s93.fr.tagDuplicate'], { tag }),
    limit: (max) => fill(m['s93.fr.tagLimit'], { max }),
    invalid: (tag) => fill(m['s93.fr.tagInvalid'], { tag }),
    remove: (tag) => fill(m['s93.fr.tagRemove'], { tag }),
    added: (tag, n) => fill(m['s93.fr.tagAdded'], { tag, n }),
    addedMany: (count, n) => fill(m['s93.fr.tagAddedMany'], { count, n }),
    removed: (tag, n) => fill(m['s93.fr.tagRemoved'], { tag, n }),
    armed: (tag) => fill(m['s93.fr.tagArmed'], { tag }),
  };
}

export function usesOptionSets(question: StaffFormQuestion): boolean {
  return question.derivedOptions?.optionSets !== undefined;
}

export function DerivedOptionSetsEditor({
  locale,
  form,
  question,
  onChange,
}: {
  locale: Locale;
  form: StaffFormDraft;
  question: StaffFormQuestion;
  onChange: (next: StaffFormQuestion) => void;
}) {
  const m = getMessages(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const uid = useId();
  const [confirmDisable, setConfirmDisable] = useState(false);
  const copy = useTagCopy(locale);
  const enabled = usesOptionSets(question);
  const eligible = eligibleConditionSources(form, question.id);
  const sources = eligible.filter(
    (item) => SOURCE_TYPES.has(item.type) && (item.choices?.length ?? 0) > 0,
  );
  const currentSource = form.questions.find(
    (item) => item.id === question.derivedOptions?.sourceQuestionId,
  );
  const sourceInvalid = Boolean(
    enabled &&
    question.derivedOptions?.sourceQuestionId &&
    !sources.some((s) => s.id === question.derivedOptions?.sourceQuestionId),
  );
  const sourceOptions =
    currentSource && !sources.some((s) => s.id === currentSource.id)
      ? [
          ...sources.map((item) => ({
            value: item.id,
            label: item.label[locale] || item.label.en || item.id,
          })),
          {
            value: currentSource.id,
            label: `${locale === 'ar' ? 'غير صالح:' : 'Invalid:'} ${currentSource.label[locale] || currentSource.label.en || currentSource.id}`,
            disabled: true,
          },
        ]
      : sources.map((item) => ({
          value: item.id,
          label: item.label[locale] || item.label.en || item.id,
        }));
  const source = form.questions.find(
    (item) => item.id === question.derivedOptions?.sourceQuestionId,
  );
  const sourceChoices = source?.choices ?? [];
  const sets = (question.derivedOptions?.optionSets ?? {}) as DerivedOptionSets;
  const labelOf = (item: StaffFormQuestion | undefined, value: string) => {
    const i = item?.choices?.indexOf(value) ?? -1;
    const localized = i >= 0 ? item?.optionLabels?.[i]?.[locale]?.trim() : '';
    if (localized) return localized;
    const fallbackEn = i >= 0 ? item?.optionLabels?.[i]?.en?.trim() : '';
    if (locale === 'en' && fallbackEn) return fallbackEn;
    const machine = /^option-(\d+)$/i.exec(value);
    if (machine) {
      return m['s93.fm.optionN'].replace(
        '{n}',
        formatWesternNumber(Number(machine[1])),
      );
    }
    return fallbackEn || value;
  };

  /** Keys are exactly the source question's current answers; stale keys drop, empty sets are omitted. */
  const write = (
    nextSets: DerivedOptionSets,
    sourceQuestion: StaffFormQuestion | undefined,
    base: StaffFormQuestion = question,
  ) => {
    const order = sourceQuestion?.choices ?? [];
    const kept = Object.fromEntries(
      order
        .filter((key) => (nextSets[key]?.length ?? 0) > 0)
        .map((key) => [key, nextSets[key]!]),
    );
    onChange(
      applyOptionSets(
        {
          ...base,
          derivedOptions: {
            ...(base.derivedOptions ?? {}),
            sourceQuestionId: sourceQuestion?.id ?? '',
          },
        },
        kept,
        order,
        EMPTY_COPY,
      ),
    );
  };

  function toggle(next: boolean) {
    if (!next) {
      if (Object.keys(sets).length > 0) {
        setConfirmDisable(true);
        return;
      }
      onChange({ ...question, derivedOptions: undefined });
      return;
    }
    const first = sources[0];
    if (!first) return;
    const seed = question.choices ?? [];
    write(
      Object.fromEntries((first.choices ?? []).map((key) => [key, seed])),
      first,
    );
  }

  const issues = enabled ? optionSetIssues(sets, sourceChoices) : [];
  const union = optionSetUnion(sets, sourceChoices);
  const tooLarge = issues.some((i) => i.issue === 'union_too_large');

  return (
    <div className="flex flex-col gap-3" data-testid="derived-options">
      <div
        role="group"
        aria-label={m['s93.fr.derivedToggle']}
        onClick={() => {
          if (enabled || sources.length > 0) toggle(!enabled);
        }}
        className={`flex min-h-11 items-center gap-3 rounded-xl px-1 py-1 ${!enabled && sources.length === 0 ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-fill-quaternary'}`}
      >
        <RowCheckbox
          checked={enabled}
          disabled={!enabled && sources.length === 0}
          onChange={(next) => {
            if (next && sources.length === 0) return;
            toggle(next);
          }}
          label={m['s93.fr.derivedToggle']}
        />
        <span className="select-none text-subheadline text-label">
          {m['s93.fr.derivedToggle']}
        </span>
      </div>
      {!enabled && sources.length === 0 && (
        <p className="text-footnote text-label-secondary">
          {m['s93.fr.derivedNoSource']}
        </p>
      )}
      {enabled && (
        <>
          <Select
            label={m['s93.fr.derivedSource']}
            closeLabel={m['auth.close']}
            dir={dir}
            value={source?.id ?? ''}
            placeholder={m['s93.fr.derivedPickSource']}
            data={sourceOptions}
            onChange={(next) => {
              const target = sources.find((item) => item.id === next);
              if (!target || target.id === source?.id) return;
              // Start clean when switching sources so unrelated branch mappings are never carried over.
              write({}, target);
            }}
          />
          {sourceInvalid ? (
            <p
              role="alert"
              className="m-0 px-1 text-footnote font-medium text-[var(--sys-red-text)]"
            >
              {locale === 'ar'
                ? 'السؤال المصدر لازم يسبق السؤال الحالي.'
                : 'Source question must appear earlier in the form.'}
            </p>
          ) : null}
          <div className="divide-y divide-[var(--separator)]">
            {sourceChoices.map((key) => {
              const values = sets[key] ?? [];
              const empty = values.length === 0;
              return (
                <div
                  key={key}
                  className="grid gap-2 py-3 first:pt-1"
                  data-option-set={key}
                >
                  <p className="break-words text-subheadline font-medium text-label">
                    {m['s93.fr.derivedWhen'].replace(
                      '{value}',
                      `“${labelOf(source, key)}”`,
                    )}
                  </p>
                  <TagInput
                    key={`${source?.id}-${key}`}
                    value={[...values]}
                    max={APPROVED_FORM_BOUNDS.maxChoices}
                    copy={copy}
                    dir={dir}
                    ariaLabel={m['s93.fr.derivedWhen'].replace(
                      '{value}',
                      labelOf(source, key),
                    )}
                    placeholder={m['s93.fr.derivedPlaceholder']}
                    validate={(candidate) =>
                      new TextEncoder().encode(candidate).length <=
                      APPROVED_FORM_BOUNDS.maxTextBytes
                    }
                    onChange={(next) => write({ ...sets, [key]: next }, source)}
                  />
                  {empty && (
                    <p
                      className="text-footnote text-label-secondary"
                      role="note"
                    >
                      {m['s93.fr.derivedEmptySet']}
                    </p>
                  )}
                  <div className="min-w-0">
                    <p className="text-footnote font-semibold text-label-secondary">
                      {m['s93.fr.derivedSees']}
                    </p>
                    <p
                      className="mt-0.5 break-words text-subheadline text-label"
                      dir="auto"
                      aria-label={`${m['s93.fr.derivedPreviewLabel']}: ${key}`}
                    >
                      {empty
                        ? m['s93.fr.derivedSeesNone']
                        : values
                            .map((value) => labelOf(question, value))
                            .join(locale === 'ar' ? '، ' : ', ')}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
          {tooLarge && (
            <p role="alert" className="text-footnote text-red-text">
              {m['s93.fr.derivedUnionTooLarge'].replace(
                '{max}',
                formatWesternNumber(APPROVED_FORM_BOUNDS.maxChoices),
              )}
            </p>
          )}
          {union.length > 0 && (
            <details className="border-t border-[var(--separator)] pt-2">
              <summary className="inline-flex min-h-11 cursor-pointer items-center text-footnote font-semibold text-label-secondary focus-visible:outline-2 focus-visible:outline-ring pointer-fine:md:min-h-9">
                {m['s93.fr.derivedLabels']} ({formatWesternNumber(union.length)}
                )
              </summary>
              <div className="divide-y divide-[var(--separator)]">
                {union.map((value, index) => (
                  <div key={value} className="grid gap-2 py-3">
                    <span
                      className="break-words text-footnote text-label-secondary"
                      dir="auto"
                    >
                      {m['s93.fr.derivedValueLabel'].replace(
                        '{value}',
                        labelOf(question, value),
                      )}
                    </span>
                    <LabelInput
                      label={m['forms.staffEnglishOption']}
                      name={`${uid}-l${index}-en`}
                      value={question.optionLabels?.[index]?.en ?? ''}
                      onValueChange={(v) =>
                        onChange({
                          ...question,
                          optionLabels: (question.optionLabels ?? []).map(
                            (item, i) =>
                              i === index ? { ...item, en: v } : item,
                          ),
                        })
                      }
                      corner={10}
                    />
                    <LabelInput
                      label={m['forms.staffArabicOption']}
                      name={`${uid}-l${index}-ar`}
                      value={question.optionLabels?.[index]?.ar ?? ''}
                      onValueChange={(v) =>
                        onChange({
                          ...question,
                          optionLabels: (question.optionLabels ?? []).map(
                            (item, i) =>
                              i === index ? { ...item, ar: v } : item,
                          ),
                        })
                      }
                      corner={10}
                    />
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
      <AlertDialog
        open={confirmDisable}
        onOpenChange={(open) => {
          if (!open) setConfirmDisable(false);
        }}
        title={m['s93.fr.derivedDisableTitle']}
        description={m['s93.fr.derivedDisableBody']}
        confirmLabel={m['s93.fr.derivedDisableConfirm']}
        cancelLabel={m['s93.fr.derivedKeep']}
        onConfirm={() => {
          setConfirmDisable(false);
          onChange({ ...question, derivedOptions: undefined });
        }}
      />
    </div>
  );
}
