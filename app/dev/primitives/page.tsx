import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  LOCALE_COOKIE,
  parseLocale,
  parseTheme,
  THEME_COOKIE,
} from '../../../lib/design/preferences';
import { PrimitivesPreview } from './PrimitivesPreview';

export default async function PrimitivesPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const locale = parseLocale(jar.get(LOCALE_COOKIE)?.value);
  return (
    <PrimitivesPreview
      theme={theme === 'system' ? 'dark' : theme}
      locale={locale}
    />
  );
}
