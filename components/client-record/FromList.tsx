'use client';
import { useEffect } from 'react';

/** Tells the owner's list who was on the screen last and that something may have changed, so it finds the row again and asks once more. */
export function FromList({ client }: { client: string }) {
  useEffect(() => {
    sessionStorage.setItem('clients:last', client);
    sessionStorage.setItem('clients:stale', '1');
  }, [client]);
  return null;
}
