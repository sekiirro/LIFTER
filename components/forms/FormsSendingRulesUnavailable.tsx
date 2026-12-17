'use client';

import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/States';

export function FormsSendingRulesUnavailable({
  locale,
  onOpenTemplates,
}: {
  locale: Locale;
  onOpenTemplates: () => void;
}) {
  const m = getMessages(locale);
  const properties = [
    {
      key: 'name',
      label: m['forms.sendingRules.propName'],
      detail: m['forms.sendingRules.propNameDetail'],
    },
    {
      key: 'questions',
      label: m['forms.sendingRules.propQuestions'],
      detail: m['forms.sendingRules.propQuestionsDetail'],
    },
    {
      key: 'trigger',
      label: m['forms.sendingRules.propTrigger'],
      detail: m['forms.sendingRules.propTriggerDetail'],
    },
    {
      key: 'delay',
      label: m['forms.sendingRules.propDelay'],
      detail: m['forms.sendingRules.propDelayDetail'],
    },
    {
      key: 'recurrence',
      label: m['forms.sendingRules.propRecurrence'],
      detail: m['forms.sendingRules.propRecurrenceDetail'],
    },
    {
      key: 'enabled',
      label: m['forms.sendingRules.propEnabled'],
      detail: m['forms.sendingRules.propEnabledDetail'],
    },
  ];

  return (
    <section
      aria-labelledby="sending-rules-unavailable-heading"
      className="space-y-6 rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] p-5 sm:p-6"
    >
      <EmptyState
        title={m['forms.sendingRules.title']}
        description={m['forms.sendingRules.description']}
      >
        <Button type="button" variant="secondary" onClick={onOpenTemplates}>
          {m['forms.sendingRules.backToTemplates']}
        </Button>
      </EmptyState>

      <div className="space-y-3 border-t border-[var(--color-border)] pt-5">
        <h2
          id="sending-rules-unavailable-heading"
          className="text-balance text-sm font-semibold text-[var(--color-text)]"
        >
          {m['forms.sendingRules.plannedPropertiesTitle']}
        </h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {properties.map((item) => (
            <div
              key={item.key}
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-3.5"
            >
              <dt className="text-sm font-medium text-[var(--color-text)]">
                {item.label}
              </dt>
              <dd className="text-pretty mt-1 text-xs leading-relaxed text-[var(--color-text-muted)]">
                {item.detail}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
