import { notFound, redirect } from 'next/navigation';
import {
  pageLabel,
  placeFrom,
} from '../../../../../../components/po/deck/core';
import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import {
  BOOK_SCENES,
  type BookScene,
} from '../../../../../../components/po/documents/scenes';
import { BooksStage } from '../../../../../../components/po/documents/Stage';

export const dynamic = 'force-dynamic';

/** /showcase/documents/{scene}/workspaces/ws-nile?section=documents. Nothing here is saved or sent. */
export default async function DocumentsShowcase({
  params,
  searchParams,
}: {
  params: Promise<{ scene: string; rest?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { scene, rest = [] } = await params;
  if (!(BOOK_SCENES as readonly string[]).includes(scene)) notFound();
  if (!rest.length)
    redirect(
      `/showcase/documents/${scene}/workspaces/ws-nile?section=documents`,
    );
  if (rest[0] === 'workspaces' && rest[1])
    return <BooksStage scene={scene as BookScene} ws={rest[1]} />;
  const { workspace } = await searchParams;
  const { key } = placeFrom(
    `/${rest.join('/')}`,
    new URLSearchParams(typeof workspace === 'string' ? { workspace } : {}),
  );
  return <FixturePage title={pageLabel(key, 'en')} />;
}
