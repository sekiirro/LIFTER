'use client';

/** What both directions share: identity, what waits, how a change reads, and the quiet states around them. */
import {
  Armchair,
  CalendarClock,
  ChevronRight,
  Coins,
  Paintbrush,
  PauseCircle,
  Play,
  Archive,
  ArchiveRestore,
  SlidersHorizontal,
  Sparkles,
  FileText,
  IdCard,
  PenLine,
  UserMinus,
  UserPlus,
  Wallet,
  type LucideIcon,
  PackageMinus,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useId, useRef, type ComponentProps, type CSSProperties } from 'react';
import { FEATURES } from '../../../lib/platform-owner/features';
import type { Locale } from '../../../lib/design/preferences';
import { num, type StudioCopy } from './copy';
import { decisionHref } from '../../../lib/platform-owner/decision-href';
import type { PoPriorityKind } from '../../../lib/platform-owner/priority-types';
import {
  totalOf,
  type Change,
  type StudioModel,
} from '../../../lib/platform-owner/workspace-studio-model';
import { useStudio } from './store';
import { more } from './more';
import { words } from './words';

export const css = (vars: Record<`--${string}`, string | number>) =>
  vars as CSSProperties;

export function Chev() {
  return <ChevronRight size={16} className="st-chev dk-flip" aria-hidden />;
}

/** A word that goes somewhere. The chevron follows it and leans on when pointed at. */
export function Go({ children, ...rest }: ComponentProps<typeof Link>) {
  return (
    <Link {...rest} className={`st-go ${rest.className ?? ''}`}>
      <span>{children}</span>
      <Chev />
    </Link>
  );
}

export function Avatar({
  name,
  size = 28,
  one,
}: {
  name: string;
  size?: number;
  /** A single letter, where avatars overlap. */
  one?: boolean;
}) {
  const parts = name.trim().split(/\s+/);
  const letters =
    one || /[\u0600-\u06ff]/.test(name)
      ? parts[0]![0]!
      : `${parts[0]![0] ?? ''}${parts.length > 1 ? parts.at(-1)![0] : ''}`;
  return (
    <span
      className="st-avatar"
      style={{ inlineSize: size, blockSize: size, fontSize: size * 0.38 }}
      aria-hidden
    >
      {letters.toUpperCase()}
    </span>
  );
}

/** One choice of a few. The thumb travels; the content underneath changes at once. */
export function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { id: T; text: string }[];
  onChange: (id: T) => void;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={box}
      role="radiogroup"
      aria-label={label}
      className="st-seg"
      onKeyDown={(e) => {
        const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
        const step =
          e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
            ? 1
            : e.key === 'ArrowUp' ||
                e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')
              ? -1
              : 0;
        if (!step) return;
        e.preventDefault();
        const i = options.findIndex((o) => o.id === value);
        const next = (i + step + options.length) % options.length;
        onChange(options[next]!.id);
        box.current?.querySelectorAll('button')[next]?.focus();
      }}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          tabIndex={o.id === value ? 0 : -1}
          onClick={() => onChange(o.id)}
        >
          {o.id === value ? (
            <motion.i
              layoutId={id}
              className="st-seg-thumb"
              layoutDependency={value}
              transition={{ type: 'spring', visualDuration: 0.24, bounce: 0 }}
            />
          ) : null}
          <span>{o.text}</span>
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- waiting */

export const WAIT_ICON: Record<PoPriorityKind, LucideIcon> = {
  registration: UserPlus,
  overdue: CalendarClock,
  smaller: PackageMinus,
  capacity: Armchair,
  payroll: Wallet,
  fx_pending: Coins,
  release: Sparkles,
};

/* ------------------------------------------------------------- changes */

const CHANGE_ICON: Record<Change['what']['on'], LucideIcon> = {
  opened: Sparkles,
  seats: Armchair,
  feature: SlidersHorizontal,
  look: Paintbrush,
  member: IdCard,
  left: UserMinus,
  papers: FileText,
  renamed: PenLine,
  suspended: PauseCircle,
  resumed: Play,
  archived: Archive,
  restored: ArchiveRestore,
};
export const ChangeIcon = ({
  on,
  size = 16,
}: {
  on: Change['what']['on'];
  size?: number;
}) => {
  const Icon = CHANGE_ICON[on];
  return <Icon size={size} aria-hidden />;
};
export function changeText(
  { what }: Change,
  t: StudioCopy,
  locale: Locale,
): { head: string; rest: string } {
  const limit = (n: number | null) =>
    n === null ? t.changes.unlimited : num(n);
  switch (what.on) {
    case 'opened':
      return { head: t.changes.opened, rest: '' };
    case 'look':
      return {
        head: what.plain ? more(locale).history.look.plain : t.changes.look,
        rest: '',
      };
    case 'papers': {
      const h = more(locale).history;
      return { head: what.plain ? h.papersPlain : h.papers, rest: '' };
    }
    case 'renamed':
      return { head: more(locale).history.renamed, rest: '' };
    case 'suspended':
      return { head: t.changes.suspended, rest: '' };
    case 'resumed':
      return { head: words(locale).resume.changed, rest: '' };
    case 'archived':
      return { head: words(locale).resume.archived, rest: '' };
    case 'restored':
      return { head: more(locale).history.state.restored, rest: '' };
    case 'member':
      return {
        head: what.name ?? more(locale).history.noName,
        rest: `${t.changes.joined} ${t.roles[what.role]}`,
      };
    case 'left':
      return {
        head: what.name ?? more(locale).history.noName,
        rest: more(locale).history.leftTeam,
      };
    case 'feature':
      return {
        head: FEATURES.find((f) => f.id === what.id)!.copy[locale].name,
        rest: what.to ? t.changes.on : t.changes.off,
      };
    case 'seats':
      return {
        head: t.changes.seats[what.kind],
        rest: t.changes.fromTo(limit(what.from), limit(what.to)),
      };
  }
}
/** Payments and rates are two different counts. Each says which it is. */
export function Apart({
  month,
  money,
  payments,
  rates,
}: {
  month: string;
  money: string[];
  payments: number;
  /** null when the day of a rate is not known. */
  rates: number | null;
}) {
  const { model, t } = useStudio();
  return (
    <div className="st-apart">
      <p>
        <b>
          {money.map((m) => (
            <bdi key={m} dir="ltr">
              {m}
            </bdi>
          ))}
        </b>
        <span>{t.month.apart}</span>
        {payments ? <span>{t.month.apartN(payments, rates)}</span> : null}
      </p>
      <Go
        href={decisionHref(
          { kind: 'fx_pending', workspaceId: model.id, href: '/reports' },
          `${month}-15T10:00:00Z`,
        )}
      >
        {t.month.rates}
      </Go>
    </div>
  );
}
/** Nobody has ever signed up, and nothing was ever paid. */
export const isNew = (m: StudioModel) =>
  !totalOf(m.counts) && m.months.every((x) => !x.joined && !x.egp);
