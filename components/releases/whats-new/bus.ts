'use client';

/* The entry in a menu and the panel it opens live in different parts of each app; this is all they share. */
import { useEffect, useSyncExternalStore } from 'react';

type News = { on: boolean; count: number };
const NONE: News = { on: false, count: 0 };
let news: News = NONE;
const heard = new Set<() => void>();
export const tellNews = (next: News) => {
  if (next.on === news.on && next.count === news.count) return;
  news = next;
  heard.forEach((f) => f());
};
/** `on` is false where this person must not have What's New at all: then no app shows an entry. */
export const useNews = () =>
  useSyncExternalStore(
    (f) => {
      heard.add(f);
      return () => heard.delete(f);
    },
    () => news,
    () => NONE,
  );

/** One press of the entry, and what gets the focus back afterwards. */
export type Asked = { from: HTMLElement | null };
const OPEN = 'lifter:whats-new';
const SOON = 'lifter:whats-new:soon';
export const openNews = (from?: HTMLElement | null) =>
  window.dispatchEvent(new CustomEvent(OPEN, { detail: from ?? null }));
export function whenAsked(open: (a: Asked) => void, soon: () => void) {
  const on = (e: Event) =>
    open({
      from:
        ((e as CustomEvent).detail as HTMLElement | null) ??
        (document.activeElement as HTMLElement | null),
    });
  window.addEventListener(OPEN, on);
  window.addEventListener(SOON, soon);
  return () => {
    window.removeEventListener(OPEN, on);
    window.removeEventListener(SOON, soon);
  };
}
/** The entry is in view, so the panel is fetched before it is pressed. */
export const useSoon = (on: boolean) =>
  useEffect(() => void (on && window.dispatchEvent(new Event(SOON))), [on]);
