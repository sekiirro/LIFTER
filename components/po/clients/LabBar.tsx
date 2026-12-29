'use client';

/** A phone inside a Lab: whose work this is, the way back, the other sections and the neighbours, in one row. Wider screens have CompactClientHeader. */
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { DropdownMenu } from 'radix-ui';
import styles from './lab-bar.module.css';

type Step = { href: string; label: string } | null;
export function LabBar({
  rtl,
  back,
  name,
  tabs,
  active,
  label,
  prev,
  next,
}: {
  rtl: boolean;
  back: { href: string; label: string };
  name: string;
  tabs: { id: string; label: string; href: string }[];
  active: string;
  label: string;
  prev: Step;
  next: Step;
}) {
  const Back = rtl ? ChevronRight : ChevronLeft,
    Fwd = rtl ? ChevronLeft : ChevronRight;
  return (
    <div className={styles.bar} data-lab-bar>
      <Link href={back.href} className={styles.icon} aria-label={back.label}>
        <Back size={20} aria-hidden />
      </Link>
      <DropdownMenu.Root dir={rtl ? 'rtl' : 'ltr'} modal={false}>
        <DropdownMenu.Trigger className={styles.who}>
          <b
            data-arabic={/[\u0600-\u06ff]/.test(name) || undefined}
            dir={/[\u0600-\u06ff]/.test(name) ? 'rtl' : 'ltr'}
          >
            <bdi>{name}</bdi>
          </b>
          <span>
            <span className="sr-only">{label}: </span>
            {tabs.find((x) => x.id === active)?.label}
            <ChevronDown size={14} aria-hidden />
          </span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className={styles.menu}
            align="start"
            sideOffset={4}
          >
            {tabs.map((x) => (
              <DropdownMenu.Item key={x.id} asChild>
                <Link
                  href={x.href}
                  scroll={false}
                  aria-current={x.id === active ? 'page' : undefined}
                >
                  {x.label}
                  {x.id === active && <Check size={16} aria-hidden />}
                </Link>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {(prev || next) &&
        [prev, next].map((x, i) => {
          const I = i ? Fwd : Back;
          return x ? (
            <Link
              key={i}
              href={x.href}
              scroll={false}
              className={styles.icon}
              aria-label={x.label}
            >
              <I size={18} aria-hidden />
            </Link>
          ) : (
            <span key={i} className={styles.icon} data-off aria-hidden>
              <I size={18} />
            </span>
          );
        })}
    </div>
  );
}
