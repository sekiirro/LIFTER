/**
 * What a client or the staff opens to read, print or save a plan. A book published with the first artwork stays in it;
 * everything published since is drawn by the second.
 */
import { lazy, type ComponentProps } from 'react';
import type {
  BookArtwork,
  DocumentDesignId,
  DocumentEdition,
} from '../../lib/documents/types';
import type { DocumentBookRenderer } from './DocumentBookRenderer';
import type { DocumentExportShell } from './core/DocumentExportShell';
import { FileName } from './FileName';

/* Two print sizes and two sets of styles must never meet on one page, so only the one that is used is loaded. */
const First = lazy(() => import('./FirstEdition'));
const Second = lazy(() => import('./books/Viewer'));

type Frame = Omit<ComponentProps<typeof DocumentExportShell>, 'children'>;
type Book = ComponentProps<typeof DocumentBookRenderer>;
/** The first edition knows LIFTER's three designs only. */
export type FirstEditionProps = Frame & Book;
export type ExportedBookProps = Frame &
  Omit<Book, 'templateId'> & {
    templateId: DocumentDesignId;
    /** The pages of the workspace's own design, with `templateId: 'own'`. */
    artwork?: BookArtwork | null;
  };
export function ExportedBook({
  edition,
  ...props
}: ExportedBookProps & { edition: DocumentEdition }) {
  const { templateId } = props;
  return (
    <>
      <FileName>{props.title}</FileName>
      {edition === 2 || templateId === 'own' ? (
        <Second {...props} />
      ) : (
        <First {...props} templateId={templateId} />
      )}
    </>
  );
}
