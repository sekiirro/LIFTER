/**
 * What The Line is told about its reader. The board, its movement, its keys and its cards are one for every owner; what
 * differs is said here, so nothing in the board asks who is looking (the Deck does the same, deck/plan.ts).
 */
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { LineCopy } from './copy';
import type { Item, Kind } from './model';
import type { By, Group } from './order';

/**
 * How a bar is drawn. `cloth`: the reader's own turn. `other`: somebody else's turn. `wash`: worth
 * knowing, and the reader's own to follow. `note`: worth knowing, nobody's turn here.
 * `ahead`: still to come. `pin`: how things are now.
 */
export type Look = 'cloth' | 'other' | 'wash' | 'note' | 'ahead' | 'pin';
/** A day to come: how far along the space right of now, 0 to 1. */
export type Bead = { to: number; n?: number; hot?: boolean };
export type Place = {
  name: string;
  /** Said before a name so short that it would look like a button. */
  word?: string;
  tile: (size: number) => ReactNode;
};
export type LinePlan = {
  /** The kinds in their order. */
  order: readonly Kind[];
  /** The kinds the reader can filter by. */
  chips: readonly Kind[];
  icons: Partial<Record<Kind, LucideIcon>>;
  words: (locale: Locale) => LineCopy;
  /** How it is gathered at first. */
  by: By;
  byIcon: LucideIcon;
  /** Gathered by place: whether the longest wait goes first there, whatever its kind. */
  oldestFirst?: boolean;
  /** Gathered by place: the order of the places, when it is not that of their items. */
  places?: (a: Group, b: Group) => number;
  look: (i: Item) => Look;
  /** What it adds to the numbers. 0: it is not waiting for anybody. */
  size: (i: Item) => number;
  /** Whether one number may stand for everything. Where several people share the work, it may not. */
  sums: boolean;
  /** The reader's own turn: the first number, and the longest wait that is offered. */
  mine: (i: Item) => boolean;
  /** Said beside the first number. */
  others?: (
    items: readonly Item[],
    locale: Locale,
  ) => { text: string; hint: string } | null;
  /** Names the longest wait. null: only its length is said. */
  names?: (i: Item, locale: Locale) => string | null;
  /** When it comes, for something that is not waiting yet. */
  comes: (i: Item) => number | null;
  ahead: (i: Item, now: number) => readonly Bead[];
  /** In a few words beside the label. null: the length of the wait. */
  aside?: (i: Item, now: number, locale: Locale) => string | null;
  /** The bell's group, for its way here. */
  bell: (kind: Kind) => string | undefined;
  /** A hook: it may ask the frame. */
  usePlace: (i: Item) => Place;
  /** Instead of what was checked, where there is nothing yet that could wait. null: the usual words. */
  Empty?: () => ReactNode;
  /** What opens, for the kinds only this reader has. */
  Card?: (p: { item: Item }) => ReactNode;
};
