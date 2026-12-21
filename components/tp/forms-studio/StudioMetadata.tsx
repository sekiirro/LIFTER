'use client';

import { useState } from 'react';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import type {
  StudioVersionHistory,
  StudioVersionReader,
} from '../../../lib/forms/studio-versions';
import { GitBranch, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { getMessages } from '../../../lib/i18n';
import type { Locale } from '../../../lib/design/preferences';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import {
  eligibleConditionSources,
  findInvalidDependencies,
  isNonAnswerable,
  orderedQuestions as orderedFormQuestions,
  patchQuestion,
} from '../../../lib/forms/builder-model';
import {
  conditionValueText,
  summarizeRule,
} from '../../../lib/forms/rule-tree';
import {
  flattenApplicability,
  type FormValidationIssue,
} from '../../../lib/forms/validation';
import { RuleGroupBuilder } from './RuleGroupBuilder';
import { localized } from './form-labels';

export function StudioLogic({
  form,
  locale,
  issues,
  editable = false,
  focusedQuestionId,
  onEdit,
  onChange,
}: {
  form: StaffFormDraft;
  locale: Locale;
  issues: readonly FormValidationIssue[];
  editable?: boolean;
  focusedQuestionId?: string | null;
  onEdit: (id: string) => void;
  onChange?: (next: StaffFormDraft) => void;
}) {
  const m = getMessages(locale);
  const ar = locale === 'ar';
  const [newTargetId, setNewTargetId] = useState('');
  const orderedQuestions = orderedFormQuestions(form);
  const qNumbers = new Map<string, number>();
  let seq = 0;
  for (const item of orderedQuestions) {
    if (!isNonAnswerable(item.type)) {
      seq += 1;
      qNumbers.set(item.id, seq);
    }
  }
  const conditional = orderedQuestions.filter(({ when }) => when);
  const depIssues = findInvalidDependencies(form);
  const eligibleNewTargets = orderedQuestions.filter(
    (q) => !q.when && eligibleConditionSources(form, q.id).length > 0,
  );
  const selectedNewTarget =
    eligibleNewTargets.find((q) => q.id === newTargetId) ??
    eligibleNewTargets[0];
  const byId = new Map(
    form.questions.map((question) => [question.id, question]),
  );
  const title = (id: string) => {
    const question = byId.get(id);
    const num = qNumbers.get(id);
    const base = question
      ? localized(question.label, locale) || m['s93.fm.questionFallback']
      : ar
        ? 'سؤال غير موجود'
        : 'Missing question';
    return num ? `Q${num}: ${base}` : base;
  };
  const candidatesFor = (targetId: string) =>
    eligibleConditionSources(form, targetId);
  const createRuleFor = (targetId: string) => {
    if (!onChange || !editable) return;
    const candidates = candidatesFor(targetId);
    const source = candidates[0];
    if (!source) return;
    const defaultCondition =
      source.type === 'boolean'
        ? { questionId: source.id, operator: 'equals' as const, value: true }
        : source.choices?.length
          ? {
              questionId: source.id,
              operator: 'equals' as const,
              value: source.choices[0]!,
            }
          : { questionId: source.id, operator: 'isAnswered' as const };
    onChange(
      patchQuestion(form, targetId, (q) => ({
        ...q,
        when: { mode: 'all', conditions: [defaultCondition] },
      })),
    );
  };
  return (
    <section className="fs-view-padded fs-metadata-view tfs-logic-studio">
      <header className="tfs-logic-head">
        <h2>{ar ? 'قواعد ظهور الأسئلة' : 'Conditional logic'}</h2>
        <p>
          {ar
            ? 'حدّد إمتى كل سؤال يظهر للعميل حسب إجاباته السابقة (Show Q إذا Q...).'
            : 'Control when follow-up questions appear based on previous client answers.'}
        </p>
      </header>
      {editable && onChange && eligibleNewTargets.length > 0 ? (
        <div className="fs-block tfs-logic-adder">
          <div className="tfs-logic-adder-row">
            <label className="tfs-logic-adder-field">
              <span>{ar ? 'اعرض السؤال:' : 'Show question:'}</span>
              <select
                value={selectedNewTarget?.id ?? ''}
                onChange={(e) => setNewTargetId(e.target.value)}
              >
                {eligibleNewTargets.map((q) => (
                  <option key={q.id} value={q.id}>
                    {title(q.id)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="fs-button fs-primary"
              disabled={!selectedNewTarget}
              onClick={() =>
                selectedNewTarget && createRuleFor(selectedNewTarget.id)
              }
            >
              <Plus size={15} aria-hidden />
              {ar ? 'أضف شرط ظهور' : 'Add visibility rule'}
            </button>
          </div>
        </div>
      ) : null}
      {issues.length > 0 && (
        <div className="fs-block" data-invalid="true">
          <h3>{ar ? 'مشاكل تحتاج مراجعة' : 'Logic issues'}</h3>
          {issues.map((issue, index) => {
            const labelText =
              issue.code === 'condition_order' ||
              issue.code === 'forward_condition_dependency'
                ? ar
                  ? 'الشرط يشير لسؤال جاي بعده في الاستمارة'
                  : 'Condition depends on a later question'
                : issue.code === 'self_condition' ||
                    issue.code === 'self_referencing_condition'
                  ? ar
                    ? 'السؤال ماينفعش يعتمد على نفسه'
                    : 'Question cannot depend on itself'
                  : issue.code === 'condition_cycle' ||
                      issue.code === 'cyclic_applicability'
                    ? ar
                      ? 'شروط الظهور معتمدة على بعضها في دايرة'
                      : 'Conditions form a circular dependency'
                    : issue.code === 'condition_non_answerable'
                      ? ar
                        ? 'الشرط بيشير لعنصر بدون إجابة'
                        : 'Condition depends on a non-answerable item'
                      : issue.code === 'condition_missing_source' ||
                          issue.code === 'unknown_question_id'
                        ? ar
                          ? 'الشرط بيشير لسؤال مش موجود'
                          : 'Condition depends on a missing question'
                        : ar
                          ? 'راجع إعدادات السؤال'
                          : issue.code.replaceAll('_', ' ');
            return (
              <div
                className="fs-rule-line"
                key={`${issue.code}:${issue.questionId}:${index}`}
              >
                <span>{labelText}</span>
                {issue.questionId && byId.has(issue.questionId) && (
                  <button
                    className="fs-link"
                    type="button"
                    onClick={() => onEdit(issue.questionId!)}
                  >
                    {title(issue.questionId)}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {conditional.length === 0 && (
        <div className="fs-block tfs-logic-empty">
          <p className="m-0">
            {ar
              ? 'كل الأسئلة ظاهرة دايماً دلوقتي. اختار سؤال من فوق عشان تضيفله شرط ظهور.'
              : 'All questions are currently shown to every client. Pick a question above to add a show/hide rule.'}
          </p>
        </div>
      )}
      {conditional.map((question) => {
        if (!question.when) return null;
        const dependents = form.questions.filter(({ when }) =>
          flattenApplicability(when).some(
            ({ questionId }) => questionId === question.id,
          ),
        );
        const candidates = candidatesFor(question.id);
        const cardIssues = depIssues.filter(
          (d) => d.questionId === question.id,
        );
        return (
          <article
            className="fs-block tfs-logic-card"
            data-focused={focusedQuestionId === question.id || undefined}
            data-invalid={cardIssues.length > 0 || undefined}
            key={question.id}
          >
            <div className="fs-block-header">
              <span
                className="tfs-logic-if-badge"
                data-invalid={cardIssues.length > 0 || undefined}
              >
                {cardIssues.length > 0 ? (
                  <TriangleAlert size={14} aria-hidden />
                ) : (
                  <GitBranch size={14} aria-hidden />
                )}
                {ar ? 'إظهار' : 'SHOW'}
              </span>
              <h3 className="flex-1 min-w-0">
                <bdi>{title(question.id)}</bdi>
              </h3>
              <button
                className="fs-link"
                type="button"
                onClick={() => onEdit(question.id)}
              >
                {ar ? 'عدّل في البناء' : 'Edit in Build'}
              </button>
              {editable && onChange ? (
                <button
                  className="fs-link text-destructive"
                  type="button"
                  onClick={() =>
                    onChange(
                      patchQuestion(form, question.id, (q) => ({
                        ...q,
                        when: undefined,
                      })),
                    )
                  }
                >
                  <Trash2 size={14} aria-hidden />
                  {ar ? 'احذف الشرط' : 'Remove'}
                </button>
              ) : null}
            </div>
            <p className="tfs-logic-summary">
              {summarizeRule(question.when, {
                all: m['s93.fr.summaryAll'],
                any: m['s93.fr.summaryAny'],
                question: title,
                operator: (op) =>
                  ({
                    equals: m['forms.staffConditionEquals'],
                    notEquals: m['forms.staffConditionNotEquals'],
                    contains: m['forms.staffConditionContains'],
                    isAnswered: m['forms.staffConditionIsAnswered'],
                  })[op],
                value: (condition) => {
                  if (condition.operator === 'isAnswered') return '';
                  const source = byId.get(condition.questionId);
                  const option =
                    source?.optionLabels?.[
                      source.choices?.indexOf(String(condition.value)) ?? -1
                    ];
                  if (option) return localized(option, locale);
                  if (typeof condition.value === 'boolean')
                    return condition.value
                      ? m['s93.fm.valueTrue']
                      : m['s93.fm.valueFalse'];
                  return conditionValueText(condition);
                },
              })}
            </p>
            {editable &&
            onChange &&
            (candidates.length > 0 || cardIssues.length > 0) ? (
              <div className="tfs-logic-builder-wrap">
                <RuleGroupBuilder
                  locale={locale}
                  form={form}
                  question={question}
                  rule={question.when}
                  candidates={candidates}
                  onChange={(nextRule) =>
                    onChange(
                      patchQuestion(form, question.id, (q) => ({
                        ...q,
                        when: nextRule,
                      })),
                    )
                  }
                />
              </div>
            ) : null}
            {dependents.length > 0 && (
              <small>
                {ar ? 'أسئلة بتعتمد على السؤال ده' : 'Dependent questions'} ·{' '}
                {dependents.map(({ id }) => title(id)).join(ar ? '، ' : ', ')}
              </small>
            )}
          </article>
        );
      })}
    </section>
  );
}

export function StudioVersions({
  form,
  locale,
  result,
  readVersions,
  onBuild,
}: {
  form: StaffFormDraft;
  locale: Locale;
  result?: StudioVersionHistory;
  readVersions?: StudioVersionReader;
  onBuild: () => void;
}) {
  const m = getMessages(locale);
  const ar = locale === 'ar';
  const [view, setView] = useState<StaffFormDraft | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const rows = result?.status === 'ok' ? result.versions : [];
  const latest = rows[0]?.number;
  const live =
    form.status !== 'retired'
      ? rows.find(({ status }) => status === 'published')?.number
      : undefined;

  function inspect(number: number) {
    if (!readVersions || pending !== null) return;
    setPending(number);
    setError(false);
    void readVersions(form.id, number)
      .then((response) => {
        if (response.status === 'ok' && response.snapshot)
          setView(response.snapshot);
        else setError(true);
      })
      .catch(() => setError(true))
      .finally(() => setPending(null));
  }

  return (
    <section className="fs-view-padded fs-metadata-view">
      <h2>{ar ? 'النسخ' : 'Versions'}</h2>
      {error && (
        <p className="fs-banner" role="alert">
          {ar ? 'تعذّر تحميل النسخة.' : 'Could not load this version.'}
        </p>
      )}
      <div className="fs-block">
        {rows.length ? (
          rows.map((row) => (
            <div className="fs-rule-line fs-version-row" key={row.number}>
              <strong>
                <bdi>v{row.number}</bdi>
              </strong>
              <span className="fs-badge" data-status={row.status}>
                {m[`forms.staffStatus.${row.status}`]}
              </span>
              {row.number === live && (
                <span>{ar ? 'النسخة المباشرة' : 'Live version'}</span>
              )}
              <time dateTime={row.publishedAt ?? row.createdAt}>
                {new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', {
                  dateStyle: 'medium',
                  timeZone: 'Africa/Cairo',
                }).format(new Date(row.publishedAt ?? row.createdAt))}
              </time>
              {row.number === latest ? (
                <button type="button" className="fs-link" onClick={onBuild}>
                  {row.status === 'draft'
                    ? ar
                      ? 'كمّل التعديل'
                      : 'Continue editing'
                    : ar
                      ? 'اعرض الاستمارة'
                      : 'View form'}
                </button>
              ) : (
                row.status === 'published' && (
                  <button
                    type="button"
                    className="fs-link"
                    disabled={pending !== null || !readVersions}
                    onClick={() => inspect(row.number)}
                  >
                    {ar ? 'اعرض النسخة' : 'View version'}
                  </button>
                )
              )}
            </div>
          ))
        ) : (
          <div className="fs-rule-line">
            <strong>
              {form.status === 'published' && form.revision > 0 ? (
                <bdi>v{form.revision}</bdi>
              ) : (
                m[`forms.staffStatus.${form.status}`]
              )}
            </strong>
            <span>{localized(form.title, locale)}</span>
            <button type="button" className="fs-link" onClick={onBuild}>
              {ar ? 'اعرض الاستمارة' : 'View form'}
            </button>
          </div>
        )}
      </div>
      {rows.length === 0 && (
        <p>
          {ar
            ? 'سجل النسخ السابقة غير متاح حاليًا.'
            : 'Earlier version history is currently unavailable.'}
        </p>
      )}
      <ResponsiveDialog
        open={view !== null}
        onOpenChange={(open) => {
          if (!open) setView(null);
        }}
        title={
          view
            ? `${localized(view.title, locale)} · v${view.revision}`
            : ar
              ? 'نسخة منشورة'
              : 'Published version'
        }
        closeLabel={m['auth.close']}
      >
        {view?.sections.map((section) => (
          <section className="fs-version-row" key={section.id}>
            <h3>
              <bdi>{localized(section.title, locale)}</bdi>
            </h3>
            {view.questions
              .filter(({ sectionId }) => sectionId === section.id)
              .map((question) => (
                <p key={question.id}>
                  <bdi>{localized(question.label, locale)}</bdi>
                </p>
              ))}
          </section>
        ))}
      </ResponsiveDialog>
    </section>
  );
}
