import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { FileWaiting } from '../../../../../components/po/clients/Waiting';
import { RecordSkeleton } from '../../../../../components/client-record/RecordSkeleton';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { s91ShellAr } from '../../../../../lib/i18n/messages/s91-shell.ar';
import { s91ShellEn } from '../../../../../lib/i18n/messages/s91-shell.en';
import { ClientLoadingSkeleton } from '../../../clients/[clientId]/ClientLoadingSkeleton';

export default async function Loading() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const copy = locale === 'ar' ? s91ShellAr : s91ShellEn;
  return (
    <Suspense fallback={<RecordSkeleton label={copy.loadingPage} />}>
      <FileWaiting
        others={
          <ClientLoadingSkeleton label={copy.loadingPage} locale={locale} />
        }
      />
    </Suspense>
  );
}
