'use client';

/* Small shared parts. Menus and notes are Radix; everything grows from what was pressed. */
import { ChevronRight } from 'lucide-react';
import { DropdownMenu, Popover } from 'radix-ui';
import {
  cloneElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { keyOf } from './keys';
import { useLab, useLabStore } from './store';

export const cx = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(' ');

/** The key a command has now. It follows what the coach changes. */
export function useKey(cmd: string | undefined): string | undefined {
  const lab = useLabStore();
  useLab((s) => s.mine);
  return (cmd && keyOf(lab, cmd)) || undefined;
}
/** Marks a control with its words and its key. The lab has a single note that shows them, so rows stay light. */
export function Tip({
  children,
  text,
  cmd,
  keys,
  side = 'bottom',
}: {
  children: ReactElement<Record<string, unknown>>;
  text: string;
  cmd?: string;
  keys?: string;
  side?: 'top' | 'bottom';
}) {
  return cloneElement(children, {
    'data-tip': text,
    'data-tip-side': side,
    ...(cmd ? { 'data-tip-cmd': cmd } : keys ? { 'data-tip-keys': keys } : {}),
  });
}
/** After a moment on a control its words appear; the next one is then immediate. Touch never sees them. */
export function Tips() {
  const lab = useLabStore();
  const [tip, setTip] = useState<{
    text: string;
    keys?: string;
    x: number;
    y: number;
    up: boolean;
  } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined,
      last = 0,
      on: HTMLElement | null = null,
      walked = 0;
    const hide = () => {
      clearTimeout(timer);
      if (on) last = performance.now();
      on = null;
      setTip(null);
    };
    const show = (node: HTMLElement, wait: boolean) => {
      clearTimeout(timer);
      on = node;
      const put = () => {
        if (!node.isConnected || node.getAttribute('data-state') === 'open')
          return;
        const r = node.getBoundingClientRect(),
          up =
            node.dataset.tipSide === 'top'
              ? r.top > 60
              : r.bottom > window.innerHeight - 60;
        setTip({
          text: node.dataset.tip!,
          keys: node.dataset.tipCmd
            ? keyOf(lab, node.dataset.tipCmd)
            : node.dataset.tipKeys,
          x: r.left + r.width / 2,
          y: up ? r.top - 7 : r.bottom + 7,
          up,
        });
      };
      if (wait && performance.now() - last > 300) timer = setTimeout(put, 480);
      else put();
    };
    const over = (e: PointerEvent) => {
      if (
        e.pointerType === 'touch' ||
        document.documentElement.dataset.ecDrag ||
        document.documentElement.dataset.ecPull
      )
        return;
      const n =
        (e.target as Element).closest?.<HTMLElement>('.ec [data-tip]') ?? null;
      if (n === on) return;
      if (n) show(n, true);
      else hide();
    };
    const focus = (e: FocusEvent) => {
      const n = (e.target as Element).closest?.<HTMLElement>('.ec [data-tip]');
      if (n?.matches(':focus-visible') && performance.now() - walked < 300)
        show(n, true);
    };
    /* Only for someone who walked there. A control that gets the focus back after its job says nothing. */
    const key = (e: KeyboardEvent) => {
      hide();
      if (e.key === 'Tab' || e.key.startsWith('Arrow'))
        walked = performance.now();
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', key, true);
    document.addEventListener('scroll', hide, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('scroll', hide, true);
    };
  }, [lab]);
  useLayoutEffect(() => {
    const n = box.current;
    if (!n || !tip) return;
    const w = n.offsetWidth / 2 + 8;
    n.style.left = `${Math.min(window.innerWidth - w, Math.max(w, tip.x))}px`;
  }, [tip]);
  if (!tip) return null;
  return (
    <div
      ref={box}
      className="ec-tip"
      role="presentation"
      data-up={tip.up ? '' : undefined}
      style={{ left: tip.x, top: tip.y }}
    >
      {tip.text}
      {tip.keys && <kbd dir="ltr">{tip.keys}</kbd>}
    </div>
  );
}
export function Icon({
  label,
  cmd,
  keys: said,
  side,
  children,
  tipless,
  ...rest
}: {
  label: string;
  /** The command it stands for: its key follows. */ cmd?: string;
  keys?: string;
  side?: 'top' | 'bottom';
  tipless?: boolean;
} & ComponentProps<'button'>) {
  const mine = useKey(cmd),
    keys = cmd ? mine : said;
  const button = (
    <button
      type="button"
      className="ec-icon"
      aria-label={label}
      data-key={keys}
      {...rest}
    >
      {children}
    </button>
  );
  return tipless ? (
    button
  ) : (
    <Tip text={label} keys={keys} side={side}>
      {button}
    </Tip>
  );
}
export type Entry =
  | {
      label: string;
      /** Said quietly beside it. */ note?: string;
      cmd?: string;
      run: () => void;
      icon?: ReactNode;
      danger?: boolean;
      off?: boolean;
      on?: boolean;
    }
  | { title: string }
  | { label: string; icon?: ReactNode; more: Entry[] }
  | 'line'
  | null
  | false;
/** An entry may put the hand on the writing line. The menu, still on its way out, does not take it back when the pointer
    moves over it or it moves away from under the pointer. */
const staysWriting = (e: { preventDefault: () => void }) => {
  if (document.activeElement?.matches('[data-write]')) e.preventDefault();
};
function Entries({ entries }: { entries: Entry[] }) {
  const lab = useLabStore();
  const { locale } = lab.get();
  return entries.map((e, i) =>
    !e ? null : e === 'line' ? (
      <DropdownMenu.Separator key={i} />
    ) : 'title' in e ? (
      <DropdownMenu.Label key={i}>{e.title}</DropdownMenu.Label>
    ) : 'more' in e ? (
      <DropdownMenu.Sub key={i}>
        <DropdownMenu.SubTrigger>
          <i aria-hidden>{e.icon}</i>
          <span dir="auto">{e.label}</span>
          <ChevronRight size={14} className="ec-turn" aria-hidden />
        </DropdownMenu.SubTrigger>
        <DropdownMenu.Portal>
          <DropdownMenu.SubContent
            className="ec-menu"
            sideOffset={2}
            alignOffset={-6}
            collisionPadding={10}
            lang={locale}
            loop
          >
            <Entries entries={e.more} />
          </DropdownMenu.SubContent>
        </DropdownMenu.Portal>
      </DropdownMenu.Sub>
    ) : (
      <DropdownMenu.Item
        key={i}
        disabled={e.off}
        data-danger={e.danger ? '' : undefined}
        data-checked={e.on ? '' : undefined}
        onSelect={() => e.run()}
        onPointerMove={staysWriting}
        onPointerLeave={staysWriting}
      >
        <i aria-hidden>{e.icon}</i>
        <span dir="auto">{e.label}</span>
        {e.note && <small>{e.note}</small>}
        {e.cmd && keyOf(lab, e.cmd) && <kbd dir="ltr">{keyOf(lab, e.cmd)}</kbd>}
      </DropdownMenu.Item>
    ),
  );
}
export function Menu({
  trigger,
  entries,
  align = 'end',
  label,
}: {
  trigger: ReactNode;
  entries: Entry[];
  align?: 'start' | 'center' | 'end';
  label: string;
}) {
  const { locale } = useLabStore().get();
  return (
    <DropdownMenu.Root modal={false} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="ec-menu"
          align={align}
          sideOffset={4}
          collisionPadding={10}
          lang={locale}
          aria-label={label}
          loop
          onCloseAutoFocus={staysWriting}
        >
          <Entries entries={entries} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
/** A menu that opens at a place instead of on a button of its own. */
export function MenuAt({
  at,
  entries,
  label,
  onClose,
}: {
  at: { x: number; y: number; w: number; h: number };
  entries: Entry[];
  label: string;
  onClose: () => void;
}) {
  const { locale } = useLabStore().get();
  return (
    <DropdownMenu.Root
      open
      modal={false}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DropdownMenu.Trigger asChild>
        <span
          aria-hidden
          style={{
            position: 'fixed',
            left: at.x,
            top: at.y,
            width: at.w,
            height: at.h,
            pointerEvents: 'none',
          }}
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="ec-menu"
          align="end"
          sideOffset={4}
          collisionPadding={10}
          lang={locale}
          aria-label={label}
          loop
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <Entries entries={entries} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function Pop({
  trigger,
  children,
  align = 'start',
  side = 'bottom',
  open,
  onOpenChange,
  className,
  label,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom';
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  className?: string;
  label: string;
}) {
  const { locale } = useLabStore().get();
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={cx('ec-pop', className)}
          align={align}
          side={side}
          sideOffset={8}
          collisionPadding={12}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          lang={locale}
          aria-label={label}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
export { Popover };
