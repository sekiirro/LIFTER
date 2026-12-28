'use server';

import type { Tour } from '../../../../../lib/platform-owner/releases';
import { deleteTour } from '../../../../../lib/platform-owner/releases.server';
import {
  discardTourDraft,
  readTour,
  storeTour,
  storeTourDraft,
} from '../../../../../lib/platform-owner/tours.server';

/* Each one checks for itself that it is the platform owner who asks. */
export async function storeTourAction(
  tour: Tour,
  revision: number,
  live: boolean,
) {
  return storeTour(tour, revision, live);
}
export async function storeTourDraftAction(tour: Tour, revision: number) {
  return storeTourDraft(tour, revision);
}
export async function discardTourDraftAction(id: string, revision: number) {
  return discardTourDraft(id, revision);
}
export async function readTourAction(id: string) {
  return readTour(id);
}
export async function removeTourAction(id: string) {
  return deleteTour(id);
}
