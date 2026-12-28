/** Small on-device cache for the food catalogue, so opening a second client does not fetch it again. */
import type { LabCatalogue } from '../../../../lib/nutrition-lab/types';

const DB = 'lifter-nutrition-lab';
const STORE = 'catalogue';

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Catalogue content is the same for every coach; the workspace key only keeps sign-ins apart. */
export async function readCachedCatalogue(key: string) {
  const db = await open();
  if (!db) return null;
  return new Promise<LabCatalogue | null>((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(key);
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

export async function writeCachedCatalogue(key: string, value: LabCatalogue) {
  const db = await open();
  if (!db) return;
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(value, key);
  tx.oncomplete = () => db.close();
  tx.onerror = () => db.close();
}
