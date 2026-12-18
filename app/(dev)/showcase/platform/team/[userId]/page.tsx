import { notFound } from 'next/navigation';
import { PersonDetail } from '../../../../../../components/po/team/PersonDetail';
import { showcasePerson } from '../../../../../../lib/platform-owner/fixtures';

/** Person detail preview: synthetic person; removing access is simulated. */
export default async function ShowcasePlatformPerson({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const detail = showcasePerson((await params).userId);
  if (!detail) notFound();
  return <PersonDetail detail={detail} preview />;
}
