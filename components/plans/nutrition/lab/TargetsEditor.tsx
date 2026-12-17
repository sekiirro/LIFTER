'use client';

/*
 * Daily targets editor: a contextual popover (approved ibelick morphing-popover, via client-record) opened from the
 * day's macro deck. Targets are persisted per day type in the plan document; planned totals stay separate.
 * All four values are required together (the stored shape has no partial targets), and "Remove" clears them.
 */
import { Target } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { getMessages } from '../../../../lib/i18n';
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
} from '../../../client-record/morphing-popover';
import type { DayTargets } from '../model';

type M = ReturnType<typeof getMessages>;
const FIELDS = ['kcal', 'protein', 'carbs', 'fat'] as const;
const DECIMAL = /^[0-9]{1,6}(?:\.[0-9]{1,3})?$/;

export function TargetsEditor({
  m,
  targets,
  onSave,
}: {
  m: M;
  targets: DayTargets | null;
  onSave: (next: DayTargets | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [invalid, setInvalid] = useState<string | null>(null);
  const id = useId();
  const label = m['s100.cl.targetsEdit'];
  const start = () =>
    setDraft({
      kcal: targets?.kcal ?? '',
      protein: targets?.protein ?? '',
      carbs: targets?.carbs ?? '',
      fat: targets?.fat ?? '',
    });

  function submit(event: FormEvent) {
    event.preventDefault();
    const bad = FIELDS.find(
      (field) => !DECIMAL.test((draft[field] ?? '').trim()),
    );
    if (bad) {
      setInvalid(bad);
      return;
    }
    onSave({
      kcal: draft.kcal!.trim(),
      protein: draft.protein!.trim(),
      carbs: draft.carbs!.trim(),
      fat: draft.fat!.trim(),
    });
    setOpen(false);
  }

  return (
    <MorphingPopover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          start();
          setInvalid(null);
        }
        setOpen(next);
      }}
    >
      <MorphingPopoverTrigger className="nl-target-trigger">
        <Target aria-hidden size={14} />
        {targets ? label : m['s100.cl.targetsSet']}
      </MorphingPopoverTrigger>
      <MorphingPopoverContent aria-label={label} className="nl-target-pop">
        <form onSubmit={submit} noValidate>
          <h4>{label}</h4>
          <p className="nl-muted">{m['s100.cl.targetsHint']}</p>
          {FIELDS.map((field) => (
            <label
              key={field}
              htmlFor={`${id}-${field}`}
              className="nl-target-field"
            >
              <span>
                {field === 'kcal' ? m['s93.nlab.kcal'] : m[`s93.nlab.${field}`]}
              </span>
              <input
                id={`${id}-${field}`}
                inputMode="decimal"
                autoComplete="off"
                dir="ltr"
                value={draft[field] ?? ''}
                aria-invalid={invalid === field || undefined}
                onChange={(event) => {
                  setInvalid(null);
                  setDraft((current) => ({
                    ...current,
                    [field]: event.target.value,
                  }));
                }}
              />
              <small>
                {field === 'kcal' ? m['s93.nlab.kcal'] : m['s93.nlab.g']}
              </small>
            </label>
          ))}
          {invalid && (
            <p role="alert" className="nl-error">
              {m['s100.cl.targetsInvalid']}
            </p>
          )}
          <div className="nl-target-actions">
            {targets && (
              <button
                type="button"
                className="nl-link"
                onClick={() => {
                  onSave(null);
                  setOpen(false);
                }}
              >
                {m['s100.cl.targetsRemove']}
              </button>
            )}
            <button type="submit" className="nl-create">
              {m['s100.cl.targetsSave']}
            </button>
          </div>
        </form>
      </MorphingPopoverContent>
    </MorphingPopover>
  );
}
