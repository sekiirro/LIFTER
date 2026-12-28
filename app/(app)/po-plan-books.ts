'use server';

/** What the plan books of a workspace can be asked. The database keeps the rules: Platform Owner only, and never over a newer draft. */
import { ARTWORK_BUCKET, artworkSrc } from '../../lib/documents/artwork.server';
import type { Problem } from '../../lib/documents/own-design';
import {
  checkOriginal,
  checkPage,
} from '../../lib/documents/own-design.server';
import {
  docErrorCode,
  platformOwnerDocClient,
} from '../../lib/documents/settings.server';
import type { ArtworkPage } from '../../lib/documents/types';
import { validateDocumentConfig } from '../../lib/documents/validation';
import type {
  BooksAnswer,
  BooksReading,
  OwnDesign,
} from '../../components/po/documents/port';
import { isUuid } from '../../lib/registration-links/validation';

const revisionOf = (v: unknown) =>
  Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : null;
const no = (code: 'stale' | 'failed'): BooksAnswer => ({ ok: false, code });

/** null: the question was not answered, or not answered in a way this code knows. Never a default that looks like a choice. */
export async function readBooksAction(
  workspaceId: string,
): Promise<BooksReading | null> {
  if (!isUuid(workspaceId)) return null;
  const client = await platformOwnerDocClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_document_draft_read', {
    workspace_id: workspaceId,
  });
  if (error || !data || typeof data !== 'object') return null;
  const row = data as {
    revision?: unknown;
    hasDraft?: unknown;
    config?: unknown;
    published?: { config?: unknown } | null;
  };
  const revision = revisionOf(row.revision);
  const draft =
    row.hasDraft === true ? validateDocumentConfig(row.config) : null;
  const live = row.published
    ? validateDocumentConfig(row.published.config)
    : null;
  if (
    revision === null ||
    (row.hasDraft === true && !draft) ||
    (row.published && !live)
  )
    return null;
  return { revision, draft, live };
}

export async function saveBooksAction(
  workspaceId: string,
  expected: number,
  config: unknown,
): Promise<BooksAnswer> {
  const parsed = validateDocumentConfig(config);
  if (!isUuid(workspaceId) || revisionOf(expected) === null || !parsed)
    return no('failed');
  const client = await platformOwnerDocClient();
  if (!client) return no('failed');
  const { data, error } = await client.rpc('po_document_draft_save', {
    workspace_id: workspaceId,
    expected_revision: expected,
    config: parsed,
  });
  if (error) return no(docErrorCode(error) === 'stale' ? 'stale' : 'failed');
  const revision = revisionOf(data);
  return revision === null ? no('failed') : { ok: true, revision };
}

export async function publishBooksAction(
  workspaceId: string,
  expected: number,
): Promise<BooksAnswer> {
  if (!isUuid(workspaceId) || revisionOf(expected) === null)
    return no('failed');
  const client = await platformOwnerDocClient();
  if (!client) return no('failed');
  const { error } = await client.rpc('po_document_publish', {
    workspace_id: workspaceId,
    expected_revision: expected,
  });
  if (error) return no(docErrorCode(error) === 'stale' ? 'stale' : 'failed');
  /* The answer counts publications. The draft keeps the revision it had. */
  return { ok: true, revision: expected };
}

/* ------------------------------------------- a workspace's own design, from a PDF

   Every one of these asks for the Platform Owner here, and the database and the storage policies ask again. What the page says
   about a file is never believed: the server measures and checks each one itself. */

/** The designs of a workspace that can be chosen, the newest first. */
export async function readDesignsAction(
  workspaceId: string,
): Promise<OwnDesign[] | null> {
  if (!isUuid(workspaceId)) return null;
  const client = await platformOwnerDocClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_book_artworks_read', {
    workspace_id: workspaceId,
  });
  if (error || !Array.isArray(data)) return null;
  return (data as Record<string, unknown>[]).map((row) => {
    const id = String(row.id);
    return {
      id,
      fileName: String(row.fileName),
      addedAt: String(row.addedAt),
      original: `/api/book-artwork/${id}/original`,
      artwork: {
        id,
        pages: (row.pages as Omit<ArtworkPage, 'src'>[]).map((p, i) => ({
          role: p.role,
          area: p.area,
          ink: p.ink,
          src: artworkSrc(id, i + 1),
        })),
      },
    };
  });
}

/** Makes room for a design. Nobody can choose it before all its files have arrived. */
export async function beginDesignAction(
  workspaceId: string,
  fileName: string,
  pages: Omit<ArtworkPage, 'src'>[],
): Promise<string | null> {
  if (
    !isUuid(workspaceId) ||
    typeof fileName !== 'string' ||
    !Array.isArray(pages) ||
    pages.length > 4
  )
    return null;
  const client = await platformOwnerDocClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_book_artwork_begin', {
    workspace_id: workspaceId,
    file_name:
      fileName
        .replace(/[\p{Cc}/\\]+/gu, ' ')
        .trim()
        .slice(0, 160) || 'design.pdf',
    pages: pages.map(({ role, area, ink }) => ({ role, area, ink })),
  });
  return !error && typeof data === 'string' ? data : null;
}

/** One file of it: 0 is the PDF, then its pages as pictures. */
export async function sendDesignFileAction(
  form: FormData,
): Promise<{ ok: true } | { ok: false; problem: Problem | null }> {
  const no = (problem: Problem | null = null) => ({
    ok: false as const,
    problem,
  });
  const workspaceId = form.get('workspace');
  const design = form.get('design');
  const page = Number(form.get('page'));
  const pages = Number(form.get('pages'));
  const file = form.get('file');
  if (
    !isUuid(workspaceId) ||
    !isUuid(design) ||
    !Number.isInteger(pages) ||
    pages < 2 ||
    pages > 4 ||
    !Number.isInteger(page) ||
    page < 0 ||
    page > pages ||
    !(file instanceof Blob)
  )
    return no();
  /* Who is asking comes before the work of reading the file. */
  const client = await platformOwnerDocClient();
  if (!client) return no();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = page ? checkPage(bytes) : checkOriginal(bytes, pages);
  if (!checked) return no({ code: 'broken' });
  if ('code' in checked) return no(checked);
  const { data: object, error } = await client.rpc('po_book_artwork_expect', {
    workspace_id: workspaceId,
    artwork_id: design,
    page,
    sha256: checked.sha256,
    bytes: checked.bytes.byteLength,
    content_type: checked.contentType,
    width: checked.width,
    height: checked.height,
  });
  if (error || typeof object !== 'string') return no();
  const put = await client.storage
    .from(ARTWORK_BUCKET)
    .upload(object, checked.bytes, {
      contentType: checked.contentType,
      upsert: false,
    });
  /* Sent twice because the first answer got lost: it is there, and the last step compares its size and kind. */
  if (put.error && !/exists|duplicate/i.test(put.error.message)) return no();
  return { ok: true };
}

export async function finishDesignAction(
  workspaceId: string,
  design: string,
): Promise<boolean> {
  if (!isUuid(workspaceId) || !isUuid(design)) return false;
  const client = await platformOwnerDocClient();
  if (!client) return false;
  const { data, error } = await client.rpc('po_book_artwork_finish', {
    workspace_id: workspaceId,
    artwork_id: design,
  });
  return !error && data === true;
}

export async function putAwayDesignAction(
  workspaceId: string,
  design: string,
): Promise<'ok' | 'in_use' | 'failed'> {
  if (!isUuid(workspaceId) || !isUuid(design)) return 'failed';
  const client = await platformOwnerDocClient();
  if (!client) return 'failed';
  const { data, error } = await client.rpc('po_book_artwork_put_away', {
    workspace_id: workspaceId,
    artwork_id: design,
  });
  if (error) return error.code === '55006' ? 'in_use' : 'failed';
  return data === true ? 'ok' : 'failed';
}

/** The address of a workspace's own sign-in page. */
export async function signInAddressAction(
  workspaceId: string,
): Promise<string | null> {
  if (!isUuid(workspaceId)) return null;
  const client = await platformOwnerDocClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_login_draft_read', {
    workspace_id: workspaceId,
  });
  const token =
    !error && data && typeof data === 'object'
      ? (data as { entryToken?: unknown }).entryToken
      : null;
  return typeof token === 'string' && token
    ? `/login?entry=${encodeURIComponent(token)}`
    : null;
}
