import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { S14ConsentDemo } from '../../../../../components/forms/S14ConsentDemo';
import { BrandScope } from '../../../../../components/ui/BrandScope';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import { policySections } from '../../../../../lib/forms/policy-sections';

export default async function S14ConsentShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ brand?: string; welcome?: string; health?: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const query = await searchParams;
  const preferences = await cookies();
  const locale = parseLocale(preferences.get(LOCALE_COOKIE)?.value);
  const report = await readFile(
    join(process.cwd(), 'specs/015-forms-intake/reports/S14-terms-draft.md'),
    'utf8',
  );
  const demo = (
    <S14ConsentDemo
      locale={locale}
      sections={policySections(report, locale)}
      view={
        query.welcome === '1'
          ? 'welcome'
          : query.health === '1'
            ? 'health'
            : 'terms'
      }
    />
  );
  return query.brand === 'sample' ? (
    <BrandScope color="#7C3AED">{demo}</BrandScope>
  ) : (
    demo
  );
}
