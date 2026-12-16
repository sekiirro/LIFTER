import 'server-only';
import { normalizePhone } from '../client-accounts/phone';
import { validateSignupFields } from '../client-accounts/validation';
import {
  parseSchedule,
  type Installment,
} from '../registration-links/validation';

export const CLIENT_CSV_MAX_ROWS = 500;
export const CLIENT_CSV_MAX_BYTES = 1_000_000;
const REQUIRED = [
  'packageVersionId',
  'name',
  'dateOfBirth',
  'username',
  'telegramUsername',
  'email',
  'phone',
  'password',
] as const;
const OPTIONAL = ['installments'] as const;
const FORMULA = /^[\s\u0000-\u0020\u200b]*[=+@\-\t\r]/u;

export type ParsedClientCsvRow = {
  rowNumber: number;
  packageVersionId: string;
  phoneInput: string;
  fields: {
    name: string;
    dateOfBirth: string;
    username: string;
    telegramUsername: string;
    email: string;
    phone: string;
    password: string;
  };
  installments: Installment[] | null;
  errors: string[];
};
export type ParsedClientCsv = { rows: ParsedClientCsvRow[]; errors: string[] };

function parseRecords(text: string): string[][] | null {
  const records: string[][] = [];
  let row: string[] = [],
    field = '',
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else field += char;
      continue;
    }
    if (char === '"') {
      if (field || closed) return null;
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
      closed = false;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      records.push(row);
      row = [];
      field = '';
      closed = false;
    } else {
      if (closed) return null;
      field += char;
    }
  }
  if (quoted) return null;
  if (field || row.length) {
    row.push(field);
    records.push(row);
  }
  while (
    records.length &&
    records[records.length - 1]!.every((cell) => cell === '')
  )
    records.pop();
  return records;
}

export function parseClientCsv(text: unknown): ParsedClientCsv | null {
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    new TextEncoder().encode(text).length > CLIENT_CSV_MAX_BYTES
  )
    return null;
  const records = parseRecords(text.replace(/^\uFEFF/u, ''));
  if (!records || records.length < 2) return null;
  const header = records[0]!.map((cell) => cell.trim());
  const allowed = new Set<string>([...REQUIRED, ...OPTIONAL]);
  if (
    new Set(header).size !== header.length ||
    REQUIRED.some((name) => !header.includes(name)) ||
    header.some((name) => !allowed.has(name))
  )
    return null;
  if (records.length - 1 > CLIENT_CSV_MAX_ROWS) return null;
  const rows: ParsedClientCsvRow[] = [];
  const duplicates = new Map<string, Set<string>>();
  for (const name of ['email', 'phone', 'username', 'telegramUsername'])
    duplicates.set(name, new Set());
  for (const [index, record] of records.slice(1).entries()) {
    if (record.length !== header.length) {
      rows.push({
        rowNumber: index + 2,
        packageVersionId: '',
        phoneInput: '',
        fields: {
          name: '',
          dateOfBirth: '',
          username: '',
          telegramUsername: '',
          email: '',
          phone: '',
          password: '',
        },
        installments: null,
        errors: ['row:column_count'],
      });
      continue;
    }
    const values = Object.fromEntries(
      header.map((name, position) => [name, record[position] ?? '']),
    ) as Record<string, string>;
    const rowErrors = new Set<string>();
    for (const [name, value] of Object.entries(values))
      if (FORMULA.test(value)) rowErrors.add(`${name}:formula_not_allowed`);
    const rawPhone = values.phone ?? '';
    const normalizedPhone = normalizePhone(rawPhone);
    const normalizedEmail = (values.email ?? '').trim().toLowerCase();
    const normalizedUsername = (values.username ?? '')
      .normalize('NFKC')
      .trim()
      .toLowerCase();
    const normalizedTelegram = (values.telegramUsername ?? '')
      .trim()
      .toLowerCase();
    for (const [key, normalized] of [
      ['email', normalizedEmail],
      ['phone', normalizedPhone ?? ''],
      ['username', normalizedUsername],
      ['telegramUsername', normalizedTelegram],
    ] as const) {
      if (!normalized) continue;
      const seen = duplicates.get(key)!;
      if (seen.has(normalized)) rowErrors.add(`${key}:duplicate_in_file`);
      seen.add(normalized);
    }
    const fields = {
      name: values.name ?? '',
      dateOfBirth: values.dateOfBirth ?? '',
      username: values.username ?? '',
      telegramUsername: values.telegramUsername ?? '',
      email: values.email ?? '',
      phone: normalizedPhone ?? '',
      password: values.password ?? '',
    };
    const validated = validateSignupFields(fields);
    for (const invalidField of validated.invalidFields)
      rowErrors.add(`${invalidField}:invalid`);
    const versionId = values.packageVersionId ?? '';
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
        versionId,
      )
    )
      rowErrors.add('packageVersionId:invalid');
    let installments: Installment[] | null = null;
    if ((values.installments ?? '').trim()) {
      let parsedSchedule: Installment[] | null | undefined;
      try {
        parsedSchedule = parseSchedule(
          JSON.parse(values.installments!),
          undefined,
        );
      } catch {
        parsedSchedule = undefined;
      }
      if (parsedSchedule === undefined) rowErrors.add('installments:invalid');
      else installments = parsedSchedule;
    }
    rows.push({
      rowNumber: index + 2,
      packageVersionId: versionId,
      phoneInput: rawPhone,
      fields,
      installments,
      errors: [...rowErrors],
    });
  }
  return { rows, errors: [] };
}
