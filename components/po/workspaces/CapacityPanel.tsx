'use client';

/*
 * Capacity editor (P5-4, prompt3 §13). Per seat kind: "No limit" or a whole-number limit, with the
 * live used count and a meter preview of the edited value. Real route: fields stay locked until
 * PO-BG-01 enforces limits server-side (race-safe, audited); used counts are real. Showcase: edits
 * are simulated and the confirmation says nothing was saved.
 */
import { useEffect, useMemo, useState, useTransition } from 'react';
import { Button } from '../../ds/Button';
import { Toggle } from '../../ds/Toggle';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import type { CapacityState } from '../../../lib/platform-owner/workspaces';
import { integer } from '../overview/format';
import { CapacityMeter } from './CapacityMeter';
import { StudioSectionHeader } from './StudioSectionHeader';
import { WaitingNote } from './WaitingNote';
import { setWorkspaceLimitsAction } from '../../../app/actions/platform-owner-workspace';
import { useParams } from 'next/navigation';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import {
  confirmWorkspaceLimitsAction,
  previewClientOverageAction,
  type ClientOveragePreview,
} from '../../../app/actions/platform-owner-workspace';

type Kind = 'clients' | 'trainers' | 'sales';
const KINDS: Kind[] = ['clients', 'trainers', 'sales'];

export function CapacityPanel({
  capacity,
  used,
  preview,
  onDirtyChange,
}: {
  capacity: CapacityState;
  used: Record<Kind, number>;
  preview: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId;
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const ready = capacity.status === 'ready';
  const initial = useMemo(
    () =>
      Object.fromEntries(
        KINDS.map((kind) => [
          kind,
          ready
            ? (capacity.seats.find((seat) => seat.kind === kind)?.limit ?? null)
            : null,
        ]),
      ) as Record<Kind, number | null>,
    [capacity, ready],
  );
  const [limits, setLimits] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const [text, setText] = useState(
    Object.fromEntries(
      KINDS.map((kind) => [kind, initial[kind]?.toString() ?? '']),
    ) as Record<Kind, string>,
  );
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [review, setReview] = useState<ClientOveragePreview | null>(null);
  const invalid = (kind: Kind) =>
    ready &&
    limits[kind] !== null &&
    (!/^\d{1,6}$/.test(text[kind]) || Number(text[kind]) < 1);
  const hasInvalid = KINDS.some(invalid);
  const dirty =
    hasInvalid || KINDS.some((kind) => limits[kind] !== baseline[kind]);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const editable = ready;
  const label = {
    clients: t.clients,
    trainers: t.wsTrainers,
    sales: t.wsSales,
  };

  const draft: CapacityState = {
    status: 'ready',
    seats: KINDS.map((kind) => ({
      kind,
      used: used[kind],
      limit: limits[kind],
    })),
  };

  return (
    <section className="po-st-panel" aria-labelledby="po-st-capacity">
      <StudioSectionHeader
        id="po-st-capacity"
        title={t.stCapacity}
        info={t.stCapacityLead}
        status={
          saved
            ? preview
              ? t.stPreviewSaved
              : t.stSaved
            : dirty
              ? t.stUnsaved
              : undefined
        }
        actions={
          editable ? (
            <>
              <Button
                size="sm"
                variant="gray"
                disabled={!dirty || pending}
                onClick={() => {
                  setLimits(baseline);
                  setText(
                    Object.fromEntries(
                      KINDS.map((kind) => [
                        kind,
                        baseline[kind]?.toString() ?? '',
                      ]),
                    ) as Record<Kind, string>,
                  );
                  setSaved(false);
                  setError(null);
                }}
              >
                {t.csCancel}
              </Button>
              <Button
                size="sm"
                disabled={!dirty || hasInvalid || pending}
                onClick={() => {
                  if (preview) {
                    setBaseline(limits);
                    setSaved(true);
                    return;
                  }
                  startTransition(async () => {
                    if (
                      limits.clients !== null &&
                      (baseline.clients === null ||
                        limits.clients < baseline.clients)
                    ) {
                      const previewResult = await previewClientOverageAction({
                        workspaceId,
                        maxClients: limits.clients,
                      });
                      if (!previewResult.ok) {
                        setError(t.stSaveError);
                        return;
                      }
                      if (previewResult.preview.overage > 0) {
                        setReview(previewResult.preview);
                        return;
                      }
                    }
                    const result = await setWorkspaceLimitsAction({
                      workspaceId,
                      maxClients: limits.clients,
                      maxTrainers: limits.trainers,
                      maxSales: limits.sales,
                    });
                    if (result.ok) {
                      setBaseline(limits);
                      setSaved(true);
                      setError(null);
                    } else {
                      setError(
                        result.code === 'capacity_reached'
                          ? t.stCapacityReached
                          : t.stSaveError,
                      );
                    }
                  });
                }}
              >
                {t.stSave}
              </Button>
            </>
          ) : undefined
        }
      />
      {!ready ? (
        <WaitingNote title={t.stWaitingTitle} body={t.stCapacityWaiting} />
      ) : null}
      {error ? (
        <p className="po-st-notice" role="alert">
          {error}
        </p>
      ) : null}
      <div className="po-st-capacity">
        {KINDS.map((kind) => {
          const unlimited = limits[kind] === null;
          const inputId = `po-cap-${kind}`;
          const limit = limits[kind];
          const valid = !invalid(kind);
          return (
            <div key={kind} className="po-st-seat">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="m-0 text-headline text-label">{label[kind]}</h3>
                <span className="text-footnote text-label-secondary tabular-nums">
                  {fill(t.stInUse, { n: integer(used[kind], locale) })}
                </span>
              </div>
              <Toggle
                label={t.stSeatUnlimited}
                checked={ready ? unlimited : false}
                disabled={!editable || pending || review !== null}
                onCheckedChange={(on) => {
                  setSaved(false);
                  setError(null);
                  setLimits((prev) => ({
                    ...prev,
                    [kind]: on ? null : Math.max(used[kind], 1),
                  }));
                  setText((prev) => ({
                    ...prev,
                    [kind]: on ? '' : String(Math.max(used[kind], 1)),
                  }));
                }}
              />
              {!unlimited && ready ? (
                <div className="po-st-limit">
                  <label
                    htmlFor={inputId}
                    className="text-subheadline text-label"
                  >
                    {t.stSeatLimit}
                  </label>
                  <input
                    id={inputId}
                    inputMode="numeric"
                    name={kind}
                    spellCheck={false}
                    autoComplete="off"
                    dir="ltr"
                    aria-invalid={!valid || undefined}
                    aria-describedby={!valid ? `${inputId}-error` : undefined}
                    value={ready ? text[kind] : ''}
                    disabled={!editable || pending || review !== null}
                    onChange={(event) => {
                      const value = event.target.value.replace(
                        /[٠-٩۰-۹]/g,
                        (digit) => String(digit.charCodeAt(0) & 15),
                      );
                      setSaved(false);
                      setError(null);
                      setText((prev) => ({ ...prev, [kind]: value }));
                      if (/^\d{1,6}$/.test(value) && Number(value) > 0)
                        setLimits((prev) => ({
                          ...prev,
                          [kind]: Number(value),
                        }));
                    }}
                  />
                </div>
              ) : null}
              {!valid ? (
                <p
                  id={`${inputId}-error`}
                  className="m-0 text-sm text-label"
                  role="status"
                >
                  {t.stInvalidLimit}
                </p>
              ) : null}
              {ready && valid ? (
                <CapacityMeter
                  capacity={{
                    status: 'ready',
                    seats:
                      draft.status === 'ready'
                        ? draft.seats.filter((seat) => seat.kind === kind)
                        : [],
                  }}
                />
              ) : null}
              {ready && valid && limit !== null ? (
                <p className="m-0 text-xs text-label-secondary">
                  {fill(t.stRemaining, {
                    n: integer(Math.max(0, limit - used[kind]), locale),
                  })}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      <ConfirmDialog
        open={review !== null}
        tone="destructive"
        title={t.stOverageTitle}
        description={fill(t.stOverageDescription, {
          n: integer(review?.overage ?? 0, locale),
        })}
        confirmLabel={t.stOverageConfirm}
        cancelLabel={t.csCancel}
        loading={pending}
        onCancel={() => {
          if (!pending) setReview(null);
        }}
        onConfirm={() => {
          if (!review) return;
          startTransition(async () => {
            const result = await confirmWorkspaceLimitsAction({
              workspaceId,
              maxClients: limits.clients,
              maxTrainers: limits.trainers,
              maxSales: limits.sales,
              reviewedIds: review.selectedIds,
            });
            if (result.ok) {
              setBaseline(limits);
              setSaved(true);
              setError(null);
              setReview(null);
            } else {
              setReview(null);
              setError(
                result.code === 'changed' ? t.stOverageChanged : t.stSaveError,
              );
            }
          });
        }}
      >
        <ul className="max-h-56 overflow-auto text-body">
          {review?.selectedIds.map((id) => {
            const client = review.clients.find((entry) => entry.id === id);
            return (
              <li key={id}>
                {client?.name ?? t.pcNoName}
                {client?.expiredOn ? ` · ${client.expiredOn}` : ''}
              </li>
            );
          })}
        </ul>
        {review?.shortfall ? (
          <p role="alert" className="text-destructive">
            {fill(t.stOverageShortfall, {
              n: integer(review.shortfall, locale),
            })}
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
