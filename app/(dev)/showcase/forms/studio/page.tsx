import { notFound } from 'next/navigation';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import { StudioFixture } from './StudioFixture';

export default async function FormsStudioFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ locale?: string; state?: string }>;
}) {
  if (process.env.NODE_ENV !== 'development' || !isShowcaseEnabled(process.env))
    notFound();
  const { locale, state } = await searchParams;
  return (
    <StudioFixture
      key={state ?? 'ready'}
      locale={locale === 'ar' ? 'ar' : 'en'}
      state={state}
    />
  );
}
