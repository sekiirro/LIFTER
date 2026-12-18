'use client';

/*
 * P04c CSV Import (S91-PO-4: 500 rows / 1 MB, valid rows committed one by one, invalid rows listed with their row number).
 * Flow: choose file -> local size/row guard -> server preview (per-row validation) -> commit valid rows -> per-row result.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Upload } from 'lucide-react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../ds/Overlays';
import { Button } from '../ds/Button';
import type { ClientsActionsCopy } from '../../lib/client-directory/table-actions-copy';
import { fill } from '../../lib/client-directory/table-copy';
import {
  CSV_TEMPLATE_HEADER,
  precheckCsv,
  summarizeCommit,
  type CommitRow,
} from '../../lib/client-directory/csv-import-client';
import {
  commitClientCsvAction,
  previewClientCsvAction,
} from '../../app/(app)/clients/actions';

type PreviewRow = { rowNumber: number; valid: boolean; errors: string[] };
type Step =
  | { name: 'pick'; error?: string }
  | { name: 'checking' }
  | {
      name: 'preview';
      csvText: string;
      validCount: number;
      invalid: PreviewRow[];
    }
  | { name: 'committing' }
  | { name: 'done'; created: number; rejected: CommitRow[] };

function statusMessage(
  status: string,
  copy: ClientsActionsCopy['import'],
): string {
  if (status === 'not_permitted') return copy.notPermitted;
  if (status === 'invalid_input') return copy.invalidFile;
  return copy.unavailable;
}

function formatRowError(code: string, t: ClientsActionsCopy['import']): string {
  const [rawField, rawReason] = code.split(':');
  const field = rawField
    ? (t.errorFields[rawField] ?? rawField)
    : (t.errorFields.row ?? 'Row');
  const reason = rawReason
    ? (t.errorReasons[rawReason] ?? rawReason)
    : (t.errorReasons.invalid ?? 'invalid');
  return `${field}: ${reason}`;
}

export function CsvImportDialog({
  open,
  onOpenChange,
  workspaceId,
  dir,
  copy,
  fmt,
  onImported,
  returnFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  dir: 'ltr' | 'rtl';
  copy: ClientsActionsCopy;
  fmt: (n: number) => string;
  onImported: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const t = copy.import;
  const [step, setStep] = useState<Step>({ name: 'pick' });
  const [fileName, setFileName] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const imported = useRef(false);
  const invokerRef = useRef<HTMLElement | null>(null);
  const stepFocusRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    if (open) {
      invokerRef.current =
        returnFocusRef?.current ??
        (document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null);
    }
  }, [open, returnFocusRef]);

  useEffect(() => {
    if (!open) return;
    if (step.name === 'preview' || step.name === 'done') {
      requestAnimationFrame(() => stepFocusRef.current?.focus());
    }
  }, [open, step.name]);

  const reset = useCallback(() => {
    setStep({ name: 'pick' });
    setFileName(null);
    if (input.current) input.current.value = '';
  }, []);

  const close = useCallback(
    (next: boolean) => {
      onOpenChange(next);
      if (!next) {
        if (imported.current) {
          imported.current = false;
          onImported();
        }
        window.setTimeout(reset, 200);
      }
    },
    [onImported, onOpenChange, reset],
  );

  const onFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setFileName(file.name);
      setStep({ name: 'checking' });
      let text = '';
      if (file.size <= 1_000_000) text = await file.text();
      const check = precheckCsv(file.name, file.size, text);
      if (!check.ok) {
        const message = {
          too_big: t.tooBig,
          too_many_rows: t.tooManyRows,
          empty: t.empty,
          not_csv: t.notCsv,
        }[check.reason];
        setStep({ name: 'pick', error: message });
        return;
      }
      try {
        const result = await previewClientCsvAction({
          workspaceId,
          csvText: text,
        });
        if (result.status !== 'ok') {
          setStep({ name: 'pick', error: statusMessage(result.status, t) });
          return;
        }
        setStep({
          name: 'preview',
          csvText: text,
          validCount: result.validRowCount,
          invalid: result.rows.filter((row) => !row.valid),
        });
      } catch {
        setStep({ name: 'pick', error: t.unavailable });
      }
    },
    [t, workspaceId],
  );

  const commit = useCallback(
    async (csvText: string) => {
      setStep({ name: 'committing' });
      try {
        const result = await commitClientCsvAction({ workspaceId, csvText });
        if (result.status !== 'ok') {
          setStep({ name: 'pick', error: statusMessage(result.status, t) });
          return;
        }
        const summary = summarizeCommit(result.rows);
        if (summary.created > 0) imported.current = true;
        setStep({
          name: 'done',
          created: summary.created,
          rejected: summary.rejected,
        });
      } catch {
        setStep({ name: 'pick', error: t.unavailable });
      }
    },
    [t, workspaceId],
  );

  const downloadTemplate = useCallback(() => {
    const url = URL.createObjectURL(
      new Blob([`${CSV_TEMPLATE_HEADER}\n`], { type: 'text/csv' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'clients-template.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
  }, []);

  const rowList = (rows: { rowNumber: number; errors?: string[] }[]) => (
    <ul className="ct-import-rows" data-testid="import-invalid-rows">
      {rows.map((row) => (
        <li key={row.rowNumber}>
          <span className="ct-import-row-n">
            {fill(t.rowLabel, { n: fmt(row.rowNumber) })}
          </span>
          <span className="ct-import-codes">
            {(row.errors?.length ? row.errors : ['row:invalid'])
              .map((code) => formatRowError(code, t))
              .join(' · ')}
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        dir={dir}
        className="ct-import"
        data-testid="csv-import"
        onCloseAutoFocus={(event) => {
          const target = returnFocusRef?.current ?? invokerRef.current;
          if (target && target.isConnected) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <DialogTitle className="ct-import-title">{t.title}</DialogTitle>
        <DialogDescription className="ct-import-desc">
          {t.description}
        </DialogDescription>

        {step.name === 'pick' || step.name === 'checking' ? (
          <div className="ct-import-body">
            <div className="ct-import-drop">
              <input
                ref={input}
                id="ct-csv-file-input"
                type="file"
                accept=".csv,text/csv"
                data-testid="csv-file"
                className="sr-only"
                disabled={step.name === 'checking'}
                onChange={(event) => void onFile(event.target.files?.[0])}
              />
              <button
                type="button"
                className="ct-import-pick-btn"
                disabled={step.name === 'checking'}
                onClick={() => input.current?.click()}
              >
                <Upload aria-hidden="true" />
                <span>{t.chooseFile}</span>
              </button>
              <span className="ct-import-filename">
                {fileName ? <bdi dir="ltr">{fileName}</bdi> : t.noFileSelected}
              </span>
            </div>
            <p className="ct-import-hint">{t.limits}</p>
            {step.name === 'checking' ? (
              <p role="status">{t.checking}</p>
            ) : null}
            {step.name === 'pick' && step.error ? (
              <p role="alert" className="ct-import-error">
                {step.error}
              </p>
            ) : null}
            <button
              type="button"
              className="ct-import-link"
              onClick={downloadTemplate}
            >
              {t.template}
            </button>
          </div>
        ) : null}

        {step.name === 'preview' ? (
          <div className="ct-import-body">
            <p
              ref={stepFocusRef}
              tabIndex={-1}
              role="status"
              className="ct-import-summary"
            >
              <strong>{fill(t.validCount, { n: fmt(step.validCount) })}</strong>
              {step.invalid.length > 0
                ? ` · ${fill(
                    step.invalid.length === 1
                      ? t.invalidCountOne
                      : t.invalidCount,
                    { n: fmt(step.invalid.length) },
                  )}`
                : ''}
            </p>
            {step.invalid.length > 0 ? (
              <>
                <p className="ct-import-sub">{t.invalidRows}</p>
                {rowList(step.invalid)}
              </>
            ) : null}
          </div>
        ) : null}

        {step.name === 'committing' ? (
          <p role="status" className="ct-import-body">
            {t.committing}
          </p>
        ) : null}

        {step.name === 'done' ? (
          <div className="ct-import-body">
            <p
              ref={stepFocusRef}
              tabIndex={-1}
              role="status"
              className="ct-import-summary"
            >
              <strong>{fill(t.created, { n: fmt(step.created) })}</strong>
              {step.rejected.length > 0
                ? ` · ${fill(t.rejected, { n: fmt(step.rejected.length) })}`
                : ''}
            </p>
            {step.rejected.length > 0 ? (
              <>
                <p className="ct-import-sub">{t.failedRows}</p>
                {rowList(step.rejected)}
              </>
            ) : null}
          </div>
        ) : null}

        <div className="ct-import-footer">
          {step.name === 'preview' ? (
            <>
              <Button variant="gray" onClick={reset}>
                {t.chooseAnother}
              </Button>
              <Button
                disabled={step.validCount === 0}
                onClick={() => void commit(step.csvText)}
              >
                {fill(t.commit, { n: fmt(step.validCount) })}
              </Button>
            </>
          ) : step.name === 'done' ? (
            <DialogClose asChild>
              <Button>{t.done}</Button>
            </DialogClose>
          ) : (
            <DialogClose asChild>
              <Button variant="gray">{t.cancel}</Button>
            </DialogClose>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
