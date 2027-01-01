'use client';

/*
 * P04c row Actions (CT-ACT-1/2): the pill control that replaces the Joined date on hover / focus (always visible on touch),
 * opening the C05 nested menu: Overview, Nutrition Lab, Workout Lab, Notes, Check-ins, Export -> kind -> format.
 */
import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, Ellipsis } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import type { ClientsActionsCopy } from '../../lib/client-directory/table-actions-copy';
import type { ClientsTableCopy } from '../../lib/client-directory/table-copy';
import { fill } from '../../lib/client-directory/table-copy';
import {
  type ExportFormat,
  type ExportKind,
  type RowActionTarget,
} from '../../lib/client-directory/export-client';
import { useListLook } from './list-look';
import NestedMenu, { type NestedMenuItem } from './NestedMenu';
import { exportKindItems, parseExportId } from './ExportMenu';

const TARGETS: { id: RowActionTarget; key: keyof ClientsActionsCopy['row'] }[] =
  [
    { id: 'overview', key: 'overview' },
    { id: 'nutrition', key: 'nutritionLab' },
    { id: 'workout', key: 'workoutLab' },
    { id: 'notes', key: 'notes' },
    { id: 'checkins', key: 'checkIns' },
  ];

export function RowActions({
  clientId,
  workspaceId = null,
  name,
  dir,
  copy,
  tableCopy,
  onExport,
  onOpenChange,
}: {
  clientId: string;
  workspaceId?: string | null;
  name: string;
  locale: Locale;
  dir: 'ltr' | 'rtl';
  copy: ClientsActionsCopy;
  tableCopy: ClientsTableCopy;
  /** Missing: this reader takes no plans out, so it isn't in the menu. */
  onExport?: (clientId: string, kind: ExportKind, format: ExportFormat) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const look = useListLook();
  const exports = !!onExport;
  const items = useMemo<NestedMenuItem[]>(
    () => [
      ...TARGETS.map(({ id, key }) => ({
        id: `go:${id}`,
        label: copy.row[key],
      })),
      ...(exports
        ? [
            {
              id: 'export',
              label: copy.row.export,
              items: exportKindItems(copy),
            },
          ]
        : []),
    ],
    [copy, exports],
  );
  return (
    <NestedMenu
      items={items}
      portal
      dir={dir}
      align="end"
      dim={false}
      rootTitle={copy.row.actions}
      triggerLabel={copy.row.actions}
      triggerAriaLabel={fill(copy.row.actionsFor, { name })}
      triggerClassName="ct-action"
      hideChevron
      triggerIcon={
        <>
          <ChevronDown aria-hidden="true" className="ct-action-icon" />
          {look.po && (
            <Ellipsis aria-hidden="true" className="ct-action-dots" />
          )}
        </>
      }
      backLabel={tableCopy.toolbar.back}
      emptyLabel={tableCopy.toolbar.nothingHere}
      onOpenChange={onOpenChange}
      onSelect={(item) => {
        const id = item.id ?? '';
        if (id.startsWith('go:')) {
          router.push(
            look.client(clientId, workspaceId, id.slice(3) as RowActionTarget),
          );
          return;
        }
        const parsed = parseExportId(id);
        if (parsed) onExport?.(clientId, parsed.kind, parsed.format);
      }}
    />
  );
}
