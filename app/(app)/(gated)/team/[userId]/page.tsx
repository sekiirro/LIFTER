import { notFound } from 'next/navigation';
import { PersonDetail } from '../../../../../components/po/team/PersonDetail';
import { loadPersonDetail } from '../../../../../lib/platform-owner/team.server';

/** Platform Owner person detail (P7-2). Other roles never reach a person page. */
export default async function PersonPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const result = await loadPersonDetail((await params).userId);
  if (result.status === 'not_found' || result.status === 'not_permitted')
    notFound();
  if (result.status !== 'ok') throw new Error('person_unavailable');
  return <PersonDetail detail={result.detail} />;
}
