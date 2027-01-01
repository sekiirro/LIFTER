import { notFound } from 'next/navigation';
import { screen } from '../../../../../../components/tp/today/contract-sample';
import { LiveToday } from '../../../../../../components/tp/today/LiveToday';
import { isCase } from '../../../../../../components/tp/today/samples';
import { TodayShowcase } from '../../../../../../components/tp/today/Showcase';
import { TodayWaiting } from '../../../../../../components/tp/today/TodayWaiting';

export default async function TodayDPage({
  params,
  searchParams,
}: {
  params: Promise<{ case: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const day = (await params).case.split('-')[0]!;
  /* The real page on an answer in the shape of the contract; the check answers its further questions. */
  if (day === 'live') {
    /* As the real page: made anew for every address. */
    const { fails } = await searchParams;
    return <LiveToday ws="gym-helio" first={fails ? null : screen()} />;
  }
  if (day === 'waiting') return <TodayWaiting />;
  if (!isCase(day)) notFound();
  return <TodayShowcase kind={day} />;
}
