'use client';

import { GripVertical, Printer } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { Locale } from '../../../../lib/design/preferences';
import type { getMessages } from '../../../../lib/i18n';
import { displayCalories } from '../../../../lib/plans/nutrition/macros';
import * as Sortable from '../../../lab/Sortable';
import { Button } from '../../../ds/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../ds/Overlays';
import { previewNutritionRevision } from '../nutrition-lab-actions';

type M = ReturnType<typeof getMessages>;

function Frame({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="nl-dialog" aria-describedby={undefined}>
        <DialogTitle className="nl-dialog-title" dir="auto">
          {title}
        </DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** One text field: names (single line) and notes (multi line). */
export function TextDialog({
  m,
  title,
  label,
  initial = '',
  submitLabel,
  multiline,
  onSubmit,
  onClose,
}: {
  m: M;
  title: string;
  label: string;
  initial?: string;
  submitLabel: string;
  multiline?: boolean;
  onSubmit: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Frame title={title} onClose={onClose}>
      <form
        className="nl-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(value.trim());
          onClose();
        }}
      >
        <label>
          {label}
          {multiline ? (
            <textarea
              rows={5}
              dir="auto"
              maxLength={2000}
              data-testid="note-input"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          ) : (
            <input
              required
              dir="auto"
              maxLength={72}
              data-testid="name-input"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </label>
        <div className="nl-dialog-actions">
          <Button variant="gray" onClick={onClose}>
            {m['dialog.cancel']}
          </Button>
          <Button type="submit" disabled={!multiline && !value.trim()}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Frame>
  );
}

/** Drag (pointer, touch, keyboard) to reorder cycles. */
export function CycleOrderDialog({
  m,
  cycles,
  onReorder,
  onClose,
}: {
  m: M;
  cycles: Array<{ key: string; name: string }>;
  onReorder: (from: number, to: number) => void;
  onClose: () => void;
}) {
  return (
    <Frame title={m['s93.nlab.manageCycles']} onClose={onClose}>
      <Sortable.Root
        value={cycles}
        getItemValue={(cycle) => cycle.key}
        orientation="vertical"
        onMove={({ active, over }) => {
          const at = (id: unknown) =>
            cycles.findIndex((cycle) => cycle.key === id);
          if (over) onReorder(at(active.id), at(over.id));
        }}
      >
        <Sortable.Content asChild>
          <ol className="nl-order">
            {cycles.map((cycle) => (
              <Sortable.Item key={cycle.key} value={cycle.key} asChild>
                <li>
                  <Sortable.ItemHandle
                    className="nl-handle"
                    aria-label={m['s93.nlab.drag'].replace(
                      '{name}',
                      cycle.name,
                    )}
                  >
                    <GripVertical aria-hidden size={16} />
                  </Sortable.ItemHandle>
                  <span dir="auto">{cycle.name}</span>
                </li>
              </Sortable.Item>
            ))}
          </ol>
        </Sortable.Content>
      </Sortable.Root>
      <div className="nl-dialog-actions">
        <Button onClick={onClose}>{m['s93.nlab.noteSave']}</Button>
      </div>
    </Frame>
  );
}

export function RevisionDialog({
  m,
  locale,
  planId,
  revision,
  onClose,
}: {
  m: M;
  locale: Locale;
  planId: string;
  revision: {
    id: string;
    number: number;
    publishedLabel: string;
    printHref: string;
  };
  onClose: () => void;
}) {
  const [days, setDays] = useState<
    Awaited<ReturnType<typeof previewNutritionRevision>> | undefined
  >(undefined);
  useEffect(() => {
    let live = true;
    previewNutritionRevision(planId, revision.id)
      .catch(() => null)
      .then((result) => live && setDays(result));
    return () => {
      live = false;
    };
  }, [planId, revision.id]);
  return (
    <Frame
      title={m['s93.nlab.version'].replace('{n}', String(revision.number))}
      onClose={onClose}
    >
      <DialogDescription className="nl-muted">
        {revision.publishedLabel}
      </DialogDescription>
      <div className="nl-preview">
        {days === undefined && <p role="status">…</p>}
        {days === null && (
          <p className="nl-error" role="alert">
            {m['s93.nlab.previewFailed']}
          </p>
        )}
        {days?.map((day, index) => (
          <section key={index}>
            <h4>
              <span dir="auto">{day.name[locale]}</span>
              <span>
                {displayCalories(day.kcal)} {m['s93.nlab.kcal']}
              </span>
            </h4>
            <ul>
              {day.meals.map((meal, at) => (
                <li key={at}>
                  <span dir="auto">{meal.name[locale]}</span>
                  <span>
                    {displayCalories(meal.kcal)} {m['s93.nlab.kcal']}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="nl-dialog-actions">
        <Button variant="gray" onClick={onClose}>
          {m['registration.close']}
        </Button>
        <a
          className="nl-print"
          href={revision.printHref}
          target="_blank"
          rel="noreferrer"
        >
          <Printer aria-hidden size={15} />
          {m['s93.nlab.print']}
        </a>
      </div>
    </Frame>
  );
}
