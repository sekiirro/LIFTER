import type { Messages } from '../../lib/i18n/index';
import type { s99TemplatesEn } from '../../lib/i18n/messages/s99-templates.en';

export type Key = keyof typeof s99TemplatesEn extends `s99.tpl.${infer K}`
  ? K
  : never;

export type Copy = (
  key: Key,
  values?: Record<string, string | number>,
) => string;

export const copy =
  (messages: Messages): Copy =>
  (key, values) =>
    Object.entries(values ?? {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, () => String(value)),
      messages[`s99.tpl.${key}`] as string,
    );
