import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import {
  pageLabel,
  placeFrom,
} from '../../../../../../components/po/deck/core';

/** The leaderboard is drawn by the layout. Any other place the shell links to is only named. */
export default async function PoLeaderboardShowcasePage({
  params,
}: {
  params: Promise<{ rest?: string[] }>;
}) {
  const { rest = [] } = await params;
  const { key } = placeFrom(`/${rest.join('/')}`, new URLSearchParams());
  if (!rest.length || key === 'leaderboard') return null;
  return <FixturePage title={pageLabel(key, 'en')} />;
}
