import type { Messages } from '../../lib/i18n/index';
import type { s98LibraryEn } from '../../lib/i18n/messages/s98-library.en';
import { alternativeRef } from '../../lib/catalog/exercise-editor';
import type { Reps, Terms } from './model';

export type Key = keyof typeof s98LibraryEn extends `s98.lib.${infer K}`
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
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      messages[`s98.lib.${key}`] as string,
    );

const term = (messages: Messages, kind: 'muscle' | 'equipment', code: string) =>
  (messages as Record<string, string>)[`catalog.taxonomy.${kind}.${code}`] ??
  code;

export const names = (messages: Messages) => ({
  muscle: (code: string) => term(messages, 'muscle', code),
  equipment: (code: string) => term(messages, 'equipment', code),
});

/** Search matches the muscle and equipment names of both languages. */
export const searchTerms = (en: Messages, ar: Messages): Terms => ({
  muscle: (code) => [term(en, 'muscle', code), term(ar, 'muscle', code)],
  equipment: (code) => [
    term(en, 'equipment', code),
    term(ar, 'equipment', code),
  ],
});

export const repsText = (reps: Reps) =>
  reps === null
    ? null
    : typeof reps === 'number'
      ? String(reps)
      : `${reps.min}–${reps.max}`;

/** 1:15 above a minute, else seconds with the unit. */
export const restText = (seconds: number | null, t: Copy) =>
  seconds === null
    ? null
    : seconds < 60
      ? t('seconds', { n: seconds })
      : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export const refId = (value: string) => alternativeRef(value)?.id ?? value;
