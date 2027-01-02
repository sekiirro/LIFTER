import { TpSamplePage } from '../../../../../../components/po/deck-showcase/TpSamplePage';

export default async function CoachFramePage({
  params,
}: {
  params: Promise<{ case: string; rest?: string[] }>;
}) {
  const { case: kind, rest = [] } = await params;
  if (kind.startsWith('slow')) await new Promise((r) => setTimeout(r, 4000));
  return <TpSamplePage path={rest} />;
}
