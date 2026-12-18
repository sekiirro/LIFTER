'use client';

import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { EmptyState } from '../ui/States';

export function OwnerHomeEmpty() {
  const { messages } = useLocaleMessages();
  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
      <EmptyState title={messages['wo.noWorkspace']} />
    </main>
  );
}
