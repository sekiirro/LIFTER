/** The studio's pages as the address names them. Anything else is the first screen. */
export type Page = 'library' | 'edit' | 'answers' | 'send';
const VIEWS: readonly string[] = ['edit', 'answers', 'send'];
export const pageOf = (view: unknown): Page =>
  typeof view === 'string' && VIEWS.includes(view) ? (view as Page) : 'library';
