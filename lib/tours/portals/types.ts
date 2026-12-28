import type { Bilingual, Portal } from '../../platform-owner/releases';

export const n = (en: string, ar: string): Bilingual => ({ en, ar });

export type Press =
  /** Goes to another page of the same portal. */
  | { to: string }
  /** Opens or switches something on the same page. */
  | 'here';

export type Place = {
  /** In the words the page itself uses, in both languages. */
  name: Bilingual;
  /**
   * An allow-list. Only controls that move around the app or open a menu have it: pressing them changes no data. A
   * list or a card never has it, because it holds buttons that do (decline, record a payment, save).
   */
  press?: Press;
  /** Holds buttons that change real data: explained, never pressed. */
  holdsActions?: true;
};

export type PortalPage = {
  /** The real address in the app. This is what a tour stores. */
  path: string;
  /** The same page on made-up data, for pointing and playing. It has to draw the real components. */
  preview: string | null;
  /** Other addresses the sample's own menu uses for this page. */
  previewAlso?: readonly string[];
  name: Bilingual;
  /** Shows other things at another hour. Another look alone is then no reason to capture it again. */
  clock?: true;
  /** Three to six names this page promises to keep. Capturing fails when one of them is gone. */
  keeps: readonly string[];
};

export type PortalTours = {
  portal: Portal;
  name: Bilingual;
  /** The screen its people use most: a new tour opens on it. */
  home: 'desktop' | 'phone';
  pages: readonly PortalPage[];
  /** By the element's stable `data-tour` name (PC-TOUR-1). One without an entry is called by what is written on it. */
  places: Readonly<Record<string, Place>>;
  /** Old name to new name of the same part. Saved tours follow by themselves; nobody has to repair them. */
  renamed: Readonly<Record<string, string>>;
  /** Another part does this job now. Offered to the owner as a repair, never applied by itself. */
  replaced: Readonly<Record<string, string>>;
};
