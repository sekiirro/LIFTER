import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  documentExportContextOrNull,
  resolveDocumentExportContext,
} from '../../../lib/documents/metadata.server';
import {
  DocumentConfigUnavailable,
  readPublishedDocumentConfig,
} from '../../../lib/documents/settings.server';
import { DEFAULT_DOCUMENT_CONFIG } from '../../../lib/documents/validation';

vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ getActor: vi.fn() }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: vi.fn(),
}));

type Answer = { data: unknown; error: unknown };
const WS = '11111111-1111-4111-8111-111111111111';
const ART = '22222222-2222-4222-8222-222222222222';
/** Answers in turn; the last one again and again. */
const clientOf = (answers: Record<string, Answer[]>) => {
  const asked: string[] = [];
  const client = {
    rpc: (name: string) => {
      asked.push(name);
      const all = answers[name] ?? [{ data: null, error: { code: 'x' } }];
      return Promise.resolve(all.length > 1 ? all.shift()! : all[0]!);
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: { name: 'Nile' } }),
        }),
      }),
    }),
  };
  return { client: client as unknown as SupabaseClient, asked };
};
const failed: Answer = { data: null, error: { code: '57014' } };
const published = {
  ...DEFAULT_DOCUMENT_CONFIG,
  nutrition: { ...DEFAULT_DOCUMENT_CONFIG.nutrition, templateId: 'elite' },
};
const own = {
  ...DEFAULT_DOCUMENT_CONFIG,
  nutrition: {
    edition: 2,
    templateId: 'own',
    colorMode: 'workspace',
    accentColor: null,
    artwork: ART,
  },
};
const read = (answers: Answer[]) =>
  readPublishedDocumentConfig(
    clientOf({ document_config_current_read: answers }).client,
    WS,
  );
const export_ = (answers: Record<string, Answer[]>) => ({
  client: clientOf(answers).client,
  workspaceId: WS,
  kind: 'nutrition' as const,
  requestedLocale: 'en' as const,
});

describe('the published configuration', () => {
  it('is LIFTER’s new book where nothing was ever published', async () => {
    const c = await read([{ data: null, error: null }]);
    expect(c).toBe(DEFAULT_DOCUMENT_CONFIG);
    expect([c.schemaVersion, c.nutrition.edition, c.workout.edition]).toEqual([
      2, 2, 2,
    ]);
  });
  it('asks again after one failure', async () =>
    expect(await read([failed, { data: published, error: null }])).toEqual(
      published,
    ));
  it('is never replaced by another design', async () => {
    await expect(read([failed])).rejects.toThrow(DocumentConfigUnavailable);
    await expect(
      read([{ data: { ...published, schemaVersion: 9 }, error: null }]),
    ).rejects.toThrow(DocumentConfigUnavailable);
  });
});

describe('a book to export', () => {
  it('never asks for the draft', async () => {
    const { client, asked } = clientOf({
      document_config_current_read: [{ data: published, error: null }],
    });
    const c = await resolveDocumentExportContext({
      client,
      workspaceId: WS,
      kind: 'nutrition',
      requestedLocale: 'ar',
    });
    expect(c.templateId).toBe('elite');
    expect(asked.filter((n) => n.includes('draft'))).toEqual([]);
  });
  it('is no book when the pages of an own design are missing', async () => {
    const input = () =>
      export_({
        document_config_current_read: [{ data: own, error: null }],
        book_artwork_read: [failed],
      });
    await expect(resolveDocumentExportContext(input())).rejects.toThrow(
      DocumentConfigUnavailable,
    );
    expect(await documentExportContextOrNull(input())).toBeNull();
  });
  it('is the own design when its pages are there', async () => {
    const at = (role: string) => ({
      role,
      area: [8, 9, 104, 182],
      ink: 'dark',
      object: `${WS}/${ART}/${role}.webp`,
      contentType: 'image/webp',
      bytes: 5,
    });
    const c = await documentExportContextOrNull(
      export_({
        document_config_current_read: [{ data: own, error: null }],
        book_artwork_read: [
          {
            data: {
              id: ART,
              workspaceId: WS,
              pages: [at('cover'), at('inside')],
            },
            error: null,
          },
        ],
      }),
    );
    expect(c?.templateId).toBe('own');
    expect(c?.artwork?.pages.map((p) => [p.role, p.src])).toEqual([
      ['cover', `/api/book-artwork/${ART}/1`],
      ['inside', `/api/book-artwork/${ART}/2`],
    ]);
    /* The colours are in the pictures, and so is the logo. */
    expect(c?.brand.logoUrl).toBeFalsy();
  });
  it('is never the own design of another workspace', async () => {
    const at = (role: string) => ({
      role,
      area: [8, 9, 104, 182],
      ink: 'dark',
      object: 'x',
      contentType: 'image/webp',
      bytes: 5,
    });
    const data = {
      id: ART,
      workspaceId: '33333333-3333-4333-8333-333333333333',
      pages: [at('cover'), at('inside')],
    };
    expect(
      await documentExportContextOrNull(
        export_({
          document_config_current_read: [{ data: own, error: null }],
          book_artwork_read: [{ data, error: null }],
        }),
      ),
    ).toBeNull();
  });
});
