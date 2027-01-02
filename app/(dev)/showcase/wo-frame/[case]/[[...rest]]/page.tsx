import { OwnerSamplePage } from '../../../../../../components/po/deck-showcase/OwnerSamplePage';

export default async function OwnerFramePage({
  params,
}: {
  params: Promise<{ case: string; rest?: string[] }>;
}) {
  const { case: kind, rest = [] } = await params;
  if (kind.startsWith('slow')) await new Promise((r) => setTimeout(r, 4000));
  return <OwnerSamplePage path={rest} />;
}
