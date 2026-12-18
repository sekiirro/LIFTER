/*
 * Dev-only worst-case rows for evidence captures (page.tsx gates this on NODE_ENV !== 'production').
 * Never shown in production; the ids are not real clients, so any action on them fails honestly.
 */
import type { QueueItem } from './queue-model';

const NAMES = [
  'Maximilian Alexander Konstantinopoulos-Hendricksson',
  'عبد الرحمن محمد عبد العزيز السيد الشناوي الإسكندراني',
  'Nour الشريف 2 (Gym Rat)',
  'Li',
  'محمود',
  'Christopher-Jonathan Montgomery-Featherstonehaugh III',
  'ياسمين Yasmine El-Sayed-Abdelrahman مصطفى',
];
const OFFERS = [
  'Strength and Fitness / Annual 12 months / Egypt',
  'Daily Balance Plan',
  'Move Better Starter',
];
const STATES = ['pending-approval', 'pending-approval', 'approved', 'rejected'];

export function devWorstCaseItems(count = 40): QueueItem[] {
  return Array.from({ length: count }, (_, i) => ({
    client_id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    name: NAMES[i % NAMES.length]!,
    signup_time: new Date(
      Date.UTC(2026, 10, 1 + (i % 28), 9 + (i % 9), i),
    ).toISOString(),
    approval_state: STATES[i % STATES.length]!,
    offer_version_label: OFFERS[i % OFFERS.length]!,
    price_minor: String(120000 + i * 1750000),
    currency: i % 3 === 0 ? 'USD' : 'EGP',
  }));
}
