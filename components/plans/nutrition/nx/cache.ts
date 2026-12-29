/**
 * Small on-device cache for the food catalogue, so opening a second client does not fetch it again. Foods typed by a team
 * are offered to that team only, so a list belongs to one person: see lib/device/kept.
 */
import { LISTS, listKey, stillFor } from '../../../../lib/device/kept';
import type { LabCatalogue } from '../../../../lib/nutrition-lab/types';

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(LISTS.db, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore(LISTS.store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readCachedCatalogue(person: string, name: string) {
  if (!stillFor(person)) return null;
  const db = await open();
  if (!db) return null;
  return new Promise<LabCatalogue | null>((resolve) => {
    const request = db
      .transaction(LISTS.store)
      .objectStore(LISTS.store)
      .get(listKey(person, name));
    request.onsuccess = () => {
      const value = request.result as LabCatalogue | undefined;
      resolve(value && Array.isArray(value.foods) ? value : null);
      db.close();
    };
    request.onerror = () => {
      resolve(null);
      db.close();
    };
  });
}

export async function writeCachedCatalogue(
  person: string,
  name: string,
  value: LabCatalogue,
) {
  const db = await open();
  if (!db) return;
  const tx = db.transaction(LISTS.store, 'readwrite');
  // Asked at the last moment: this person may have signed out in another tab while the list was on its way.
  if (stillFor(person))
    tx.objectStore(LISTS.store).put(value, listKey(person, name));
  tx.oncomplete = () => db.close();
  tx.onerror = () => db.close();
}
