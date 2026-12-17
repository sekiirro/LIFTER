import { cookies } from 'next/headers';
import { getMessages } from '../../lib/i18n';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';
import { ownerDestinations, type OwnerDestination } from './owner-navigation';
import { EmptyState } from '../ui/States';

export async function OwnerUnavailable({
  destination,
}: {
  destination: OwnerDestination;
}) {
  const messages = getMessages(
    parseLocale((await cookies()).get(LOCALE_COOKIE)?.value),
  );
  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-8">
      <h1 className="mb-6 text-2xl font-semibold">
        {messages[ownerDestinations[destination].label]}
      </h1>
      <EmptyState title={messages['wo.unavailable']} />
    </main>
  );
}
