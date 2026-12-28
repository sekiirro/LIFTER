/** Where the choices of a workspace's books live. The page talks to this, so the same page runs on the server or on nothing. */
import type { Problem } from '../../../lib/documents/own-design';
import type {
  ArtworkPage,
  BookArtwork,
  DocumentConfig,
} from '../../../lib/documents/types';

export type BooksReading = {
  revision: number;
  /** null before anybody chose anything. */
  draft: DocumentConfig | null;
  /** null before the first publication: clients get LIFTER's book. */
  live: DocumentConfig | null;
};
export type BooksAnswer =
  { ok: true; revision: number } | { ok: false; code: 'stale' | 'failed' };
/** A design of the workspace's own, made from an uploaded PDF. */
export type OwnDesign = {
  id: string;
  fileName: string;
  addedAt: string;
  artwork: BookArtwork;
  /** Where the uploaded file is kept, for the Platform Owner. */
  original: string | null;
};
/** One page of a PDF as this browser read it. */
export type NewPage = Omit<ArtworkPage, 'src'> & { picture: Blob };
export type AddAnswer =
  /** `problem` null: it did not get there, and trying again may help. */
  { ok: true; id: string } | { ok: false; problem: Problem | null };

export type BooksPort = {
  /** null: no answer. */
  read: () => Promise<BooksReading | null>;
  /** Nothing is written when somebody else wrote since `expected`. */
  save: (expected: number, config: DocumentConfig) => Promise<BooksAnswer>;
  /** Makes the saved draft what clients get. The draft and its revision stay as they are. */
  publish: (expected: number) => Promise<BooksAnswer>;
  /** null: no answer. The newest first. */
  designs: () => Promise<OwnDesign[] | null>;
  /** `step` counts the files that have arrived: the PDF, then its pages. */
  addDesign: (
    file: File,
    pages: NewPage[],
    step: (arrived: number) => void,
  ) => Promise<AddAnswer>;
  /** It leaves the studio. The file stays kept. */
  putAwayDesign: (id: string) => Promise<'ok' | 'in_use' | 'failed'>;
};
