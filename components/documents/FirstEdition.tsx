import { DocumentExportShell } from './core/DocumentExportShell';
import { DocumentBookRenderer } from './DocumentBookRenderer';
import type { FirstEditionProps } from './ExportedBook';

export default function FirstEdition({
  title,
  revisionLabel,
  backHref,
  clientPreview,
  ...book
}: FirstEditionProps) {
  return (
    <DocumentExportShell
      locale={book.locale}
      title={title}
      revisionLabel={revisionLabel}
      backHref={backHref}
      clientPreview={clientPreview}
    >
      <DocumentBookRenderer {...book} />
    </DocumentExportShell>
  );
}
