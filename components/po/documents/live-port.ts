import {
  beginDesignAction,
  finishDesignAction,
  publishBooksAction,
  putAwayDesignAction,
  readBooksAction,
  readDesignsAction,
  saveBooksAction,
  sendDesignFileAction,
} from '../../../app/(app)/po-plan-books';
import type { BooksPort } from './port';

/** Once more, when the way there failed. What was refused is not asked again. */
const twice = async <T>(ask: () => Promise<T>): Promise<T | null> =>
  ask().catch(() => ask().catch(() => null));

export const livePort = (id: string): BooksPort => ({
  read: () => readBooksAction(id),
  save: (expected, config) => saveBooksAction(id, expected, config),
  publish: (expected) => publishBooksAction(id, expected),
  designs: () => readDesignsAction(id),
  addDesign: async (file, pages, step) => {
    const design = await twice(() =>
      beginDesignAction(
        id,
        file.name,
        pages.map(({ role, area, ink }) => ({ role, area: [...area], ink })),
      ),
    );
    if (!design) return { ok: false, problem: null };
    for (const [n, body] of [file, ...pages.map((p) => p.picture)].entries()) {
      const form = new FormData();
      form.set('workspace', id);
      form.set('design', design);
      form.set('page', String(n));
      form.set('pages', String(pages.length));
      form.set('file', body);
      const got = await twice(() => sendDesignFileAction(form));
      if (!got?.ok) return { ok: false, problem: got?.problem ?? null };
      step(n + 1);
    }
    return (await twice(() => finishDesignAction(id, design)))
      ? { ok: true, id: design }
      : { ok: false, problem: null };
  },
  putAwayDesign: async (design) =>
    (await twice(() => putAwayDesignAction(id, design))) ?? 'failed',
});
