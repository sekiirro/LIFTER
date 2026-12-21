import { notFound } from 'next/navigation';
import { BookPreview } from '../../../../components/documents/core/BookPreview';
import {
  SAMPLE_NUTRITION_BOOK,
  SAMPLE_WORKOUT_BOOK,
  SAMPLE_WORKSPACE_NAME,
} from '../../../../lib/documents/fixtures';
import { getTemplate } from '../../../../lib/documents/registry';
import { isValidTemplateId } from '../../../../lib/documents/validation';
import type {
  DocumentKind,
  DocumentLocale,
  DocumentTemplateId,
} from '../../../../lib/documents/types';

export const dynamic = 'force-dynamic';

/**
 * Dev-only visual parity showcase for the LIFTER Document Engine (Pulse / Spectrum / Elite).
 * Unavailable in production builds.
 */
export default async function DevDocumentsPage({
  searchParams,
}: {
  searchParams?: Promise<{
    template?: string;
    kind?: string;
    locale?: string;
    accent?: string;
  }>;
}) {
  if (process.env.NODE_ENV === 'production') notFound();
  const query = (await searchParams) ?? {};
  const template: DocumentTemplateId = isValidTemplateId(query.template)
    ? query.template
    : 'pulse';
  const kind: DocumentKind = query.kind === 'workout' ? 'workout' : 'nutrition';
  const locale: DocumentLocale = query.locale === 'ar' ? 'ar' : 'en';
  const accent =
    typeof query.accent === 'string' && /^#[0-9a-f]{6}$/i.test(query.accent)
      ? query.accent.toUpperCase()
      : getTemplate(template).defaultAccent;

  return (
    <BookPreview
      nutrition={SAMPLE_NUTRITION_BOOK}
      workout={SAMPLE_WORKOUT_BOOK}
      workspaceName={SAMPLE_WORKSPACE_NAME}
      initialTemplate={template}
      initialKind={kind}
      initialLocale={locale}
      initialAccent={accent}
    />
  );
}
