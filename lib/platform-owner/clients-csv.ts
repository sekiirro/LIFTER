import { serializeCsv, type ExportField } from '../po-export/csv';
import { clientsTableCopy } from '../client-directory/table-copy';

type Row = Record<string, unknown>;
type Column = {
  en: string;
  ar: string;
  from: (r: Row, ar: boolean) => unknown;
};
const GOAL: Record<string, [string, string]> = {
  fat_loss: ['Lose fat', 'خسارة دهون'],
  muscle_gain: ['Build muscle', 'زيادة عضل'],
  maintenance: ['Stay as they are', 'ثبات'],
};
const plain = (k: string) => (r: Row) => r[k];
/** What the file says, in order. Dates are days in Cairo. The last day of access is a day the client still has. */
const COLUMNS: Column[] = [
  { en: 'Name', ar: 'الاسم', from: plain('name') },
  { en: 'Workspace', ar: 'المساحة', from: plain('ws_name') },
  {
    en: 'Status',
    ar: 'الحالة',
    from: (r, ar) => {
      const s = clientsTableCopy(ar ? 'ar' : 'en').status;
      return (
        (
          {
            pending_approval: s.pending,
            awaiting_activation: s.awaitingActivation,
            active: s.active,
            future: s.active,
            expiring: s.expiring,
            expired: s.expired,
            frozen: s.frozen,
            refunded: s.refunded,
          } as Record<string, string>
        )[String(r.life)] ?? s.other
      );
    },
  },
  { en: 'Package', ar: 'الباقة', from: plain('pack') },
  { en: 'Package days', ar: 'أيام الباقة', from: plain('days') },
  { en: 'First day', ar: 'أول يوم', from: plain('first_day') },
  { en: 'Last day of access', ar: 'آخر يوم متاح', from: plain('last_day') },
  {
    en: 'Back from freeze on',
    ar: 'يرجع من التجميد يوم',
    from: plain('back_on'),
  },
  { en: 'Coach', ar: 'المدرب', from: plain('coach') },
  { en: 'Coach since', ar: 'مع المدرب من', from: plain('coach_since') },
  {
    en: 'Goal',
    ar: 'الهدف',
    from: (r, ar) => GOAL[String(r.goal)]?.[ar ? 1 : 0] ?? '',
  },
  { en: 'Joined', ar: 'انضم يوم', from: plain('joined') },
  {
    en: 'First form sent on',
    ar: 'فورم البداية اتبعت يوم',
    from: plain('intake'),
  },
  { en: 'Phone', ar: 'الموبايل', from: plain('phone') },
  { en: 'Email', ar: 'الإيميل', from: plain('email') },
  { en: 'Username', ar: 'اسم المستخدم', from: plain('username') },
  { en: 'Telegram', ar: 'تيليجرام', from: plain('telegram') },
  { en: 'Client code', ar: 'كود العميل', from: plain('code') },
];
export const CSV_COLUMNS = COLUMNS.map((c) => ({ en: c.en, ar: c.ar }));

/** Readable headers in the reader's language, and the mark that makes Excel open Arabic as Arabic. */
export function clientsCsv(rows: Row[], locale: 'en' | 'ar'): string {
  const ar = locale === 'ar',
    fields: ExportField[] = COLUMNS.map((c) => ({
      key: ar ? c.ar : c.en,
      type: c.en === 'Package days' ? 'number' : 'text',
    }));
  return (
    '\uFEFF' +
    serializeCsv(
      fields,
      rows.map((r) =>
        Object.fromEntries(
          COLUMNS.map((c, i) => [fields[i]!.key, c.from(r, ar) as string]),
        ),
      ),
    )
  );
}
