/*
 * Device-local draft storage for the Changelog Studio until release storage exists
 * (PO-BG-14 / PO-BG-15). Never holds client data; never leaves the browser.
 */
import type { Release, Tour } from './releases';
import {
  archiveReleaseAction,
  deleteReleaseAction,
  deleteTourAction,
  duplicateReleaseAction,
  eligibleReleasesAction,
  getReleaseAction,
  loadReleaseStudioAction,
  publishReleaseAction,
  recordReleaseStateAction,
  releaseReachAction,
  saveReleaseAction,
  saveReleaseDraftAction,
  saveTourAction,
  scheduleReleaseAction,
  uploadReleaseMediaAction,
} from '../../app/(app)/(gated)/studio/releases/actions';

const RELEASES = 'lifter.po.releases.v1';
const TOURS = 'lifter.po.tours.v1';

function read<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** Returns false when the browser refused (quota, private mode). */
function write<T>(key: string, value: T[]): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const loadLocalReleases = () => read<Release>(RELEASES);
export const saveLocalReleases = (list: Release[]) => write(RELEASES, list);
export const loadLocalTours = () => read<Tour>(TOURS);
export const saveLocalTours = (list: Tour[]) => write(TOURS, list);

/** Server counterpart to the local store; the PO routes use this contract. */
export const serverReleaseStore = {
  load: loadReleaseStudioAction,
  getRelease: getReleaseAction,
  saveRelease: saveReleaseAction,
  saveDraft: saveReleaseDraftAction,
  publish: publishReleaseAction,
  schedule: scheduleReleaseAction,
  archive: archiveReleaseAction,
  duplicate: duplicateReleaseAction,
  deleteRelease: deleteReleaseAction,
  saveTour: saveTourAction,
  deleteTour: deleteTourAction,
  reach: releaseReachAction,
  eligible: eligibleReleasesAction,
  recordState: recordReleaseStateAction,
  uploadMedia: uploadReleaseMediaAction,
};
