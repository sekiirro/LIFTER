'use client';

/*
 * What every sample page looked like when it was last captured (`npm run tours:capture`): its photographs, which parts
 * it holds and where they are. One file per portal, beside the photographs in public/platform-owner/tours/.
 *
 * The files are part of the build, so nothing waits for them; and each one is asked for again when the studio opens,
 * so captures that were retaken since show without building the studio again.
 */
import { useSyncExternalStore } from 'react';
import type { Portal } from '../../../lib/platform-owner/releases';
import type { Device } from '../../../lib/tours/health';
import client from '../../../public/platform-owner/tours/client.json';
import sales from '../../../public/platform-owner/tours/sales.json';
import trainer from '../../../public/platform-owner/tours/trainer.json';
import workspaceOwner from '../../../public/platform-owner/tours/workspace-owner.json';

/** x, y, width, height, and how many visible elements carry the name when it is more than one. */
type Box = number[] | null;
export type Entry = {
  /** Fingerprint of the photographs. */
  v: string;
  /** There is a second photograph, without the bar that stands on the bottom of the window. */
  bare?: number;
  /** How tall the page is. */
  h: Record<'en' | 'ar', number>;
  en: Record<string, Box>;
  ar: Record<string, Box>;
  /** What is written on parts that have no name in their portal's file. */
  said?: Record<string, { en: string; ar: string }>;
};
export type PortalCaptures = {
  portal: string;
  pages: Record<string, Partial<Record<Device, Entry>>>;
};

export const FILES = {
  trainer: 'trainer',
  client: 'client',
  workspace_owner: 'workspace-owner',
  sales: 'sales',
} as const satisfies Record<Portal, string>;

let all = {
  trainer,
  client,
  workspace_owner: workspaceOwner,
  sales,
} as unknown as Record<Portal, PortalCaptures>;
let turn = 0;
const heard = new Set<() => void>();

export const entryOf = (portal: Portal, path: string, device: Device) =>
  all[portal]?.pages[path]?.[device];

const whole = (c: unknown): c is PortalCaptures =>
  typeof c === 'object' &&
  c !== null &&
  typeof (c as PortalCaptures).pages === 'object' &&
  Object.values((c as PortalCaptures).pages).every((p) =>
    Object.values(p).every((e) => e && e.v && e.h && e.en && e.ar),
  );

/** Asks for the captures as they are on the server now. What cannot be read changes nothing. */
export async function refreshCaptures(ask: typeof fetch = fetch) {
  const got = await Promise.all(
    (Object.keys(FILES) as Portal[]).map(async (portal) => {
      try {
        const answer = await ask(
          `/platform-owner/tours/${FILES[portal]}.json`,
          { cache: 'no-cache' },
        );
        const now: unknown = answer.ok ? await answer.json() : null;
        return whole(now) && JSON.stringify(now) !== JSON.stringify(all[portal])
          ? ([portal, now] as const)
          : null;
      } catch {
        return null;
      }
    }),
  );
  const news = got.filter((g) => g !== null);
  if (!news.length) return false;
  all = { ...all, ...Object.fromEntries(news) };
  // Somebody who is writing keeps their place; what is drawn next is drawn from the new ones.
  if (document.activeElement?.matches('input, textarea')) return true;
  turn += 1;
  heard.forEach((tell) => tell());
  return true;
}

/** Goes up when newer captures arrived after the page was drawn. */
export const useCaptureTurn = () =>
  useSyncExternalStore(
    (tell) => {
      heard.add(tell);
      return () => void heard.delete(tell);
    },
    () => turn,
    () => 0,
  );
