'use client';
/**
 * Takes clients out as CSV. It says who goes in the file before anything is made, counted by the server for the same
 * search and filters, and it asks again when that number has changed.
 */
import {
  Check,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCw,
  X,
} from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useId, useRef, useState } from 'react';
import {
  clientsCsvAction,
  countClientsAction,
} from '../../app/(app)/po-clients';
import type { Locale } from '../../lib/design/preferences';
import { PO_EXPORT_MAX_ROWS } from '../../lib/po-export/manifest';
import { CSV_COLUMNS } from '../../lib/platform-owner/clients-csv';
import type { Why } from '../po/clients/port';
import '../po/clients/dialog.css';

type Scope = 'results' | 'page' | 'chosen';
type State =
  | { at: 'ask' }
  | { at: 'working' }
  | { at: 'ready'; csv: string; rows: number }
  | { at: 'failed'; why: Why };

export function ExportClients({
  locale,
  request,
  pageIds,
  selectedIds,
  chips,
  tokens,
  scopeName,
}: {
  locale: Locale;
  request: unknown;
  pageIds: readonly string[];
  selectedIds: ReadonlySet<string>;
  chips: readonly string[];
  tokens: readonly string[];
  scopeName: string | null;
}) {
  const ar = locale === 'ar',
    t = (en: string, arabic: string) => (ar ? arabic : en);
  const n = (v: number) =>
    new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en').format(v);
  const people = (v: number) =>
    ar
      ? v === 1
        ? 'عميل واحد'
        : v === 2
          ? 'عميلين'
          : `${n(v)} ${v % 100 >= 3 && v % 100 <= 10 ? 'عملاء' : 'عميل'}`
      : `${n(v)} ${v === 1 ? 'client' : 'clients'}`;
  const [open, setOpen] = useState(false),
    [scope, setScope] = useState<Scope>('results'),
    [total, setTotal] = useState<number | null>(null);
  const [state, setState] = useState<State>({ at: 'ask' }),
    run = useRef(0),
    id = useId();
  const key = JSON.stringify(request);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void countClientsAction(JSON.parse(key)).then(
      (r) =>
        live &&
        (r === null ? setState({ at: 'failed', why: 'failed' }) : setTotal(r)),
      () => live && setState({ at: 'failed', why: 'failed' }),
    );
    return () => {
      live = false;
    };
  }, [key, open]);
  const filtered = chips.length + tokens.length > 0;
  const said = [
    ...tokens.map((w) => (ar ? `«${w}»` : `“${w}”`)),
    ...chips,
  ].join(ar ? '، ' : ', ');
  const count =
    scope === 'results'
      ? total
      : scope === 'page'
        ? pageIds.length
        : selectedIds.size;
  const over = (count ?? 0) > PO_EXPORT_MAX_ROWS;
  const options: {
    id: Scope;
    title: string;
    about: string;
    count: number | null;
  }[] = [
    {
      id: 'results',
      title: filtered
        ? t('Everyone in these results', 'كل اللي في النتيجة دي')
        : scopeName
          ? t(`Everyone in ${scopeName}`, `كل عملاء ${scopeName}`)
          : t('Every client in every workspace', 'كل العملاء في كل المساحات'),
      about: filtered
        ? said
        : t('No search or filter is on', 'مفيش بحث ولا فلتر شغال'),
      count: total,
    },
    {
      id: 'page',
      title: t('Only this page', 'الصفحة دي بس'),
      about: t('The rows you can see now', 'الصفوف اللي قدامك دلوقتي'),
      count: pageIds.length,
    },
  ];
  if (selectedIds.size)
    options.unshift({
      id: 'chosen',
      title: t('Only the ones you ticked', 'اللي علّمت عليهم بس'),
      about: t('From every page', 'من كل الصفحات'),
      count: selectedIds.size,
    });
  const make = async () => {
    const mine = ++run.current;
    setState({ at: 'working' });
    const r = await clientsCsvAction(
      JSON.parse(key),
      scope === 'results'
        ? null
        : scope === 'page'
          ? [...pageIds]
          : [...selectedIds],
      locale,
    ).catch(() => ({ ok: false as const, why: 'failed' as const }));
    if (mine !== run.current) return;
    setState(
      r.ok
        ? { at: 'ready', csv: r.csv, rows: r.rows }
        : { at: 'failed', why: r.why },
    );
  };
  const save = (csv: string) => {
    const url = URL.createObjectURL(
        new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      ),
      a = document.createElement('a');
    a.href = url;
    a.download = `lifter-clients-${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date())}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const busy = state.at === 'working';
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setScope(selectedIds.size ? 'chosen' : 'results');
          setTotal(null);
          setState({ at: 'ask' });
        } else run.current++;
      }}
    >
      <Dialog.Trigger asChild>
        <button type="button" className="ct-tool" data-export>
          <Download size={16} aria-hidden />
          {t('Export CSV', 'تصدير CSV')}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="cd-veil" />
        <Dialog.Content
          className="cd"
          dir={ar ? 'rtl' : 'ltr'}
          lang={locale}
          aria-describedby={undefined}
        >
          <header>
            <Dialog.Title>
              {t('Who goes in the file?', 'مين يدخل في الملف؟')}
            </Dialog.Title>
            <Dialog.Close className="cd-x" aria-label={t('Close', 'اقفل')}>
              <X size={18} aria-hidden />
            </Dialog.Close>
          </header>
          {state.at === 'ready' ? (
            <div className="cd-ready" role="status">
              <FileSpreadsheet size={28} aria-hidden />
              <strong>
                {t(
                  `${people(state.rows)} in the file`,
                  `${people(state.rows)} في الملف`,
                )}
              </strong>
              {total !== null &&
                scope === 'results' &&
                state.rows !== total && (
                  <p data-tone="orange">
                    {t(
                      `It was ${n(total)} when you asked. The list changed since.`,
                      `كانوا ${n(total)} لما طلبت. القايمة اتغيرت من ساعتها.`,
                    )}
                  </p>
                )}
              <p>
                {t(
                  'It has phone numbers and emails in it. Keep it somewhere only you can open.',
                  'فيه أرقام موبايل وإيميلات. خليه في مكان إنت بس اللي بتفتحه.',
                )}
              </p>
              <button
                type="button"
                className="cd-main"
                onClick={() => save(state.csv)}
              >
                <Download size={16} aria-hidden />
                {t('Download the file', 'حمّل الملف')}
              </button>
            </div>
          ) : (
            <>
              <div
                role="radiogroup"
                aria-label={t('Who goes in the file', 'مين يدخل في الملف')}
                className="cd-pick"
              >
                {options.map((o) => (
                  <label key={o.id} data-on={scope === o.id || undefined}>
                    <input
                      type="radio"
                      name={id}
                      checked={scope === o.id}
                      disabled={busy}
                      onChange={() => {
                        setScope(o.id);
                        if (state.at === 'failed') setState({ at: 'ask' });
                      }}
                    />
                    <span>
                      <b>
                        <bdi>{o.title}</bdi>
                      </b>
                      <small dir="auto">{o.about}</small>
                    </span>
                    <em>{o.count === null ? '…' : n(o.count)}</em>
                  </label>
                ))}
              </div>
              <details className="cd-in">
                <summary>
                  {t(
                    `${CSV_COLUMNS.length} columns, phone and email included`,
                    `${n(CSV_COLUMNS.length)} عمود، فيهم الموبايل والإيميل`,
                  )}
                </summary>
                <p>
                  {CSV_COLUMNS.map((x) => (ar ? x.ar : x.en)).join(
                    ar ? '، ' : ', ',
                  )}
                  .
                </p>
                <p>
                  {t(
                    'Days are Cairo days. The last day of access is a day the client still has.',
                    'الأيام بتوقيت القاهرة. آخر يوم متاح هو يوم العميل لسه معاه.',
                  )}
                </p>
              </details>
              <p className="cd-note">
                {t(
                  'Health notes and private notes are never in it. LIFTER keeps a record that you made this file.',
                  'ملاحظات الصحة والملاحظات الخاصة مش بتدخل فيه أبدًا. وLIFTER بيسجّل إنك عملت الملف ده.',
                )}
              </p>
              {over && (
                <p role="alert" className="cd-bad">
                  {t(
                    `One file holds up to ${n(PO_EXPORT_MAX_ROWS)} clients. Filter by workspace or status and try again.`,
                    `الملف الواحد بياخد لحد ${n(PO_EXPORT_MAX_ROWS)} عميل. فلتر بالمساحة أو الحالة وجرّب تاني.`,
                  )}
                </p>
              )}
              {state.at === 'failed' && (
                <p role="alert" className="cd-bad">
                  {state.why === 'limited'
                    ? t(
                        `One file holds up to ${n(PO_EXPORT_MAX_ROWS)} clients. Filter by workspace or status and try again.`,
                        `الملف الواحد بياخد لحد ${n(PO_EXPORT_MAX_ROWS)} عميل. فلتر بالمساحة أو الحالة وجرّب تاني.`,
                      )
                    : state.why === 'denied'
                      ? t(
                          'Your account cannot do this any more. Sign in again.',
                          'حسابك مش مسموح له بده دلوقتي. سجّل دخول تاني.',
                        )
                      : t(
                          'The file was not made. Nothing left LIFTER.',
                          'الملف ما اتعملش. مفيش حاجة خرجت من LIFTER.',
                        )}
                </p>
              )}
              <footer>
                <Dialog.Close className="cd-plain">
                  {t('Cancel', 'إلغاء')}
                </Dialog.Close>
                <button
                  type="button"
                  className="cd-main"
                  disabled={busy || !count || over}
                  onClick={() => void make()}
                >
                  {busy ? (
                    <Loader2 size={16} className="cd-spin" aria-hidden />
                  ) : state.at === 'failed' ? (
                    <RotateCw size={16} aria-hidden />
                  ) : (
                    <Check size={16} aria-hidden />
                  )}
                  {busy
                    ? t('Making the file', 'بنعمل الملف')
                    : state.at === 'failed'
                      ? t('Try again', 'جرّب تاني')
                      : count === null
                        ? t('Counting', 'بنعدّ')
                        : t(
                            `Make a file with ${people(count)}`,
                            `اعمل ملف فيه ${people(count)}`,
                          )}
                </button>
              </footer>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
