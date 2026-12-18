/**
 * TP-BG-16: pure helpers for resolving a food-replacement request inside the Nutrition Lab.
 * The database stays the authority; nothing here changes approval rules.
 */
import { isUuidV4, type FoodReplacementStatus } from './validation';

/** The `?request=` value of a Nutrition Lab URL, only when it is a well-formed id. */
export function parseLabRequestId(search: string): string | null {
  const value = new URLSearchParams(search).get('request');
  return isUuidV4(value) ? value : null;
}

/** An open request on the plan the lab is showing. */
export type LabRequest = {
  id: string;
  itemId: string;
  text: string;
  /** A draft already carries the alternative; only publishing is left. */
  draftPrepared: boolean;
};

export type LabApproval =
  | 'approved'
  | 'prepared'
  | 'conflict'
  | 'closed'
  | 'denied'
  | 'missing'
  | 'cap'
  | 'food'
  | 'failed';

export function approvalOutcome(status: FoodReplacementStatus): LabApproval {
  switch (status) {
    case 'prepared':
      return 'approved';
    case 'already_prepared':
      return 'prepared';
    case 'stale_version':
      return 'conflict';
    case 'not_open':
      return 'closed';
    case 'denied':
      return 'denied';
    case 'target_missing':
      return 'missing';
    case 'cap_reached':
    case 'invalid_replace':
      return 'cap';
    case 'invalid_alternative':
      return 'food';
    default:
      return 'failed';
  }
}
