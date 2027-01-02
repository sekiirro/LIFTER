'use client';

/** The package of a row, and on hover, focus or a tap its whole name with how long was bought. All of it came with the row. */
import { useRef, useState } from 'react';
import { durationLabel } from '../../../lib/packages/pricing-model';
import { useShellCopy } from '../../shell/wo/hooks';
import type { CoachRow } from './rows';
import { Tip } from './Tip';

/**
 * The length this very subscription was sold with, as it was sold: in months or in days, never one turned into the other, and never
 * the days that are left. null: the row does not say.
 */
export const soldFor = (
  row: Pick<CoachRow, 'purchasedDuration' | 'purchasedMonths'>,
  locale: 'ar' | 'en',
) =>
  row.purchasedDuration || row.purchasedMonths
    ? durationLabel(
        {
          key: '',
          days: row.purchasedDuration ?? 0,
          months: row.purchasedMonths ?? null,
        },
        locale,
      )
    : null;
export function Package({
  row,
}: {
  row: Pick<
    CoachRow,
    'packageName' | 'packageTierRank' | 'purchasedDuration' | 'purchasedMonths'
  >;
}) {
  const locale = useShellCopy().locale === 'ar' ? 'ar' : 'en',
    [open, setOpen] = useState(false),
    was = useRef(false),
    long = soldFor(row, locale);
  return (
    <Tip
      open={open}
      onOpen={setOpen}
      words={
        <>
          <bdi>{row.packageName}</bdi>
          {long && ` · ${long}`}
        </>
      }
    >
      <button
        type="button"
        className="tw-pack tpc-pack"
        data-tier={row.packageTierRank ?? 0}
        aria-label={[row.packageName, long]
          .filter(Boolean)
          .join(locale === 'ar' ? '، ' : ', ')}
        /* A finger has no hover: a tap opens it and the next one closes it. */
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return;
          was.current = open;
          e.preventDefault();
        }}
        onClick={(e) => {
          e.preventDefault();
          setOpen(
            window.matchMedia('(hover: none)').matches ? !was.current : true,
          );
        }}
      >
        <bdi>{row.packageName}</bdi>
      </button>
    </Tip>
  );
}
