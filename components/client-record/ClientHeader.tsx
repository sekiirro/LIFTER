'use client';

/*
 * One-row client header: back, identity, tabs, client switcher. The details that used to sit in a
 * permanent side panel open from the identity button (approved C37 morphing popover) or the `i` key.
 * `[` and `]` step to the previous / next client.
 */
import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CompactClientHeader } from './CompactClientHeader';
import type { RecordTabItem } from './RecordTabs';
import { frameHasKeys } from '../po/deck/pageKeys';
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
} from './morphing-popover';
import styles from './client-header.module.css';

type Step = { href: string; label: string } | null;

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      !!target.closest('input, textarea, select, [role="dialog"]'))
  );
}

export function ClientHeader({
  rtl,
  back,
  name,
  username,
  packageName,
  expiry,
  status,
  action,
  card,
  cardLabel,
  tabs,
  prev,
  next,
  position,
  orderLabel,
  compact,
}: {
  /** Labs fold the header into the top bar to give the work its height back. */
  compact?: {
    tabs: readonly RecordTabItem[];
    active: string;
    tabsLabel: string;
  };
  rtl: boolean;
  back: { href: string; label: string };
  name: string;
  username: string | null;
  packageName: string | null;
  expiry: { text: string; tone: 'quiet' | 'warning' | 'danger' } | null;
  status: ReactNode;
  action?: ReactNode;
  card: ReactNode;
  cardLabel: string;
  tabs: ReactNode;
  prev: Step;
  next: Step;
  position: string | null;
  orderLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  const wrap = useRef<HTMLDivElement>(null);
  const tall = useRef(0);
  const folded = Boolean(compact);
  useLayoutEffect(() => {
    const node = wrap.current;
    if (!node) return;
    const before = tall.current;
    const now = node.offsetHeight;
    tall.current = now;
    if (
      !before ||
      Math.abs(before - now) < 8 ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    node.animate([{ blockSize: `${before}px` }, { blockSize: `${now}px` }], {
      duration: 320,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
    });
  }, [folded]);

  useEffect(() => {
    // Inside a lab single letters belong to the lab, and [ ] must not leave an open plan.
    if (folded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target) || frameHasKeys()) return;
      if (event.key === 'i') {
        event.preventDefault();
        setOpen(true);
      }
      /* In the Deck [ and ] change the workspace, and J and K walk through a list on every page. */
      const deck = !!document.querySelector('[data-platform-shell]');
      const target =
        event.key === (deck ? 'k' : '[')
          ? prev
          : event.key === (deck ? 'j' : ']')
            ? next
            : undefined;
      if (target) {
        event.preventDefault();
        router.push(target.href, { scroll: false });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [folded, prev, next, router]);

  const Back = rtl ? ChevronRight : ChevronLeft;
  const Forward = rtl ? ChevronLeft : ChevronRight;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toLocaleUpperCase();

  if (compact)
    return (
      <div className={styles.wrap} ref={wrap}>
        <CompactClientHeader
          rtl={rtl}
          back={back}
          name={name}
          status={status}
          tabs={compact.tabs}
          active={compact.active}
          tabsLabel={compact.tabsLabel}
          prev={prev}
          next={next}
          position={position}
          orderLabel={orderLabel}
        />
      </div>
    );

  return (
    <div className={styles.wrap} ref={wrap}>
      <header className={styles.header}>
        <Link href={back.href} className={styles.back} aria-label={back.label}>
          <Back aria-hidden size={18} />
        </Link>
        <div className={styles.identity}>
          <MorphingPopover
            open={open}
            onOpenChange={setOpen}
            className={styles.popover}
          >
            <MorphingPopoverTrigger
              className={styles.avatar}
              title={cardLabel}
              data-testid="client-card-trigger"
            >
              {/* WCAG 2.5.3: the accessible name starts with the visible initials, then the card label. */}
              <span>{initials}</span>
              <span className="sr-only">{`, ${cardLabel}`}</span>
              <Info aria-hidden size={13} className={styles.avatarCue} />
            </MorphingPopoverTrigger>
            <MorphingPopoverContent
              aria-label={cardLabel}
              className={styles.card}
            >
              {card}
            </MorphingPopoverContent>
          </MorphingPopover>
          <div className={styles.who} key={name}>
            <div className={styles.nameRow}>
              <h1
                className={styles.name}
                title={name}
                data-arabic={/[\u0600-\u06ff]/.test(name) || undefined}
                dir={/[\u0600-\u06ff]/.test(name) ? 'rtl' : 'ltr'}
              >
                <bdi>{name}</bdi>
              </h1>
              {status}
              {action}
            </div>
            <p className={styles.meta}>
              {username && <bdi dir="ltr">@{username}</bdi>}
              {packageName && <bdi dir="ltr">{packageName}</bdi>}
              {expiry && <span data-tone={expiry.tone}>{expiry.text}</span>}
            </p>
          </div>
        </div>
        <div className={styles.tabs}>{tabs}</div>
        {(prev || next) && (
          <div className={styles.switcher} role="group" aria-label={orderLabel}>
            {[prev, next].map((step, index) => {
              const Icon = index === 0 ? Back : Forward;
              return step ? (
                <Link
                  key={index}
                  href={step.href}
                  scroll={false}
                  aria-label={step.label}
                  title={step.label}
                  className={styles.step}
                >
                  <Icon aria-hidden size={18} />
                </Link>
              ) : (
                <span key={index} aria-hidden className={styles.step}>
                  <Icon size={18} />
                </span>
              );
            })}
            {position && (
              <span className={styles.position} title={orderLabel}>
                {position}
              </span>
            )}
          </div>
        )}
      </header>
    </div>
  );
}
