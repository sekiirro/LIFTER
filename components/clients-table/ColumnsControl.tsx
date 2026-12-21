'use client';

/*
 * C07 (ravikatiyar162 project-data-table, Columns control): outline "Columns" button with the Columns icon opening a
 * dropdown titled "Toggle columns" with one checkbox item per column, plus the P04b "Reset layout" action (CT-CTL-2).
 * `modal={false}` keeps the rest of the page out of aria-hidden (axe aria-hidden-focus) and unlocked; closes on outside press.
 * Same structure as the upstream demo (DropdownMenu + Label + Separator + CheckboxItems); Radix primitives, Apple tokens.
 * Delta table: components/vendor/ravikatiyar162__project-data-table/DELTA-P04.md
 */
import { DropdownMenu } from 'radix-ui';
import { Check, Columns3, RotateCcw } from 'lucide-react';
import type { ClientsColumnId } from '../../lib/client-directory/table-columns';
import { PINNED_COLUMN } from '../../lib/client-directory/table-layout';
import type { ClientsTableCopy } from '../../lib/client-directory/table-copy';

export function ColumnsControl<T extends string = ClientsColumnId>({
  columns,
  isVisible,
  onToggle,
  onReset,
  resetDisabled,
  copy,
  dir,
  pinnedColumn = PINNED_COLUMN as unknown as T,
  columnLabels,
}: {
  columns: readonly T[];
  isVisible: (id: T) => boolean;
  onToggle: (id: T, visible: boolean) => void;
  onReset: () => void;
  resetDisabled: boolean;
  copy: ClientsTableCopy;
  dir: 'ltr' | 'rtl';
  pinnedColumn?: T;
  columnLabels?: Record<T, string>;
}) {
  return (
    <DropdownMenu.Root dir={dir} modal={false}>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="ct-tool" data-testid="columns-trigger">
          <Columns3 aria-hidden="true" />
          <span>{copy.toolbar.columns}</span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="ct-menu"
          align={dir === 'rtl' ? 'start' : 'end'}
          sideOffset={6}
          collisionPadding={8}
        >
          <DropdownMenu.Label className="ct-menu-label">
            {copy.toolbar.toggleColumns}
          </DropdownMenu.Label>
          <DropdownMenu.Separator className="ct-menu-sep" />
          {columns.map((id) => {
            const pinned = id === pinnedColumn;
            const label =
              columnLabels?.[id] ?? copy.columns[id as ClientsColumnId];
            return (
              <DropdownMenu.CheckboxItem
                key={id}
                className="ct-menu-item"
                checked={isVisible(id)}
                disabled={pinned}
                onCheckedChange={(next) => onToggle(id, next === true)}
                onSelect={(event) => event.preventDefault()}
              >
                <span className="ct-menu-check">
                  <DropdownMenu.ItemIndicator>
                    <Check aria-hidden="true" />
                  </DropdownMenu.ItemIndicator>
                </span>
                <span className="ct-menu-text">{label}</span>
                {pinned ? (
                  <span className="ct-menu-hint">
                    {copy.toolbar.pinnedColumn}
                  </span>
                ) : null}
              </DropdownMenu.CheckboxItem>
            );
          })}
          <DropdownMenu.Separator className="ct-menu-sep" />
          <DropdownMenu.Item
            className="ct-menu-item ct-menu-action"
            disabled={resetDisabled}
            onSelect={onReset}
            data-testid="reset-layout"
          >
            <span className="ct-menu-check">
              <RotateCcw aria-hidden="true" />
            </span>
            <span className="ct-menu-text">{copy.toolbar.resetLayout}</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
