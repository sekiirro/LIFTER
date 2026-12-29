'use client';

import { X } from 'lucide-react';
import {
  Dialog as RadixDialog,
  DropdownMenu,
  Popover as RadixPopover,
} from 'radix-ui';
import {
  createContext,
  useContext,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { cn } from '../../lib/utils';
import { Button } from './Button';
import { Icon } from './Icon';

const MenuDirContext = createContext<'ltr' | 'rtl' | undefined>(undefined);

/* Popover / menu surface: solid, one floating shadow, hairline ring. No blur, no glass. */
export const Popover = RadixPopover.Root;
export const PopoverTrigger = RadixPopover.Trigger;
/** Inside a modal dialog a popover has to belong to it, or it opens behind it. Without a host it goes to the page, as before. */
const PopoverHostContext = createContext<HTMLElement | null>(null);
export const PopoverHost = PopoverHostContext.Provider;

type AccessibleLabelProps =
  | { 'aria-label': string; 'aria-labelledby'?: string }
  | { 'aria-labelledby': string; 'aria-label'?: string };

export function PopoverContent({
  className,
  sideOffset = 8,
  dir,
  onOpenAutoFocus,
  ...props
}: ComponentProps<typeof RadixPopover.Content> & AccessibleLabelProps) {
  const { locale } = useLocaleMessages();
  const resolvedDir = dir ?? (locale === 'ar' ? 'rtl' : 'ltr');
  const host = useContext(PopoverHostContext);
  return (
    <RadixPopover.Portal container={host ?? undefined}>
      <RadixPopover.Content
        sideOffset={sideOffset}
        dir={resolvedDir}
        tabIndex={-1}
        onOpenAutoFocus={onOpenAutoFocus}
        className={cn(
          'ds-pop z-[var(--z-popover)] min-w-48 max-w-[min(90vw,24rem)] rounded-xl bg-grouped-secondary p-1.5 text-label shadow-popover outline-none continuous',
          className,
        )}
        {...props}
      />
    </RadixPopover.Portal>
  );
}

export function Menu({
  dir,
  modal = false,
  ...props
}: ComponentProps<typeof DropdownMenu.Root>) {
  const { locale } = useLocaleMessages();
  const resolvedDir = dir ?? (locale === 'ar' ? 'rtl' : 'ltr');
  return (
    <MenuDirContext.Provider value={resolvedDir}>
      <DropdownMenu.Root dir={resolvedDir} modal={modal} {...props} />
    </MenuDirContext.Provider>
  );
}
export const MenuTrigger = DropdownMenu.Trigger;
export function MenuContent({
  className,
  sideOffset = 6,
  ...props
}: ComponentProps<typeof DropdownMenu.Content>) {
  const contextDir = useContext(MenuDirContext);
  const { locale } = useLocaleMessages();
  const resolvedDir = contextDir ?? (locale === 'ar' ? 'rtl' : 'ltr');
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        sideOffset={sideOffset}
        className={cn(
          'ds-pop z-[var(--z-popover)] min-w-44 rounded-xl bg-grouped-secondary p-1 text-label shadow-popover continuous',
          className,
        )}
        style={{ direction: resolvedDir, ...props.style }}
        {...props}
      />
    </DropdownMenu.Portal>
  );
}
export function MenuItem({
  destructive,
  className,
  ...props
}: ComponentProps<typeof DropdownMenu.Item> & { destructive?: boolean }) {
  return (
    <DropdownMenu.Item
      className={cn(
        'flex min-h-[var(--control-md)] cursor-default select-none items-center gap-2 rounded-md px-2.5 text-subheadline outline-none',
        'data-[highlighted]:bg-[var(--tint-fill)] data-[highlighted]:text-on-tint data-[disabled]:opacity-40',
        destructive && 'text-red-text',
        className,
      )}
      {...props}
    />
  );
}

/* Dialog (centered) and Sheet (bottom on compact, inline-end on regular). */
export const Dialog = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogClose = RadixDialog.Close;
export const DialogTitle = RadixDialog.Title;
export const DialogDescription = RadixDialog.Description;

function Scrim() {
  return (
    <RadixDialog.Overlay className="ds-overlay fixed inset-0 z-50 bg-overlay" />
  );
}

export function DialogContent({
  className,
  children,
  dir,
  ...props
}: ComponentProps<typeof RadixDialog.Content>) {
  const { locale } = useLocaleMessages();
  const resolvedDir = dir ?? (locale === 'ar' ? 'rtl' : 'ltr');
  return (
    <RadixDialog.Portal>
      <Scrim />
      <RadixDialog.Content
        dir={resolvedDir}
        className={cn(
          'ds-dialog fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl bg-grouped-secondary p-5 text-label shadow-sheet outline-none continuous',
          className,
        )}
        {...props}
      >
        {children}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}

export function SheetContent({
  side = 'bottom',
  closeLabel,
  dir,
  className,
  children,
  ...props
}: ComponentProps<typeof RadixDialog.Content> & {
  side?: 'bottom' | 'inline-end';
  closeLabel?: string;
  children: ReactNode;
}) {
  const { locale } = useLocaleMessages();
  const resolvedDir = dir ?? (locale === 'ar' ? 'rtl' : 'ltr');
  const resolvedCloseLabel =
    closeLabel ?? (resolvedDir === 'rtl' ? 'إغلاق' : 'Close');
  return (
    <RadixDialog.Portal>
      <Scrim />
      <RadixDialog.Content
        dir={resolvedDir}
        className={cn(
          'fixed z-50 bg-grouped-secondary text-label shadow-sheet outline-none continuous',
          side === 'bottom'
            ? 'ds-sheet-block inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-[var(--radius-sheet)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:inset-y-0 sm:end-0 sm:max-h-none sm:w-[28rem] sm:max-w-[92vw] sm:rounded-none sm:rounded-s-[var(--radius-sheet)]'
            : 'ds-sheet-inline inset-y-0 end-0 w-[28rem] max-w-[92vw] overflow-y-auto rounded-s-[var(--radius-sheet)] p-5',
          className,
        )}
        {...props}
      >
        <div className="mb-3 flex justify-end">
          <RadixDialog.Close asChild>
            <Button
              variant="gray"
              size="sm"
              shape="capsule"
              aria-label={resolvedCloseLabel}
              className="pointer-coarse:min-h-[var(--hit-min)] pointer-coarse:min-w-[var(--hit-min)]"
            >
              <Icon as={X} size="sm" />
            </Button>
          </RadixDialog.Close>
        </div>
        {children}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
