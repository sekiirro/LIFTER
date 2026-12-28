'use client';

/* The room of the page while the programs are on their way. The editor lives at the same address and keeps its own. */
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import type { Locale } from '../../lib/design/preferences';
import { Waiting } from './find/Discover';

export function TemplatesLoading({
  locale: initial,
  editor,
}: {
  locale: Locale;
  editor: ReactNode;
}) {
  const { locale } = useLocaleMessages(initial);
  return useSearchParams().has('template') ? (
    editor
  ) : (
    <Waiting locale={locale} />
  );
}
