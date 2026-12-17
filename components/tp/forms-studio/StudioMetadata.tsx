'use client';

import { useState } from 'react';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import type {
  StudioVersionHistory,
  StudioVersionReader,
} from '../../../lib/forms/studio-versions';
import { GitBranch } from 'lucide-react';
import { getMessages } from '../../../lib/i18n';
import type { Locale } from '../../../lib/design/preferences';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import {
  conditionValueText,
  summarizeRule,
} from '../../../lib/forms/rule-tree';
import {
  flattenApplicability,
  type FormValidationIssue,
} from '../../../lib/forms/validation';
import { localized } from './form-labels';

export function StudioLogic({
  form,
  locale,
  issues,
  onEdit,
}: {
  form: StaffFormDraft;
  locale: Locale;
  issues: readonly FormValidationIssue[];
  onEdit: (id: string) => void;
}) {
  const m = getMessages(locale);
  const ar = locale === 'ar';
  const conditional = form.questions.filter(({ when }) => when);
  const byId = new Map(
    form.questions.map((question) => [question.id, question]),
  );
  const title = (id: string) => {
    const question = byId.get(id);
    return question
      ? localized(question.label, locale) || m['s93.fm.questionFallback']
      : ar
        ? 'سؤال غير موجود'
        : 'Missing question';
  };
  return (
    <section className="fs-view-padded fs-metadata-view">
      <h2>{ar ? 'خريطة المنطق' : 'Logic map'}</h2>
      {issues.length > 0 && (
        <div className="fs-block">
          <h3>{ar ? 'مشاكل الاستمارة' : 'Form issues'}</h3>
          {issues.map((issue, index) => (
            <div
              className="fs-rule-line"
              key={`${issue.code}:${issue.questionId}:${index}`}
            >
              <span>
                {ar ? 'راجع إعدادات السؤال' : issue.code.replaceAll('_', ' ')}
              </span>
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
          ))}
        </div>
      )}
      {conditional.length === 0 && (
        <div className="fs-block">
          <p>
            {ar
              ? 'مفيش أسئلة مرتبطة بشروط ظهور.'
              : 'This form has no conditional questions.'}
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
        return (
          <article className="fs-block" key={question.id}>
            <div className="fs-block-header">
              <GitBranch size={17} />
              <h3>
                <bdi>{title(question.id)}</bdi>
              </h3>
              <button
                className="fs-link"
                type="button"
                onClick={() => onEdit(question.id)}
              >
                {ar ? 'عدّل السؤال' : 'Edit question'}
              </button>
            </div>
            <p>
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
