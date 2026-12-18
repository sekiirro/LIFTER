'use client';

/*
 * Capacity editor (P5-4, prompt3 §13). Per seat kind: "No limit" or a whole-number limit, with the
 * live used count and a meter preview of the edited value. Real route: fields stay locked until
 * PO-BG-01 enforces limits server-side (race-safe, audited); used counts are real. Showcase: edits
 * are simulated and the confirmation says nothing was saved.
 */
import { useMemo, useState } from 'react';
import { Button } from '../../ds/Button';
import { Toggle } from '../../ds/Toggle';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import type { CapacityState } from '../../../lib/platform-owner/workspaces';
import { integer } from '../overview/format';
import { CapacityMeter } from './CapacityMeter';
import { WaitingNote } from './WaitingNote';
import { useTransition } from 'react';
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
}: {
  capacity: CapacityState;
  used: Record<Kind, number>;
  preview: boolean;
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
  const dirty = KINDS.some((kind) => limits[kind] !== baseline[kind]);
  const editable = ready && true;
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
      <h2 id="po-st-capacity" className="m-0 text-title-3 text-label">
        {t.stCapacity}
      </h2>
      <p className="m-0 max-w-[68ch] text-subheadline text-label-secondary">
        {t.stCapacityLead}
      </p>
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
                disabled={!editable}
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
                  pattern="[0-9]*"
                  dir="ltr"
                  value={ready ? text[kind] : ''}
                  placeholder={ready && unlimited ? '∞' : '—'}
                  disabled={!editable || unlimited}
                  onChange={(event) => {
                    const value = event.target.value
                      .replace(/[^0-9]/g, '')
                      .slice(0, 6);
                    setSaved(false);
                    setError(null);
                    setText((prev) => ({ ...prev, [kind]: value }));
                    if (value !== '')
                      setLimits((prev) => ({ ...prev, [kind]: Number(value) }));
                  }}
                />
              </div>
              {ready ? (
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
            </div>
          );
        })}
      </div>
      {editable ? (
        <div className="po-st-actions">
          {saved ? (
            <p className="m-0 text-footnote text-label-secondary" role="status">
              {preview ? t.stPreviewSaved : t.stSaved}
            </p>
          ) : dirty ? (
            <p className="m-0 text-footnote text-label-secondary">
              {t.stUnsaved}
            </p>
          ) : null}
          <Button
            variant="gray"
            disabled={!dirty || pending}
            onClick={() => {
              setLimits(baseline);
              setText(
                Object.fromEntries(
                  KINDS.map((kind) => [kind, baseline[kind]?.toString() ?? '']),
                ) as Record<Kind, string>,
              );
              setSaved(false);
              setError(null);
            }}
          >
            {t.stDiscard}
          </Button>
          <Button
            disabled={!dirty || pending}
            onClick={() => {
              if (preview) {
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
        </div>
      ) : null}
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
        onCancel={() => setReview(null)}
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
