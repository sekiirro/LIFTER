import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { ChooseWorkspace } from '../../../../../../components/po/deck/ChooseWorkspace';
import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import {
  altitude,
  pageLabel,
  placeFrom,
} from '../../../../../../components/po/deck/core';
import type { PoDestination } from '../../../../../../lib/platform-owner/navigation';
import { Showcase } from '../../../../../../components/po/packages/range/Showcase';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../lib/design/preferences';

type Query = Record<string, string | string[] | undefined>;

export default async function PoDeckFixturesPage({
  params,
  searchParams,
}: {
  params: Promise<{ rest?: string[] }>;
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const at = placeFrom(
    `/${((await params).rest ?? []).join('/')}`,
    new URLSearchParams(
      typeof query.workspace === 'string' ? { workspace: query.workspace } : {},
    ),
  );
  if (altitude(at.key) === 'needs' && !at.ws)
    return <ChooseWorkspace page={at.key as PoDestination} />;
  if ((at.key === 'approvals' || at.key === 'payments') && !at.ws)
    return <ChooseWorkspace page={at.key} />;
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const pages: Partial<Record<typeof at.key, () => ReactNode>> = {
    packages: () => <Showcase locale={locale} state="full" />,
  };
  return pages[at.key]?.() ?? <FixturePage title={pageLabel(at.key, 'en')} />;
}
