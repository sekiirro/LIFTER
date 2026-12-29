'use client';

/** Small pieces the page and its dialog share. */
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useEffect,
  useRef,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useDeckContext } from '../deck/context';
import { apart, moment, useWords } from './logic';
import { useData, useNow, type Block, type Finding } from './store';

export const css = (vars: Record<`--${string}`, string | number>) =>
  vars as CSSProperties;

export function Pages({ find }: { find: Finding }) {
  const { t } = useWords();
  const { data, set } = find;
  const pages = data ? Math.ceil(data.total / data.page_size) : 0;
  if (!data || pages < 2) return null;
  const from = (data.page - 1) * data.page_size + 1;
  return (
    <nav className="lrs-pages" aria-label={t.pages}>
      <span>
        <bdi dir="ltr">
          {t.range(
            from,
            Math.min(data.total, from + data.page_size - 1),
            data.total,
          )}
        </bdi>
      </span>
      <button
        type="button"
        aria-label={t.prev}
        disabled={data.page < 2}
        onClick={() => set({ page: data.page - 1 })}
      >
        <ChevronLeft size={18} className="dk-flip" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={t.next}
        disabled={data.page >= pages}
        onClick={() => set({ page: data.page + 1 })}
      >
        <ChevronRight size={18} className="dk-flip" aria-hidden />
      </button>
    </nav>
  );
}

/** A link to another page of this workspace, opened by the shell so unsaved work is asked about first. */
export function GoTo({
  page,
  className,
  children,
}: {
  page: 'settings' | 'packages' | 'clients' | 'approvals';
  className?: string;
  children: ReactNode;
}) {
  const shell = useDeckContext()!;
  const to = { key: page, ws: shell.ws?.id };
  return (
    <a
      className={className}
      href={shell.href(to)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        shell.visit(to);
      }}
    >
      {children}
    </a>
  );
}
/** Why nothing can be made right now, in words, and the way out. */
export function useBlock(block: Block) {
  const { t, locale } = useWords();
  const { room, allowance } = useData();
  const now = useNow();
  /* Seats, packages and the switch are LIFTER's: the owner of a gym is told so, not sent to a page that can't. */
  const gym = useDeckContext()?.plan.whole === false;
  const go = (key: 'settings' | 'packages' | 'clients', text: string) => (
    <GoTo key={key} page={key}>
      {text}
    </GoTo>
  );
  if (!block) return null;
  if (block === 'full')
    return {
      title: t.fullTitle(room?.limit ?? 0),
      body: [
        t.fullBody,
        room?.waiting ? t.fullWaiting(room.waiting) : '',
        gym ? t.fullGym : '',
      ]
        .filter(Boolean)
        .join(' '),
      actions: [
        ...(gym ? [] : [go('settings', t.fullGo)]),
        go('clients', t.fullOther),
      ],
    };
  if (block === 'daily') {
    const { h, m } = apart(allowance.free, now);
    return {
      title: t.dailyTitle(allowance.limit),
      body: t.dailyBody(moment(allowance.free, now, locale)),
      wait: t.dailyIn(t.span(h, m)),
      actions: [],
    };
  }
  return block === 'off'
    ? {
        title: t.offTitle,
        body: gym ? t.offGym : t.offBody,
        actions: gym ? [] : [go('settings', t.offGo)],
      }
    : {
        title: t.noPackTitle,
        body: gym ? t.noPackGym : t.noPackBody,
        actions: gym ? [] : [go('packages', t.noPackGo)],
      };
}

/** Takes focus when it appears, and only then. */
export function First({
  children,
  ...rest
}: ComponentPropsWithoutRef<'button'>) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <button ref={ref} type="button" {...rest}>
      {children}
    </button>
  );
}
/** Copying was refused: the whole address, selected, to take by hand. */
export function ByHand({
  address,
  onTook,
}: {
  address: string;
  onTook: () => void;
}) {
  const { t } = useWords();
  const ref = useRef<HTMLInputElement>(null);
  const select = () => {
    ref.current?.setSelectionRange(0, address.length, 'backward');
    ref.current?.scrollTo({ left: 0 });
  };
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.setSelectionRange(0, address.length, 'backward');
    if (ref.current) ref.current.scrollLeft = 0;
  }, [address]);
  return (
    <div className="lrs-hand" role="alert">
      <p>{t.copyBlocked}</p>
      <input
        ref={ref}
        readOnly
        dir="ltr"
        value={address}
        aria-label={t.address}
        onFocus={select}
        onCopy={(e) => {
          /* Always the whole address, and in the clipboard before this field goes away. */
          e.preventDefault();
          e.clipboardData.setData('text/plain', address);
          onTook();
        }}
      />
      <button type="button" className="lrs-btn" onClick={onTook}>
        <Check size={16} aria-hidden />
        {t.tookIt}
      </button>
    </div>
  );
}
