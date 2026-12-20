'use client';

import { useState, useTransition } from 'react';
import { CheckCircle2, Clock, AlertCircle, FileText } from 'lucide-react';
import { Select } from '../ui/Select';
import { Button } from '../ds/Button';
import type { Tone } from '../ds/StatusPill';

type IntakeTone = Extract<Tone, 'gray' | 'green' | 'blue' | 'orange' | 'red'>;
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

const TONE: Record<'none' | IntakeSelectionStatus, IntakeTone> = {
  none: 'gray',
  assigned: 'green',
  waiting_for_approval: 'blue',
  conflict: 'orange',
  not_found: 'red',
  unavailable: 'red',
};

const TINT_BG: Record<IntakeTone, string> = {
  gray: 'var(--fill-3)',
  green: 'var(--tinted-green)',
  blue: 'var(--tinted-blue)',
  orange: 'var(--tinted-orange)',
  red: 'var(--tinted-red)',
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
  const tone = TONE[state];
  const StatusIcon =
    state === 'assigned'
      ? CheckCircle2
      : state === 'waiting_for_approval'
        ? Clock
        : state === 'conflict' ||
            state === 'not_found' ||
            state === 'unavailable'
          ? AlertCircle
          : null;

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
    <div className="mx-auto w-full min-w-0 max-w-[1720px] px-4 pt-5 md:px-6">
      <section
        aria-labelledby="intake-sel-title"
        className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] bg-grouped-secondary px-5 py-4 shadow-[0_0_0_0.5px_color-mix(in_srgb,var(--label)_9%,transparent)]"
      >
        <div className="grid min-w-0 flex-1 basis-[18rem] gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <FileText
              size={15}
              aria-hidden="true"
              className="shrink-0 text-[var(--tint-text)]"
            />
            <h3
              id="intake-sel-title"
              className="m-0 text-sm font-semibold text-label"
            >
              {copy.title}
            </h3>
            {state !== 'none' && (
              <span
                role="status"
                aria-live="polite"
                data-state={state}
                className="inline-flex min-h-[22px] items-center gap-1 rounded-full px-2.5 text-xs font-semibold"
                style={{
                  background: TINT_BG[tone],
                  color: `var(--sys-${tone}-text)`,
                }}
              >
                {StatusIcon && <StatusIcon size={12} aria-hidden="true" />}
                {copy.state[state]}
              </span>
            )}
          </div>
          <p className="m-0 text-xs leading-relaxed text-label-secondary">
            {copy.hint}
          </p>
        </div>

        {forms.length === 0 ? (
          <p className="m-0 text-sm text-label-secondary">
            {hasPublishedForms ? copy.staleTerms : copy.noForms}
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-2.5 max-sm:w-full">
            <div className="min-w-[16rem] flex-1 sm:w-[22rem] sm:flex-none">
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
              size="xl"
              shape="capsule"
              onClick={submit}
              disabled={!chosen || busy}
              className="min-h-11 max-sm:w-full"
            >
              {busy ? copy.pending : copy.submit}
            </Button>
          </div>
        )}
        {state === 'none' && (
          <span
            role="status"
            aria-live="polite"
            data-state={state}
            className="sr-only"
          >
            {copy.state[state]}
          </span>
        )}
      </section>
    </div>
  );
}
