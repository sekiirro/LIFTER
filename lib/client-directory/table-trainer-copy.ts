/**
 * TP-PO-1 R1: Trainer Portal mode of the shared Clients table. Trainers see every workspace client
 * (Decision A) but never another trainer's identity: the Trainer column becomes "Coach" and only
 * marks the trainer's own clients. Client-safe: no server imports.
 */
import type { Locale } from '../design/preferences';

export type ClientsTrainerViewCopy = {
  column: string;
  filterCategory: string;
  you: string;
  notYou: string;
  mine: string;
  scopeLabel: string;
  scopeAll: string;
  scopeMine: string;
};

const en: ClientsTrainerViewCopy = {
  column: 'Coach',
  filterCategory: 'Assignment',
  you: 'You',
  notYou: 'Not assigned to you',
  mine: 'My clients',
  scopeLabel: 'Which clients',
  scopeAll: 'All clients',
  scopeMine: 'My clients',
};

const ar: ClientsTrainerViewCopy = {
  column: 'المدرب',
  filterCategory: 'التعيين',
  you: 'إنت',
  notYou: 'مش متعيّن ليك',
  mine: 'عملائي',
  scopeLabel: 'أنهي عملاء',
  scopeAll: 'كل العملاء',
  scopeMine: 'عملائي',
};

export function clientsTrainerViewCopy(locale: Locale): ClientsTrainerViewCopy {
  return locale === 'ar' ? ar : en;
}
