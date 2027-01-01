'use client';
/** On a phone the order and everything asked for rarely stand behind two signs, so the first client comes right after the search. */
import { DropdownMenu } from 'radix-ui';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Download,
  Ellipsis,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { useRef } from 'react';
import type { Locale } from '../../lib/design/preferences';
import type {
  DirectorySort,
  SortDirection,
} from '../../lib/client-directory/directory-v2';
import type { ClientsColumnId } from '../../lib/client-directory/table-columns';

type Sort = { field: DirectorySort; direction: SortDirection };
const WORDS: Record<
  DirectorySort,
  Record<SortDirection, readonly [string, string]>
> = {
  urgency: {
    asc: ['Waiting longest first', 'الأطول انتظارًا الأول'],
    desc: ['Waiting longest last', 'الأطول انتظارًا في الآخر'],
  },
  expiry: {
    asc: ['Earliest end first', 'أقرب نهاية الأول'],
    desc: ['Latest end first', 'أبعد نهاية الأول'],
  },
  status: {
    asc: ['By status', 'بالحالة'],
    desc: ['By status, reversed', 'بالحالة، بالعكس'],
  },
  package: {
    asc: ['Highest package first', 'الباقة الأعلى الأول'],
    desc: ['Lowest package first', 'الباقة الأقل الأول'],
  },
};
/** The order of the list, said as a person would. */
export const orderIn = (sort: Sort, locale: Locale) =>
  WORDS[sort.field][sort.direction][locale === 'ar' ? 1 : 0];

export const bestWords = (locale: Locale) =>
  locale === 'ar' ? 'الأقرب للي كتبته الأول' : 'Best match first';

export function PhoneTools({
  locale,
  sort,
  best = false,
  onSort,
  onImport,
  onExport,
  parts,
  labels,
  isVisible,
  onToggle,
  onReset,
  resetDisabled,
  resetLabel,
}: {
  locale: Locale;
  sort: Sort;
  /** Words were asked and no order was chosen. */
  best?: boolean;
  onSort: (field: DirectorySort) => void;
  /** Missing: this reader can't, so it isn't there. The button gets the focus back afterwards. */
  onImport?: (from: HTMLButtonElement | null) => void;
  onExport?: (from: HTMLButtonElement | null) => void;
  /** What a row can leave out on a phone. */
  parts: readonly ClientsColumnId[];
  labels: Record<ClientsColumnId, string>;
  isVisible: (id: ClientsColumnId) => boolean;
  onToggle: (id: ClientsColumnId, visible: boolean) => void;
  onReset: () => void;
  resetDisabled: boolean;
  resetLabel: string;
}) {
  const ar = locale === 'ar',
    t = (en: string, arabic: string) => (ar ? arabic : en),
    dir = ar ? 'rtl' : 'ltr',
    more = useRef<HTMLButtonElement>(null);
  /* The dialog opens after the menu has given the focus back, or the two would fight over it. */
  const later = (run: (from: HTMLButtonElement | null) => void) => {
    requestAnimationFrame(() => run(more.current));
  };
  return (
    <>
      <DropdownMenu.Root dir={dir} modal={false}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="ct-tool ct-sign"
            data-testid="phone-sort"
            aria-label={t(
              `Order: ${best ? bestWords(locale) : orderIn(sort, locale)}`,
              `الترتيب: ${best ? bestWords(locale) : orderIn(sort, locale)}`,
            )}
          >
            <ArrowUpDown aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="ct-menu"
            align="end"
            sideOffset={6}
            collisionPadding={12}
          >
            <DropdownMenu.Label className="ct-menu-label">
              {t('Order', 'الترتيب')}
            </DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={best ? '' : sort.field}>
              {(['urgency', 'expiry', 'status', 'package'] as const).map(
                (field) => {
                  const on = !best && sort.field === field,
                    Way = sort.direction === 'asc' ? ArrowDown : ArrowUp;
                  return (
                    <DropdownMenu.RadioItem
                      key={field}
                      value={field}
                      className="ct-menu-item"
                      onSelect={() => onSort(field)}
                    >
                      <span className="ct-menu-check">
                        {on ? <Check aria-hidden="true" /> : null}
                      </span>
                      <span className="ct-menu-text">
                        {orderIn(
                          on ? sort : { field, direction: 'asc' },
                          locale,
                        )}
                      </span>
                      {on ? (
                        <span className="ct-menu-way">
                          <Way aria-hidden="true" />
                          <span className="sr-only">
                            {t('Tap to turn around', 'اضغط عشان تقلبه')}
                          </span>
                        </span>
                      ) : null}
                    </DropdownMenu.RadioItem>
                  );
                },
              )}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <DropdownMenu.Root dir={dir} modal={false}>
        <DropdownMenu.Trigger asChild>
          <button
            ref={more}
            type="button"
            className="ct-tool ct-sign"
            data-testid="phone-more"
            aria-label={t('More', 'المزيد')}
          >
            <Ellipsis aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="ct-menu"
            align="end"
            sideOffset={6}
            collisionPadding={12}
          >
            <DropdownMenu.Label className="ct-menu-label">
              {t('Show in each row', 'يظهر في كل صف')}
            </DropdownMenu.Label>
            {parts.map((id) => (
              <DropdownMenu.CheckboxItem
                key={id}
                className="ct-menu-item"
                checked={isVisible(id)}
                onCheckedChange={(next) => onToggle(id, next === true)}
                onSelect={(event) => event.preventDefault()}
              >
                <span className="ct-menu-check">
                  <DropdownMenu.ItemIndicator>
                    <Check aria-hidden="true" />
                  </DropdownMenu.ItemIndicator>
                </span>
                <span className="ct-menu-text">{labels[id]}</span>
              </DropdownMenu.CheckboxItem>
            ))}
            <DropdownMenu.Item
              className="ct-menu-item ct-menu-action"
              disabled={resetDisabled}
              onSelect={onReset}
            >
              <span className="ct-menu-check">
                <RotateCcw aria-hidden="true" />
              </span>
              <span className="ct-menu-text">{resetLabel}</span>
            </DropdownMenu.Item>
            {onImport || onExport ? (
              <DropdownMenu.Separator className="ct-menu-sep" />
            ) : null}
            {onImport ? (
              <DropdownMenu.Item
                className="ct-menu-item ct-menu-action"
                onSelect={() => later(onImport)}
              >
                <span className="ct-menu-check">
                  <Upload aria-hidden="true" />
                </span>
                <span className="ct-menu-text">
                  {t('Import CSV', 'استيراد CSV')}
                </span>
              </DropdownMenu.Item>
            ) : null}
            {onExport ? (
              <DropdownMenu.Item
                className="ct-menu-item ct-menu-action"
                onSelect={() => later(onExport)}
              >
                <span className="ct-menu-check">
                  <Download aria-hidden="true" />
                </span>
                <span className="ct-menu-text">
                  {t('Export CSV', 'تصدير CSV')}
                </span>
              </DropdownMenu.Item>
            ) : null}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  );
}
