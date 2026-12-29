'use client';

/** The Line of the Platform Owner: a place is a workspace, and everything that counts is the reader's own decision. */
import {
  Building2,
  CalendarClock,
  Coins,
  PackageMinus,
  ReceiptText,
  UserRoundPlus,
  UsersRound,
  Wallet,
} from 'lucide-react';
import {
  isOpenDecision,
  PRIORITY_ORDER,
} from '../../../lib/platform-owner/priority-order';
import { PRIORITY_GROUPS } from '../../../lib/platform-owner/priority-rows';
import type { PoPriorityKind } from '../../../lib/platform-owner/priority-types';
import { useDeckPage } from '../deck/context';
import { WsTile } from '../deck/shared';
import { lineCopy } from './copy';
import { DAY } from './model';
import type { LinePlan } from './plan';

const known = (kind: string) => kind as PoPriorityKind;
const SHORT = 2;
export const poPlan: LinePlan = {
  order: PRIORITY_ORDER,
  /* A release is not waiting for anyone. */
  chips: PRIORITY_ORDER.filter((k) => k !== 'release'),
  icons: {
    registration: UserRoundPlus,
    overdue: ReceiptText,
    smaller: PackageMinus,
    capacity: UsersRound,
    payroll: Wallet,
    fx_pending: Coins,
    release: CalendarClock,
  },
  words: lineCopy,
  by: 'kind',
  byIcon: Building2,
  look: (i) =>
    i.kind === 'fx_pending'
      ? 'wash'
      : i.kind === 'release'
        ? 'ahead'
        : i.kind === 'capacity'
          ? 'pin'
          : 'cloth',
  size: (i) => (isOpenDecision(known(i.kind)) ? 1 : 0),
  sums: true,
  mine: (i) => isOpenDecision(known(i.kind)),
  comes: (i) => (i.kind === 'release' ? i.at : null),
  ahead: (i, now) =>
    i.kind === 'release' ? [{ to: Math.min(0.9, (i.at - now) / DAY / 3) }] : [],
  bell: (kind) => PRIORITY_GROUPS[known(kind)],
  usePlace: (i) => {
    const { byId, locale } = useDeckPage();
    const t = lineCopy(locale);
    const w = i.ws ? byId.get(i.ws) : undefined;
    const name = w?.label ?? (i.ws ? (i.name ?? t.place) : t.platform);
    /* Its initials would only repeat a very short name, and an X in a square reads as "close". */
    const short = [...name.trim()].length <= SHORT;
    return {
      name,
      ...(short ? { word: t.place } : {}),
      tile: (size) =>
        short ? (
          <span
            aria-hidden
            className="dk-tile dk-tile-ws ln-tile"
            style={{ inlineSize: size, blockSize: size }}
          >
            <Building2 size={size * 0.54} />
          </span>
        ) : (
          <WsTile w={w} size={size} />
        ),
    };
  },
};
