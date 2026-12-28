import { cookies } from 'next/headers';
import { ChooseWorkspace } from '../../../../../../components/po/deck/ChooseWorkspace';
import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import { Showcase } from '../../../../../../components/po/packages/range/Showcase';
import type { State } from '../../../../../../components/po/packages/range/sample';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../lib/design/preferences';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ state: string; rest?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { state, rest } = await params;
  if (rest?.[0] !== 'packages')
    return <FixturePage title={rest?.join(' / ') ?? 'Home'} />;
  if (!(await searchParams).workspace)
    return <ChooseWorkspace page="packages" />;
  return (
    <Showcase
      locale={parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)}
      state={state as State}
    />
  );
}
