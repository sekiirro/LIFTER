'use client';

import { useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { TrainerReassign } from '../../../components/clients-table/TrainerReassign';
import { clientsActionsCopy } from '../../../lib/client-directory/table-actions-copy';
import { clientsTableCopy } from '../../../lib/client-directory/table-copy';

const TRAINERS = [
  { id: 't1', name: 'Karim Mahmoud' },
  { id: 't2', name: 'Yasmin Ali' },
  { id: 't3', name: 'Salma Ibrahim' },
  { id: 't4', name: 'Omar Hassan' },
];

export function TrainerReassignFixture({ locale }: { locale: Locale }) {
  const [current, setCurrent] = useState<{ id: string; name: string } | null>(
    TRAINERS[0]!,
  );
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col gap-4 p-8">
      <h1 className="text-title-2 font-semibold">C03 trainer reassignment</h1>
      <div className="flex items-center gap-4 rounded-lg bg-secondary p-4">
        <span>Sara Ali</span>
        <TrainerReassign
          clientName="Sara Ali"
          currentName={current?.name ?? null}
          currentId={current?.id ?? null}
          trainers={TRAINERS}
          copy={clientsActionsCopy(locale)}
          unassignedLabel={clientsTableCopy(locale).unassigned}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          onPick={async (trainer) => {
            setCurrent(trainer);
            return true;
          }}
        />
      </div>
    </main>
  );
}
