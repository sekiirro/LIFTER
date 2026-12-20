'use client';

import { Fragment, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import type {
  FormsDraftSendingRule,
  FormsSendingRulesResult,
  FormsSendingPolicy,
  ApprovedClientOption,
} from '../../../lib/forms/sending-rules-reader';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import {
  CLIENT_PREVIEW_COUNT,
  readPolicyTiming,
  resolveAudienceClients,
} from '../../../lib/forms/sending-rules-view';
import { getMessages } from '../../../lib/i18n';
import {
  deliveryAudiences,
  deliveryTriggers,
  projectedCairoDates,
  validDeliveryTiming,
  type DeliveryRuleInput,
} from '../../../lib/forms/studio-delivery';
import type {
  CheckinConfigurationResult,
  CheckinConfigureStatus,
} from '../../../lib/progress-coaching/checkins/configuration-types';
import { AlertDialog } from '../../ui/AlertDialog';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { localized } from './form-labels';

export type DeliveryActions = {
  configureDelivery?: (
    input: DeliveryRuleInput,
  ) => Promise<'configured' | 'invalid' | 'unavailable'>;
  removeDelivery?: (
    formId: string,
    scope?: 'all' | 'draft_only',
  ) => Promise<
    'deleted' | 'deactivated' | 'not_found' | 'invalid' | 'unavailable'
  >;
  readWeekly?: () => Promise<CheckinConfigurationResult>;
  configureWeekly?: (input: {
    workspaceId: string;
    formId: string;
    versionNumber: number;
  }) => Promise<{ status: CheckinConfigureStatus }>;
};

const audienceLabels = {
  all_active_clients: ['All active clients', 'كل العملاء النشطين'],
  new_clients: ['New clients', 'العملاء الجدد'],
  specific_clients: ['Specific clients', 'عملاء محددين'],
};
const triggerLabels = {
  manual: ['Manually', 'يدوي'],
  joining: ['When they join', 'عند الانضمام'],
  onboarding: ['During onboarding', 'أثناء خطوات البداية'],
  renewal: ['On renewal', 'عند التجديد'],
  recurring: ['On a recurring schedule', 'بشكل متكرر'],
};

/** Chosen client names, recurrence, stop conditions and last change of one saved rule. */
function PolicyDetails({
  policy,
  locale,
  approved,
}: {
  policy: FormsSendingPolicy;
  locale: Locale;
  approved: readonly { id: string; name: string }[];
}) {
  const m = getMessages(locale);
  const dateLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const { recurrence } = readPolicyTiming(policy);
  const clients = resolveAudienceClients(policy, approved);
  const names = (list: typeof clients) =>
    list.map((client, index) => (
      <Fragment key={client.id}>
        {index > 0 ? (locale === 'ar' ? '، ' : ', ') : null}
        <bdi>{client.name ?? m['s93.fr.unknownClient']}</bdi>
      </Fragment>
    ));
  const rest = clients.slice(CLIENT_PREVIEW_COUNT);
  return (
    <>
      {clients.length > 0 && (
        <p data-rule-clients="">
          {names(clients.slice(0, CLIENT_PREVIEW_COUNT))}
        </p>
      )}
      {rest.length > 0 && (
        <details>
          <summary className="fs-link">
            {m['s93.fr.moreClients'].replace('{n}', String(rest.length))}
          </summary>
          <p>{names(rest)}</p>
        </details>
      )}
      {recurrence && (
        <p>
          {(recurrence.intervalDays === 1
            ? m['s93.fr.recurrenceValueOne']
            : m['s93.fr.recurrenceValue']
          )
            .replace('{n}', String(recurrence.intervalDays))
            .replace(
              '{date}',
              new Intl.DateTimeFormat(dateLocale, {
                dateStyle: 'medium',
                timeZone: 'UTC',
              }).format(new Date(`${recurrence.startsOn}T00:00:00Z`)),
            )}
        </p>
      )}
      <small>
        {m['s93.fr.stops']}: {m['s93.fr.stopsValue']} · {m['s93.fr.updated']}:{' '}
        {new Intl.DateTimeFormat(dateLocale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Africa/Cairo',
        }).format(new Date(policy.updatedAt))}
      </small>
    </>
  );
}

function draftToPolicyView(rule: FormsDraftSendingRule): FormsSendingPolicy {
  return {
    formId: rule.formId,
    versionNumber: rule.draftRevision,
    audienceKind: rule.audienceKind,
    specificClientIds: rule.specificClientIds,
    triggerKind: rule.triggerKind,
    timing: rule.timing,
    stopConditions: rule.stopConditions,
    configuredAt: rule.configuredAt,
    updatedAt: rule.updatedAt,
  };
}

export function StudioDelivery({
  locale,
  forms,
  selectedId,
  defaultId,
  policies,
  weekly,
  workspaceId,
  actions,
  refresh,
}: {
  locale: Locale;
  forms: readonly StaffFormDraft[];
  selectedId?: string;
  defaultId: string | null;
  policies?: FormsSendingRulesResult;
  weekly?: CheckinConfigurationResult;
  workspaceId: string;
  actions: DeliveryActions;
  refresh: () => Promise<void>;
}) {
  const ar = locale === 'ar';
  const m = getMessages(locale);
  const [editor, setEditor] = useState<StaffFormDraft | null>(null);
  const [removing, setRemoving] = useState<{
    form: StaffFormDraft;
    scope: 'all' | 'draft_only';
  } | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeNotice, setRemoveNotice] = useState<string>('');
  const [chooseRule, setChooseRule] = useState(false);
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [weeklyChoice, setWeeklyChoice] = useState('');
  const [weeklyPending, setWeeklyPending] = useState(false);
  const [weeklyError, setWeeklyError] = useState('');
  const rules = policies?.status === 'ok' ? policies.rules : undefined;
  // A kind this editor cannot write (e.g. weekly_checkin) is still named, never left blank.
  const kind = (
    labels: Record<string, string[]>,
    prefix: string,
    token: string,
  ) =>
    labels[token]?.[ar ? 1 : 0] ??
    (m as Record<string, string>)[`${prefix}.${token}`] ??
    (m as Record<string, string>)[`${prefix}.unknown`];
  const audience = (token: string) =>
    kind(audienceLabels, 's93.fr.audience', token);
  const trigger = (token: string) =>
    kind(triggerLabels, 's93.fr.trigger', token);
  const answerTime = (days: number) => {
    if (!ar) return `${days} ${days === 1 ? 'day' : 'days'} to answer`;
    if (days === 1) return 'يوم واحد للإجابة';
    if (days === 2) return 'يومين للإجابة';
    return `${days} ${days <= 10 ? 'أيام' : 'يوم'} للإجابة`;
  };
  const visibleForms = forms.filter(
    ({ id }) => !selectedId || id === selectedId,
  );
  const publishedRuleFor = (id: string) =>
    rules?.policies.find(({ formId }) => formId === id);
  const draftRuleFor = (id: string) =>
    rules?.draftRules?.find(({ formId }) => formId === id);
  const ruleFor = (id: string) => {
    const form = forms.find((item) => item.id === id);
    const dr = draftRuleFor(id);
    if (form?.status === 'draft' && dr) return draftToPolicyView(dr);
    return publishedRuleFor(id) ?? (dr ? draftToPolicyView(dr) : undefined);
  };
  const currentWeekly = weekly?.status === 'ok' ? weekly.current : null;
  const weeklyName =
    currentWeekly && forms.find(({ id }) => id === currentWeekly.formId);
  const canEdit = (form: StaffFormDraft) =>
    Boolean(
      rules &&
      actions.configureDelivery &&
      weekly?.status === 'ok' &&
      currentWeekly?.formId !== form.id &&
      form.status !== 'retired',
    );
  const eligible = visibleForms.filter(canEdit);
  const add = () => {
    const candidates = eligible.filter(({ id }) => !ruleFor(id));
    if (candidates.length === 1) setEditor(candidates[0]!);
    else setChooseRule(true);
  };
  return (
    <section className="fs-delivery fs-view-padded fs-metadata-view">
      <header className="fs-block-header">
        <h2>{ar ? 'قواعد الإرسال' : 'Delivery rules'}</h2>
        <button
          type="button"
          className="fs-button fs-primary"
          disabled={!eligible.some(({ id }) => !ruleFor(id))}
          onClick={add}
        >
          <Plus size={16} />
          {ar ? 'أضف قاعدة' : 'Add rule'}
        </button>
      </header>
      {removeNotice ? (
        <div className="fs-banner" role="status">
          <strong>{removeNotice}</strong>
        </div>
      ) : null}
      {rules ? (
        <div className="fs-banner">
          <strong>
            {rules.schedulerActive
              ? ar
                ? 'الإرسال التلقائي شغّال'
                : 'Automatic sending is on'
              : ar
                ? 'الإرسال التلقائي متوقف'
                : 'Automatic sending is off'}
          </strong>
          {!rules.schedulerActive && (
            <p>
              {ar
                ? 'القواعد المحفوظة لسه مش بتبعت تلقائي. مفيش مجدول خلفية مفعّل لإرسال الاستمارات حالياً — القواعد المراجعة هتستنى النشر وجدولة الإرسال.'
                : 'Saved rules are not sending automatically. No intake delivery background scheduler is currently active; rules on drafts apply on publish.'}
            </p>
          )}
          {(rules.lastDeliveryRunAt ||
            rules.alertsSchedulerActive !== undefined) && (
            <div className="tfs-banner-meta">
              {rules.lastDeliveryRunAt ? (
                <small>
                  {ar ? 'آخر تشغيل لمجدول الإرسال' : 'Last delivery run'}:{' '}
                  {new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Africa/Cairo',
                  }).format(new Date(rules.lastDeliveryRunAt))}
                  {rules.lastDeliveryRunStatus === 'partial_error'
                    ? ar
                      ? ' · تم رصد أخطاء جزئية'
                      : ' · partial error'
                    : ''}
                </small>
              ) : null}
              {rules.alertsSchedulerActive !== undefined ? (
                <small>
                  {ar
                    ? `مراقبة التنبيهات المتأخرة: ${rules.alertsSchedulerActive ? 'شغّالة' : 'متوقفة'} (منفصلة عن الإرسال)`
                    : `Late-submission alert monitor: ${rules.alertsSchedulerActive ? 'On' : 'Off'} (separate from form delivery)`}
                </small>
              ) : null}
            </div>
          )}
        </div>
      ) : (
        <div className="fs-banner" role={policies ? 'alert' : 'status'}>
          {policies
            ? ar
              ? 'قواعد الإرسال غير متاحة.'
              : 'Delivery rules are unavailable.'
            : ar
              ? 'جاري التحميل…'
              : 'Loading delivery rules…'}
          {policies && (
            <button
              type="button"
              className="fs-link"
              onClick={() => void refresh()}
            >
              {m['states.retry']}
            </button>
          )}
        </div>
      )}
      {(!selectedId || currentWeekly?.formId === selectedId) && (
        <article className="fs-block">
          <div className="fs-block-header">
            <CalendarClock size={18} />
            <h3>{ar ? 'المتابعة الأسبوعية' : 'Weekly check-in'}</h3>
            <button
              className="fs-link"
              type="button"
              disabled={weekly?.status !== 'ok' || !actions.configureWeekly}
              onClick={() => {
                setWeeklyChoice('');
                setWeeklyError('');
                setWeeklyOpen(true);
              }}
            >
              {ar ? 'غيّر الاستمارة' : 'Change form'}
            </button>
          </div>
          <p>
            {weeklyName && currentWeekly ? (
              <>
                <bdi>{localized(weeklyName.title, locale)}</bdi> ·{' '}
                <bdi>v{currentWeekly.versionNumber}</bdi>
              </>
            ) : weekly?.status === 'ok' ? (
              ar ? (
                'مفيش استمارة محددة.'
              ) : (
                'No form configured.'
              )
            ) : ar ? (
              'الإعداد غير متاح حاليًا.'
            ) : (
              'Configuration is currently unavailable.'
            )}
          </p>
          <small>
            {ar ? 'كل 7 أيام من غير تجميد.' : 'Every 7 non-frozen days.'}
          </small>
        </article>
      )}
      {visibleForms
        .filter(({ id }) => id !== currentWeekly?.formId)
        .map((form) => {
          const publishedRule = publishedRuleFor(form.id);
          const draftRule = draftRuleFor(form.id);
          const rule =
            form.status === 'draft' && draftRule
              ? draftToPolicyView(draftRule)
              : (publishedRule ??
                (draftRule ? draftToPolicyView(draftRule) : undefined));
          const isDraftRule = Boolean(
            draftRule && (form.status === 'draft' || !publishedRule),
          );
          const wasDeactivated = Boolean(
            !rule && rules?.deactivatedFormIds?.includes(form.id),
          );
          return (
            <article className="fs-block" key={form.id}>
              <div className="fs-block-header">
                <h3>
                  <bdi>{localized(form.title, locale)}</bdi>
                </h3>
                {isDraftRule ? (
                  <span className="tfs-badge" data-tone="warn">
                    {ar
                      ? 'قاعدة مسودة — تطبق عند النشر'
                      : 'Draft rule · applies on publish'}
                  </span>
                ) : wasDeactivated ? (
                  <span className="tfs-badge">
                    {ar
                      ? 'متوقفة (السجل محفوظ)'
                      : 'Deactivated · history preserved'}
                  </span>
                ) : null}
                <button
                  type="button"
                  className="fs-link"
                  disabled={!canEdit(form)}
                  onClick={() => setEditor(form)}
                >
                  {rule
                    ? ar
                      ? 'عدّل القاعدة'
                      : 'Edit rule'
                    : ar
                      ? 'إعداد الإرسال'
                      : 'Set up delivery'}
                </button>
                {rule && actions.removeDelivery && rules ? (
                  <button
                    type="button"
                    className="fs-link text-destructive"
                    disabled={removeBusy}
                    aria-label={
                      ar ? 'احذف قاعدة الإرسال' : 'Remove delivery rule'
                    }
                    onClick={() =>
                      setRemoving({
                        form,
                        scope:
                          draftRule && publishedRule ? 'draft_only' : 'all',
                      })
                    }
                  >
                    <Trash2 size={14} aria-hidden />
                    {ar ? 'احذف' : 'Remove'}
                  </button>
                ) : null}
              </div>
              {rule ? (
                <>
                  <p>
                    <bdi>v{rule.versionNumber}</bdi> ·{' '}
                    {audience(rule.audienceKind)} · {trigger(rule.triggerKind)}{' '}
                    · {answerTime(readPolicyTiming(rule).deadlineDays)}
                  </p>
                  <PolicyDetails
                    policy={rule}
                    locale={locale}
                    approved={rules?.approvedClients ?? []}
                  />
                  {isDraftRule ? (
                    <small className="block">
                      {ar
                        ? 'متاحة للتعديل في المسودة فقط؛ الإرسال الفعلي والتفعيل مرتبط بالنشر.'
                        : 'Saved on this draft only — assignment delivery stays restricted until this version is published.'}
                    </small>
                  ) : null}
                  {form.status === 'published' &&
                    form.revision !== rule.versionNumber && (
                      <small className="block">
                        {ar
                          ? 'القاعدة بتستخدم نسخة أقدم.'
                          : 'The rule is pinned to an earlier version.'}
                      </small>
                    )}
                </>
              ) : (
                <p>
                  {rules
                    ? ar
                      ? 'مفيش قاعدة إرسال.'
                      : 'No delivery rule.'
                    : ar
                      ? 'حالة القاعدة غير متاحة.'
                      : 'Rule status unavailable.'}
                </p>
              )}
            </article>
          );
        })}
      {/* Saved rules whose form is not in the list (or the list failed to load) stay visible. */}
      {!selectedId &&
        rules?.policies
          .filter(
            ({ formId }) =>
              formId !== currentWeekly?.formId &&
              !forms.some(({ id }) => id === formId),
          )
          .map((rule) => (
            <article
              className="fs-block"
              key={`${rule.formId}:${rule.versionNumber}`}
              data-orphan-rule={rule.formId}
            >
              <div className="fs-block-header">
                <h3>
                  {m['s93.fr.unknownForm'].replace(
                    '{id}',
                    rule.formId.slice(0, 8),
                  )}
                </h3>
              </div>
              <p>
                <bdi>v{rule.versionNumber}</bdi> · {audience(rule.audienceKind)}{' '}
                · {trigger(rule.triggerKind)} ·{' '}
                {answerTime(readPolicyTiming(rule).deadlineDays)}
              </p>
              <PolicyDetails
                policy={rule}
                locale={locale}
                approved={rules.approvedClients}
              />
            </article>
          ))}
      <ResponsiveDialog
        open={chooseRule}
        onOpenChange={setChooseRule}
        title={ar ? 'أضف قاعدة' : 'Add rule'}
        closeLabel={ar ? 'إغلاق' : 'Close'}
      >
        <div className="fs-rule-editor">
          {eligible
            .filter(({ id }) => !ruleFor(id))
            .map((form) => (
              <button
                type="button"
                className="fs-button"
                key={form.id}
                onClick={() => {
                  setChooseRule(false);
                  setEditor(form);
                }}
              >
                {localized(form.title, locale)}
              </button>
            ))}
        </div>
      </ResponsiveDialog>
      <ResponsiveDialog
        open={Boolean(editor)}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
        title={ar ? 'قاعدة الإرسال' : 'Delivery rule'}
        closeLabel={ar ? 'إغلاق' : 'Close'}
        mobileBottom
        className="fs-drawer fs-delivery-dialog"
      >
        {editor && (
          <DeliveryEditor
            key={`${editor.id}:${editor.status}:${editor.revision}`}
            form={editor}
            locale={locale}
            rule={ruleFor(editor.id)}
            approved={rules?.approvedClients ?? []}
            onboarding={editor.id === defaultId}
            scheduler={rules?.schedulerActive}
            save={actions.configureDelivery}
            onCancel={() => setEditor(null)}
            onSaved={() => {
              setEditor(null);
              setRemoveNotice('');
              void refresh();
            }}
          />
        )}
      </ResponsiveDialog>
      {removing ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open && !removeBusy) setRemoving(null);
          }}
          title={
            removing.scope === 'draft_only'
              ? ar
                ? 'إلغاء تعديل قاعدة المسودة؟'
                : 'Discard draft rule change?'
              : ar
                ? 'حذف قاعدة الإرسال؟'
                : 'Remove delivery rule?'
          }
          description={
            removing.scope === 'draft_only'
              ? ar
                ? 'هيمسح قاعدة المسودة ويرجع للقاعدة المنشورة الحالية من غير ما يأثر على العملاء.'
                : 'Deletes the pending draft rule and keeps the currently published rule unchanged.'
              : ar
                ? 'لو مفيش مهام مرسلة على القاعدة هتتمسح نهائياً؛ ولو ليها سجل إرسال تاريخي هتتوقف بأمان مع حفظ السجل.'
                : 'Unused rules are deleted immediately. Rules with historical assignments are safely deactivated while preserving assignment audit history.'
          }
          confirmLabel={
            removing.scope === 'draft_only'
              ? ar
                ? 'امسح التعديل'
                : 'Discard'
              : ar
                ? 'احذف القاعدة'
                : 'Remove rule'
          }
          cancelLabel={ar ? 'إلغاء' : 'Cancel'}
          onConfirm={() => {
            if (!actions.removeDelivery || removeBusy) return;
            setRemoveBusy(true);
            void actions
              .removeDelivery(removing.form.id, removing.scope)
              .then((status) => {
                if (status === 'deleted') {
                  setRemoveNotice(
                    ar ? 'تم مسح قاعدة الإرسال.' : 'Delivery rule deleted.',
                  );
                } else if (status === 'deactivated') {
                  setRemoveNotice(
                    ar
                      ? 'تم إيقاف القاعدة مع الحفاظ على سجل المهام التاريخية.'
                      : 'Delivery rule deactivated — historical assignments preserved.',
                  );
                }
                setRemoving(null);
                return refresh();
              })
              .finally(() => setRemoveBusy(false));
          }}
        />
      ) : null}
      <ResponsiveDialog
        open={weeklyOpen}
        onOpenChange={setWeeklyOpen}
        title={
          ar ? 'غيّر استمارة المتابعة الأسبوعية' : 'Change weekly check-in form'
        }
        closeLabel={ar ? 'إغلاق' : 'Close'}
        mobileBottom
      >
        {weekly?.status === 'ok' && (
          <form
            className="fs-rule-editor"
            onSubmit={(event) => {
              event.preventDefault();
              const choice = weekly.forms.find(
                ({ formId, valid }) => formId === weeklyChoice && valid,
              );
              if (!choice || !actions.configureWeekly || weeklyPending) return;
              setWeeklyPending(true);
              setWeeklyError('');
              void actions
                .configureWeekly({
                  workspaceId,
                  formId: choice.formId,
                  versionNumber: choice.versionNumber,
                })
                .then((result) => {
                  if (result.status !== 'configured')
                    throw new Error('Configuration failed');
                  setWeeklyOpen(false);
                  return refresh();
                })
                .catch(() =>
                  setWeeklyError(
                    ar
                      ? 'مقدرناش نغيّر الاستمارة. جرّب تاني.'
                      : 'The weekly form could not be changed. Try again.',
                  ),
                )
                .finally(() => setWeeklyPending(false));
            }}
          >
            {weekly.forms.map((form) => (
              <label key={`${form.formId}:${form.versionNumber}`}>
                <input
                  type="radio"
                  name="weekly"
                  value={form.formId}
                  checked={weeklyChoice === form.formId}
                  disabled={!form.valid || Boolean(ruleFor(form.formId))}
                  onChange={() => setWeeklyChoice(form.formId)}
                />
                <bdi>
                  {form.title ? localized(form.title, locale) : form.name} · v
                  {form.versionNumber}
                </bdi>
                {!form.valid && (
                  <small>
                    {ar
                      ? 'ناقص أسئلة الالتزام المطلوبة.'
                      : 'Required adherence questions are missing.'}
                  </small>
                )}
                {ruleFor(form.formId) && (
                  <small>
                    {ar
                      ? 'الاستمارة مرتبطة بقاعدة إرسال.'
                      : 'This form has an intake delivery rule.'}
                  </small>
                )}
              </label>
            ))}
            {weeklyError && <p role="alert">{weeklyError}</p>}
            <button
              type="submit"
              className="fs-button fs-primary"
              disabled={!weeklyChoice || weeklyPending}
            >
              {ar ? 'احفظ' : 'Save'}
            </button>
          </form>
        )}
      </ResponsiveDialog>
    </section>
  );
}

function DeliveryEditor({
  form,
  locale,
  rule,
  approved,
  onboarding,
  scheduler,
  save,
  onCancel,
  onSaved,
}: {
  form: StaffFormDraft;
  locale: Locale;
  rule?: FormsSendingPolicy;
  approved: ApprovedClientOption[];
  onboarding: boolean;
  scheduler?: boolean;
  save: DeliveryActions['configureDelivery'];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const ar = locale === 'ar';
  const timing = rule && readPolicyTiming(rule);
  const [draft, setDraft] = useState<DeliveryRuleInput>({
    formId: form.id,
    versionNumber: rule?.versionNumber ?? form.revision,
    audience: onboarding
      ? 'new_clients'
      : (rule?.audienceKind ?? 'all_active_clients'),
    trigger: onboarding ? 'onboarding' : (rule?.triggerKind ?? 'manual'),
    clientIds: onboarding ? [] : (rule?.specificClientIds ?? []),
    deadlineDays: onboarding ? 3 : (timing?.deadlineDays ?? 3),
    intervalDays: timing?.recurrence?.intervalDays ?? 7,
    startsOn: timing?.recurrence?.startsOn ?? '',
  });
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState('');
  const validAudience =
    draft.audience !== 'specific_clients' || draft.clientIds.length > 0;
  const validTiming = validDeliveryTiming(draft);
  const patch = (value: Partial<DeliveryRuleInput>) =>
    setDraft((current) => ({ ...current, ...value }));
  const dates =
    draft.trigger === 'recurring'
      ? projectedCairoDates(draft.startsOn, draft.intervalDays)
      : [];
  return (
    <form
      className="fs-rule-editor"
      dir={ar ? 'rtl' : 'ltr'}
      onSubmit={(event) => {
        event.preventDefault();
        setAttempted(true);
        if (!validAudience || !validTiming || !save || submitting) return;
        setSubmitting(true);
        setError('');
        void save(draft)
          .then((result) => {
            if (result !== 'configured') throw new Error('Save failed');
            onSaved();
          })
          .catch(() =>
            setError(
              ar
                ? 'مقدرناش نحفظ القاعدة. اختياراتك لسه موجودة.'
                : 'The rule could not be saved. Your choices are still here.',
            ),
          )
          .finally(() => setSubmitting(false));
      }}
    >
      {scheduler === false && (
        <p className="fs-banner">
          {ar
            ? 'القاعدة ممكن تتحفظ، والإرسال التلقائي متوقف.'
            : 'You can save this rule while automatic sending is off.'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <fieldset>
        <legend>{ar ? 'نسخة الاستمارة' : 'Form version'}</legend>
        <p>
          <bdi>{localized(form.title, locale)}</bdi> ·{' '}
          <bdi>v{draft.versionNumber}</bdi>
        </p>
        {form.status === 'published' &&
          draft.versionNumber !== form.revision && (
            <button
              type="button"
              className="fs-link"
              onClick={() => patch({ versionNumber: form.revision })}
            >
              {ar ? 'استخدم النسخة الحالية' : 'Use current version'}
            </button>
          )}
      </fieldset>
      <fieldset>
        <legend>{ar ? 'مين هيستلمه؟' : 'Who receives it?'}</legend>
        {deliveryAudiences.map((audience) => (
          <label key={audience}>
            <input
              type="radio"
              name="audience"
              checked={draft.audience === audience}
              disabled={onboarding}
              onChange={() =>
                patch({
                  audience,
                  clientIds:
                    audience === 'specific_clients'
                      ? (rule?.specificClientIds ?? [])
                      : [],
                })
              }
            />
            {audienceLabels[audience][ar ? 1 : 0]}
          </label>
        ))}
        {draft.audience === 'specific_clients' && (
          <>
            <div className="fs-actions">
              {draft.clientIds.map((id) => (
                <button
                  className="fs-button"
                  type="button"
                  key={id}
                  onClick={() =>
                    patch({
                      clientIds: draft.clientIds.filter(
                        (clientId) => clientId !== id,
                      ),
                    })
                  }
                >
                  {approved.find((client) => client.id === id)?.name ??
                    (ar ? 'عميل غير متاح' : 'Unavailable client')}{' '}
                  ×
                </button>
              ))}
            </div>
            <label>
              {ar ? 'ابحث عن عميل' : 'Search clients'}
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className="fs-client-picker">
              {approved
                .filter(({ name }) =>
                  name
                    .toLocaleLowerCase(locale)
                    .includes(search.trim().toLocaleLowerCase(locale)),
                )
                .map(({ id, name }) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      checked={draft.clientIds.includes(id)}
                      onChange={(event) =>
                        patch({
                          clientIds: event.target.checked
                            ? [...draft.clientIds, id]
                            : draft.clientIds.filter((value) => value !== id),
                        })
                      }
                    />
                    <bdi>{name}</bdi>
                  </label>
                ))}
            </div>
            {attempted && !validAudience && (
              <p role="alert">
                {ar
                  ? 'اختار عميل واحد على الأقل.'
                  : 'Select at least one client.'}
              </p>
            )}
          </>
        )}
      </fieldset>
      <fieldset>
        <legend>{ar ? 'إمتى يتبعت؟' : 'When is it sent?'}</legend>
        {deliveryTriggers.map((trigger) => (
          <label key={trigger}>
            <input
              type="radio"
              name="trigger"
              checked={draft.trigger === trigger}
              disabled={onboarding}
              onChange={() => patch({ trigger })}
            />
            {triggerLabels[trigger][ar ? 1 : 0]}
          </label>
        ))}
        {draft.trigger === 'recurring' && (
          <>
            <label>
              {ar ? 'كل كام يوم' : 'Every N days'}
              <input
                type="number"
                min="1"
                max="365"
                value={draft.intervalDays || ''}
                onChange={(event) =>
                  patch({ intervalDays: Number(event.target.value) })
                }
              />
            </label>
            <label>
              {ar ? 'بداية التكرار' : 'Start date'}
              <input
                type="date"
                value={draft.startsOn}
                onChange={(event) => patch({ startsOn: event.target.value })}
              />
            </label>
            <small>
              {ar
                ? 'التواريخ المحسوبة بتوقيت القاهرة'
                : 'Calculated dates, Cairo time'}{' '}
              · <bdi>{dates.join(' · ') || '—'}</bdi>
            </small>
          </>
        )}
      </fieldset>
      {draft.trigger === 'recurring' && (
        <fieldset disabled>
          <legend>{ar ? 'يوم ووقت ثابت' : 'Weekday and time'}</legend>
          <p>
            {ar
              ? 'الجدولة بيوم ووقت ثابت لسه مش متاحة.'
              : 'Weekday and time scheduling is currently unavailable.'}
          </p>
        </fieldset>
      )}
      <fieldset>
        <legend>{ar ? 'وقت الإجابة' : 'Time to answer'}</legend>
        <label>
          {ar ? 'عدد الأيام' : 'Days'}
          <input
            type="number"
            min="1"
            max="14"
            disabled={onboarding}
            value={draft.deadlineDays || ''}
            onChange={(event) =>
              patch({ deadlineDays: Number(event.target.value) })
            }
          />
        </label>
        {attempted && !validTiming && (
          <p role="alert">
            {ar
              ? 'راجع فترة التكرار وتاريخ البداية ووقت الإجابة.'
              : 'Check the recurrence, start date and answer deadline.'}
          </p>
        )}
      </fieldset>
      <fieldset>
        <legend>{ar ? 'الإرسال بيتوقف لمين؟' : 'Stops sending for'}</legend>
        <label>
          <input type="checkbox" checked disabled />
          {ar ? 'العملاء المجمّدين' : 'Frozen clients'}
        </label>
        <label>
          <input type="checkbox" checked disabled />
          {ar ? 'العملاء غير النشطين' : 'Inactive clients'}
        </label>
      </fieldset>
      <p className="fs-banner">
        {audienceLabels[draft.audience][ar ? 1 : 0]} ·{' '}
        {triggerLabels[draft.trigger][ar ? 1 : 0]} ·{' '}
        <bdi>v{draft.versionNumber}</bdi> · {draft.deadlineDays}{' '}
        {ar ? 'يوم للإجابة' : 'days to answer'}
      </p>
      <div className="fs-actions">
        <button type="button" className="fs-button" onClick={onCancel}>
          {ar ? 'إلغاء' : 'Cancel'}
        </button>
        <button
          type="submit"
          className="fs-button fs-primary"
          disabled={submitting || !save}
        >
          {ar ? 'احفظ القاعدة' : 'Save rule'}
        </button>
      </div>
    </form>
  );
}
