import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { requireActor } from '../auth/actor';
import { fromOld } from './performance';

export type OldSearch = Promise<Record<string, string | string[] | undefined>>;

/** Where an address of the five pages before Performance leads now, with the workspace, month and person it named. */
export async function performanceAddress(
  page: string,
  search: OldSearch,
): Promise<string> {
  const query = await search;
  return fromOld(`/workforce${page}`, {
    get: (k) => (typeof query[k] === 'string' ? query[k] : null),
  })!;
}
/** The whole of such a page: only the Platform Owner had it, and nobody else learns that it was there. */
export async function toPerformance(page: string, search: OldSearch) {
  if ((await requireActor()).role !== 'platform_owner') notFound();
  redirect(await performanceAddress(page, search));
}
