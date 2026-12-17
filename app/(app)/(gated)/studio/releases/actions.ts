'use server';

import type { Release, Tour } from '../../../../../lib/platform-owner/releases';
import {
  archiveRelease,
  deleteTour,
  duplicateReleaseDraft,
  eligibleReleases,
  getRelease,
  loadReleaseStudio,
  publishRelease,
  removeRelease,
  recordReleaseState,
  releaseReach,
  saveRelease,
  saveReleaseDraft,
  saveTour,
  scheduleRelease,
  uploadReleaseMedia,
} from '../../../../../lib/platform-owner/releases.server';

export async function loadReleaseStudioAction() {
  return loadReleaseStudio();
}
export async function saveReleaseAction(release: Release) {
  return saveRelease(release);
}
export async function deleteReleaseAction(id: string) {
  return removeRelease(id);
}
export async function getReleaseAction(id: string) {
  return getRelease(id);
}
export async function saveReleaseDraftAction(release: Release) {
  return saveReleaseDraft(release);
}
export async function publishReleaseAction(release: Release) {
  return publishRelease(release);
}
export async function scheduleReleaseAction(
  release: Release,
  publishAt: string,
) {
  return scheduleRelease(release, publishAt);
}
export async function archiveReleaseAction(id: string) {
  return archiveRelease(id);
}
export async function duplicateReleaseAction(release: Release) {
  return duplicateReleaseDraft(release);
}
export async function saveTourAction(tour: Tour) {
  return saveTour(tour);
}
export async function deleteTourAction(id: string) {
  return deleteTour(id);
}
export async function eligibleReleasesAction(
  portal: string,
  workspaceId: string | null,
) {
  return eligibleReleases(portal, workspaceId);
}
export async function recordReleaseStateAction(
  id: string,
  event: 'seen' | 'dismissed' | 'finished' | 'tour_completed' | 'last_step',
  step?: number,
) {
  return recordReleaseState(id, event, step);
}
export async function releaseReachAction(id: string) {
  return releaseReach(id);
}
export async function uploadReleaseMediaAction(dataUrl: string) {
  return uploadReleaseMedia(dataUrl);
}
