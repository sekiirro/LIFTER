'use client';

/** Results that were entered and not saved yet, per workspace, month and coach. They wait while another page of the view is open. */
import { useSyncExternalStore } from 'react';
import type { Written } from './store';

const all = new Map<string, Written>(),
  told = new Set<() => void>();
const hear = (f: () => void) => {
  told.add(f);
  return () => void told.delete(f);
};
/* Closing or reloading the page is the only way to lose them, so the browser asks first. */
const stay = (e: BeforeUnloadEvent) => e.preventDefault();
export const draftKey = (ws: string, month: string, who: string) =>
  `${ws}|${month}|${who}`;
export function putDraft(key: string, x: Written | null) {
  if (x) all.set(key, x);
  else all.delete(key);
  if (all.size) window.addEventListener('beforeunload', stay);
  else window.removeEventListener('beforeunload', stay);
  told.forEach((f) => f());
}
export const useDraft = (key: string) =>
  useSyncExternalStore(
    hear,
    () => all.get(key) ?? null,
    () => null,
  );
