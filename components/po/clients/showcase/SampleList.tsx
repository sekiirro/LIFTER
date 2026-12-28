'use client';

/** The list as each reader's page draws it today. */
import { Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { clientsTableCopy } from '../../../../lib/client-directory/table-copy';
import { ClientsEmptyState } from '../../../clients-table/ClientsEmptyState';
import { ClientsLoadError } from '../../../clients-table/ClientsLoadError';
import { ClientsTable } from '../../../clients-table/ClientsTable';
import { buttonVariants } from '../../../ds/Button';
import { PageHeader } from '../../../ds/PageHeader';
import { useShellCopy } from '../../../shell/wo/hooks';
import { Directory } from '../Directory';
import type { readList } from './read';
import type { Reader } from './scenes';

export function SampleList({
  reader,
  ...read
}: { reader: Reader } & ReturnType<typeof readList>) {
  const { locale, m } = useShellCopy(),
    { address, start, options, ws } = read;
  if (reader === 'po') return <Directory {...read} preferences={null} />;
  /* app/(app)/(gated)/clients/page.tsx, the owner's part, as it was at ed9c269a. */
  return (
    <main
      className="w-full min-w-0 space-y-4 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14"
      data-tour="wo-clients-title"
    >
      <PageHeader
        icon={<Users />}
        title={clientsTableCopy(locale).title}
        subtitle={<bdi>{ws!.name}</bdi>}
        actions={
          <Link
            className={buttonVariants({ variant: 'filled', size: 'md' })}
            href={`/clients/add?workspace=${ws!.id}`}
          >
            <Plus size={16} aria-hidden />
            {m['staff.clientDirectory.add']}
          </Link>
        }
      />
      {!start ? (
        <ClientsLoadError locale={locale} />
      ) : !start.rows.length ? (
        <ClientsEmptyState locale={locale} workspaceId={ws!.id} canAdd />
      ) : (
        <ClientsTable
          key={ws!.id}
          viewer={null}
          rows={start.rows}
          nextCursor={start.cursors[1] ?? null}
          locale={locale}
          workspaceId={ws!.id}
          sort={address.sort}
          initialStatus={address.filters.status}
          expiringHours={address.within}
          canAdd
          filterOptions={options}
          initialTrainerFacets={{
            status: 'ok',
            trainers: options.trainers,
            unassignedCount: options.unassigned,
          }}
        />
      )}
    </main>
  );
}
