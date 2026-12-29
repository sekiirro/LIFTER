'use client';

/**
 * What the look editor needs, whoever opens it: the workspace, its published look, one person's draft, and where both
 * are kept. The studio fills it from its own store, Settings for the owner of one workspace. The editor never asks who
 * is signed in; it asks what this person may change.
 */
import { createContext, useContext } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { Look } from '../../../lib/platform-owner/workspace-studio-model';
import { useDeckPage } from '../deck/context';
import type { LookPort, Part } from './look-port';
import type { SaveResult } from './store';
import { words, type Words } from './words';

export type Desk = {
  ws: { id: string; label: string };
  /** The server's clock when the look was read. */
  now: number;
  /** What is published. */
  look: Look;
  port: LookPort;
  /** Runs a save and reads the look again. The answer comes once the new look is here. */
  commit: (save: () => Promise<SaveResult>) => Promise<SaveResult>;
  /** The newest reading, for the moment right after a save, before the page has drawn it. */
  latest: () => Look;
  /** This person's own changes, in the editor's own shape. undefined: none. */
  draft: unknown;
  setDraft: (next: unknown) => void;
  /** What this person kept earlier and has not published. */
  kept?: Kept;
  /** Whether a part is this person's to change. Left out: all of them. */
  can?: (part: Part) => boolean;
};
/** `to`: words, a colour, the address of a picture, or null for none. `seen`: the version it was changed over. */
export type Kept = Readonly<Record<Part, { to: string | null; seen: number }>>;

export const DeskContext = createContext<Desk | null>(null);
export function useDesk() {
  const desk = useContext(DeskContext);
  if (!desk) throw new Error('A look editor without its desk');
  return desk;
}

/** The studio's words in the page's language, on any page. */
export function useWords(): { locale: Locale; w: Words } {
  const locale = useDeckPage().locale as Locale;
  return { locale, w: words(locale) };
}
