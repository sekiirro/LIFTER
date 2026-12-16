'use client';

import { useState } from 'react';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import type { Locale } from '../../../lib/design/preferences';
import type {
  LocalizedFormsCopy,
  StaffFormDraft,
} from '../../../lib/forms/staff-contracts';
import { getMessages } from '../../../lib/i18n';
import { localized } from './form-labels';

export function StudioNewForm({
  locale,
  forms,
  open,
  busy,
  close,
  create,
}: {
  locale: Locale;
  forms: readonly StaffFormDraft[];
  open: boolean;
  busy: boolean;
  close: () => void;
  create: (title: LocalizedFormsCopy, sourceId: string | null) => Promise<void>;
}) {
  const m = getMessages(locale);
  const ar = locale === 'ar';
  return (
    <ResponsiveDialog
      title={m['forms.staffCreateForm']}
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) close();
      }}
      closeLabel={m['auth.close']}
    >
      {open && (
        <NewFormFields
          locale={locale}
          forms={forms}
          busy={busy}
          close={close}
          create={create}
          label={ar ? 'إنشاء مسودة' : 'Create draft'}
        />
      )}
    </ResponsiveDialog>
  );
}

function NewFormFields({
  locale,
  forms,
  busy,
  close,
  create,
  label,
}: Pick<
  Parameters<typeof StudioNewForm>[0],
  'locale' | 'forms' | 'busy' | 'close' | 'create'
> & { label: string }) {
  const ar = locale === 'ar';
  const m = getMessages(locale);
  const [title, setTitle] = useState<LocalizedFormsCopy>({ en: '', ar: '' });
  const [mode, setMode] = useState<'blank' | 'copy'>('blank');
  const [source, setSource] = useState(forms[0]?.id ?? '');
  const [error, setError] = useState('');
  return (
    <form
      className="fs-rule-editor fs-new-form"
      dir={ar ? 'rtl' : 'ltr'}
      onSubmit={(event) => {
        event.preventDefault();
        const en = title.en.trim();
        if (!en) {
          setError(m['s93.fm.titleRequired']);
          return;
        }
        if (mode === 'copy' && !source) return;
        setError('');
        void create(
          { en, ar: title.ar.trim() },
          mode === 'copy' ? source : null,
        ).catch(() =>
          setError(
            ar ? 'مقدرناش ننشئ المسودة.' : 'Could not create the draft.',
          ),
        );
      }}
    >
      <label>
        {m['forms.staffEnglishName']}
        <input
          dir="ltr"
          maxLength={160}
          value={title.en}
          onChange={(event) => setTitle({ ...title, en: event.target.value })}
        />
      </label>
      <label>
        {m['forms.staffArabicName']}
        <input
          dir="rtl"
          maxLength={160}
          value={title.ar}
          onChange={(event) => setTitle({ ...title, ar: event.target.value })}
        />
      </label>
      <fieldset>
        <legend>{ar ? 'ابدأ من' : 'Start from'}</legend>
        <label>
          <input
            type="radio"
            name="draftMode"
            checked={mode === 'blank'}
            onChange={() => setMode('blank')}
          />
          {ar ? 'استمارة فاضية' : 'Blank form'}
        </label>
        <label>
          <input
            type="radio"
            name="draftMode"
            checked={mode === 'copy'}
            disabled={!forms.length}
            onChange={() => setMode('copy')}
          />
          {ar ? 'انسخ استمارة موجود' : 'Copy an existing form'}
        </label>
        {mode === 'copy' && (
          <label>
            {ar ? 'الاستمارة الأصلية' : 'Source form'}
            <select
              value={source}
              onChange={(event) => setSource(event.target.value)}
            >
              {forms.map((form) => (
                <option key={form.id} value={form.id}>
                  {localized(form.title, locale)}
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="fs-actions">
        <button
          className="fs-button"
          type="button"
          disabled={busy}
          onClick={close}
        >
          {m['s93.fm.cancel']}
        </button>
        <button className="fs-button fs-primary" type="submit" disabled={busy}>
          {label}
        </button>
      </div>
    </form>
  );
}
