import type { MessageKey, Messages } from '../../lib/i18n/index';
export { amount, date, daysBetween, money, tone } from '../reports-wo/format';

type Short =
  Extract<MessageKey, `s97.pay.${string}`> extends `s97.pay.${infer K}`
    ? K
    : never;

export type Copy = (
  key: Short,
  values?: Record<string, string | number>,
) => string;

export const copy =
  (m: Messages): Copy =>
  (key, values = {}) =>
    Object.entries(values).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      m[`s97.pay.${key}` as MessageKey] as string,
    );

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? '')
    .join(' ');
