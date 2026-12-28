import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import {
  pageLabel,
  placeFrom,
} from '../../../../../../components/po/deck/core';

/** The three money pages are drawn by the layout. Any other place the shell links to is only named. */
export default async function PoFinanceShowcasePage({
  params,
}: {
  params: Promise<{ rest?: string[] }>;
}) {
  const { rest = [] } = await params;
  const { key } = placeFrom(`/${rest.join('/')}`, new URLSearchParams());
  if (
    !rest.length ||
    key === 'reports' ||
    key === 'payments' ||
    key === 'payroll'
  )
    return null;
  return <FixturePage title={pageLabel(key, 'en')} />;
}
