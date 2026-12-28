'use client';

/* A coach writes down a reading: which one, how much, which day. Any trainer of the workspace, whoever coaches the client. */
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import {
  parseMeasurementValue,
  type MeasurementWriteResult,
} from '../../lib/progress-coaching/correction-input';
import { AlertConfirm } from '../client-record/AlertConfirm';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import fieldStyles from '../ui/Field.module.css';
import { useToast } from '../ui/Toast';
import type { MeasurementAddLabels } from './MeasurementAdd';

export type StaffEntryType = {
  id: string;
  name: string;
  unit: string | null;
  min: number | null;
  max: number | null;
};

export function StaffMeasurementAdd({
  workspaceId,
  clientId,
  types,
  today,
  labels,
  record,
}: {
  workspaceId: string;
  clientId: string;
  types: readonly StaffEntryType[];
  /** Cairo date; nothing can be written for a later day. */
  today: string;
  labels: MeasurementAddLabels & {
    what: string;
    /** With {min} and {max}. */ range: string;
  };
  record: (input: {
    workspaceId: string;
    clientId: string;
    measurementType: string;
    value: number;
    recordedOn: string;
  }) => Promise<MeasurementWriteResult>;
}) {
  const router = useRouter();
  const toast = useToast();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(types[0]?.id ?? '');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const chosen = types.find((x) => x.id === type) ?? types[0];
  if (!chosen) return null;

  const close = () => {
    setOpen(false);
    setError(undefined);
  };
  const submit = async () => {
    if (pending) return;
    const parsed = parseMeasurementValue(value);
    const out =
      parsed !== null &&
      ((chosen.min !== null && parsed < chosen.min) ||
        (chosen.max !== null && parsed > chosen.max));
    if (
      parsed === null ||
      out ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date > today
    ) {
      setError(
        out && chosen.min !== null && chosen.max !== null
          ? labels.range
              .replace('{min}', String(chosen.min))
              .replace('{max}', String(chosen.max))
          : labels.failed,
      );
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const result = await record({
        workspaceId,
        clientId,
        measurementType: chosen.id,
        value: parsed,
        recordedOn: date,
      });
      if (result.status === 'recorded') {
        close();
        toast.success(labels.saved);
        router.refresh();
        return;
      }
      setError(
        result.status === 'duplicate_same_day'
          ? labels.duplicate
          : labels.failed,
      );
    } catch {
      setError(labels.failed);
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        data-testid="staff-measurement-add"
        onClick={() => {
          setValue('');
          setDate(today);
          setError(undefined);
          setOpen(true);
        }}
      >
        <Plus aria-hidden size={16} />
        {labels.add}
      </Button>
      <AlertConfirm
        open={open}
        title={labels.add}
        confirmLabel={labels.save}
        cancelLabel={labels.cancel}
        loading={pending}
        onCancel={close}
        onConfirm={() => void submit()}
      >
        <div className={fieldStyles.field}>
          <label htmlFor={`${id}t`}>{labels.what}</label>
          <select
            id={`${id}t`}
            className={fieldStyles.input}
            value={chosen.id}
            onChange={(e) => {
              setType(e.target.value);
              setError(undefined);
            }}
          >
            {types.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
        <Field
          label={
            chosen.unit ? `${labels.value} (${chosen.unit})` : labels.value
          }
          error={error}
          inputProps={{
            name: 'value',
            dir: 'ltr',
            inputMode: 'decimal',
            autoComplete: 'off',
            required: true,
            value,
            onChange: (event) => setValue(event.currentTarget.value),
          }}
        />
        <Field
          label={labels.date}
          inputProps={{
            name: 'recordedOn',
            type: 'date',
            dir: 'ltr',
            required: true,
            max: today,
            value: date,
            onChange: (event) => setDate(event.currentTarget.value),
          }}
        />
      </AlertConfirm>
    </>
  );
}
