'use client';

import { useState, useTransition } from 'react';
import { Select } from '../ui/Select';
import { Button } from '../ds/Button';
import type { Tone } from '../ds/StatusPill';
import type {
  IntakeFormOption,
  IntakeSelectionStatus,
} from '../../lib/forms/intake-selection';

export type IntakeSelectionCopy = {
  title: string;
  hint: string;
  label: string;
  placeholder: string;
  close: string;
  submit: string;
  pending: string;
  noForms: string;
  /** Published forms exist but none is on the current terms policy. */
  staleTerms: string;
  state: Record<'none' | IntakeSelectionStatus, string>;
};

const TONE: Record<'none' | IntakeSelectionStatus, Tone> = {
  none: 'gray',
  assigned: 'green',
  waiting_for_approval: 'blue',
  conflict: 'orange',
  not_found: 'red',
  unavailable: 'red',
};

/** Staff pick the intake form for an approved client (ARCH-003); never a default. */
export function IntakeSelection({
  workspaceId,
  clientId,
  forms,
  locale,
  copy,
  initialSelection = null,
  hasPublishedForms = false,
  select,
}: {
  /** True when the workspace has published forms even if none is assignable. */
  hasPublishedForms?: boolean;
  workspaceId: string;
  clientId: string;
  forms: readonly IntakeFormOption[];
  locale: 'en' | 'ar';
  copy: IntakeSelectionCopy;
  initialSelection?: {
    formId: string;
    versionNumber: number;
    state: IntakeSelectionStatus;
  } | null;
  select: (
    workspaceId: string,
    clientId: string,
    formId: string,
    versionNumber: number,
  ) => Promise<IntakeSelectionStatus>;
}) {
  const [formId, setFormId] = useState(initialSelection?.formId ?? '');
  const [state, setState] = useState<'none' | IntakeSelectionStatus>(
    initialSelection?.state ?? 'none',
  );
  const [busy, startTransition] = useTransition();
  const chosen = forms.find((form) => form.id === formId);

  const submit = () => {
    if (!chosen || busy) return;
    startTransition(async () => {
      try {
        setState(
          await select(workspaceId, clientId, chosen.id, chosen.revision),
        );
      } catch {
        setState('unavailable');
      }
    });
  };

  return (
    <div className="min-w-0 px-4 pt-5 md:px-6 lg:px-8">
      <section
        aria-labelledby="intake-sel-title"
        className="grid max-w-[40rem] gap-3 rounded-xl continuous bg-grouped-secondary p-4"
      >
        <div className="grid gap-1">
          <h3
            id="intake-sel-title"
            className="m-0 text-headline font-semibold text-label"
          >
            {copy.title}
          </h3>
          <p className="m-0 text-footnote text-secondary-label">{copy.hint}</p>
        </div>
        {forms.length === 0 ? (
          <p className="m-0 text-subheadline text-secondary-label">
            {hasPublishedForms ? copy.staleTerms : copy.noForms}
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[14rem] max-w-[24rem] flex-1">
              <Select
                label={copy.label}
                placeholder={copy.placeholder}
                closeLabel={copy.close}
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                data={forms.map((form) => ({
                  value: form.id,
                  label: form.title[locale] || form.title.en,
                }))}
                value={formId}
                onChange={(value) => {
                  setFormId(value);
                  setState('none');
                }}
                disabled={busy}
              />
            </div>
            <Button
              type="button"
              variant="filled"
              onClick={submit}
              disabled={!chosen || busy}
            >
              {busy ? copy.pending : copy.submit}
            </Button>
          </div>
        )}
        <p
          role="status"
          aria-live="polite"
          data-state={state}
          className="m-0 text-subheadline font-medium"
          style={{ color: `var(--sys-${TONE[state]}-text)` }}
        >
          {copy.state[state]}
        </p>
      </section>
    </div>
  );
}
