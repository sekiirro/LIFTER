import type {
  Look,
  StudioModel,
} from '../../../lib/platform-owner/workspace-studio-model';

/** A part of the look that is published on its own: colour, corners, tone, signin, nameEn, nameAr, altEn, altAr, img:<place>. */
export type Part = string;
export type PartChange = {
  part: Part;
  to: string | null;
  /** The version this page was showing. */
  seen: number;
};
export type Other = { part: Part; name: string; at: string };
export type LookAnswer =
  /** `kept`: parts somebody else published since this page was read. They were not touched. */
  | { status: 'ok'; kept: Other[] }
  /** Somebody else published the same part since. Nothing was written. */
  | { status: 'clash'; parts: Other[] }
  | { status: 'failed' };

/** Every part is written on its own, all of them together or none. Nobody else's draft is ever read here. */
export type LookPort = {
  /** The address of the stored picture, or null. */
  upload(
    slot: string,
    file: File,
    /** Somebody has just said that this banner shows no prices, offers or contact details. */
    identityOnly: boolean,
  ): Promise<string | null>;
  /** `seen`: the version of every part the page was showing. */
  publish(
    changes: PartChange[],
    seen: Readonly<Record<string, number>>,
  ): Promise<LookAnswer>;
  /** Keeps this person's changes for later, for their eyes only. An empty list forgets them. Left out: they last as long as the page. */
  keep?(changes: PartChange[]): Promise<boolean>;
  /** The published sign-in page, where there is a link to it. */
  signIn?(): Promise<string | null>;
};
/** The studio reads the look as part of everything else it shows. */
export type StudioLookPort = LookPort & {
  read(): Promise<StudioModel | null>;
  /** Only the look, to notice cheaply that somebody else published. */
  peek(): Promise<Look | null>;
};
