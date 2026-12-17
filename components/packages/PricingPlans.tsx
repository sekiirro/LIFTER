'use client';

/*
 * WO Packages pricing plan (S91 P12). Adapted from the PO-selected 21st component C44
 * Codehagen Pricing (components/vendor/Codehagen__pricing/commit-a, byte-identical upstream).
 * Kept from upstream: three-card layout, middle-tier visual highlight, entrance spring with
 * mirrored inner-edge origins and -50px Z depth, billing-style switch with default transform
 * transition and confetti on switching to the second option, NumberFlow price animation.
 * Changed (see evidence/P12/delta-table.md): monthly/yearly -> In Egypt / Outside Egypt,
 * Apple tokens, RTL, exact integer-minor-unit currency formatting, reduced motion, a11y,
 * unbacked Popular badge removed (architect ruling), no demo-only CTA.
 */
import { motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import confetti from 'canvas-confetti';
import { Switch } from 'radix-ui';
import { useEffect, useId, useRef, useState } from 'react';
import { SegmentedControl } from '../ds/SegmentedControl';
import { cn } from '../../lib/utils';
import {
  durationsFor,
  formatExactPrice,
  intlLocale,
  priceFor,
  TIER_TONE,
  type DurationOption,
  type PricingCell,
  type PricingModel,
  type PricingSelection,
  type TierRank,
  type TypePricing,
} from '../../lib/packages/pricing-model';
import type { PackageMarket, PackageType } from '../../lib/packages/validation';

export type PricingCopy = {
  type: string;
  duration: string;
  marketEgypt: string;
  marketOutside: string;
  marketSwitch: string;
  per: string;
  commission: string;
  notOffered: string;
  notOfferedEgypt: string;
  notOfferedOutside: string;
  marketEmptyEgypt: string;
  marketEmptyOutside: string;
  features: Record<TierRank, string[]>;
  descriptions: Record<TierRank, string>;
};

type Props = {
  model: PricingModel;
  initial: PricingSelection;
  locale: 'en' | 'ar';
  copy: PricingCopy;
  /** Latin tier names (S85-PO-2: package names are never translated). */
  tierNames: Record<TierRank, string>;
  typeLabels: Record<PackageType, string>;
  durationLabels: Record<string, string>;
};

type Announcement =
  | { kind: 'market'; marketLabel: string; summary: string }
  | {
      kind: 'duration';
      marketLabel: string;
      tierName: string;
      offerName: string;
      exactPrice: string;
      perDuration: string;
    };

const TONE_TEXT = {
  purple: 'text-purple',
  blue: 'text-blue',
  green: 'text-green',
} as const;

const TONE_LABEL = {
  purple: 'text-purple-text',
  blue: 'text-blue-text',
  green: 'text-green-text',
} as const;

/* Layout follows the container (not the viewport): the sidebar shell shrinks the content area at 1024. */
const GRID_COLS = {
  1: '@2xl:max-w-xl',
  2: '@2xl:max-w-[60rem] @2xl:grid-cols-2',
  3: '@4xl:max-w-[72rem] @4xl:grid-cols-3',
} as const;
const OFFSET = { 1: '', 2: '@2xl:mt-5', 3: '@4xl:mt-3' } as const;
/** Container width (px) at which the multi-column layout starts: 2xl = 672, 4xl = 896. */
const MULTI_AT = { 1: Infinity, 2: 672, 3: 896 } as const;

function useMultiColumn(
  ref: React.RefObject<HTMLElement | null>,
  count: 1 | 2 | 3,
) {
  const [multi, setMulti] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setMulti(node.clientWidth >= MULTI_AT[count]);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, count]);
  return multi;
}

function priceScaleClass(exact: string): {
  sizeClass: string;
  forceStatic: boolean;
} {
  if (exact.length > 18)
    return { sizeClass: 'text-title-3', forceStatic: true };
  if (exact.length > 12)
    return { sizeClass: 'text-title-2', forceStatic: true };
  return { sizeClass: 'text-large-title', forceStatic: false };
}

export function PricingPlans({
  model,
  initial,
  locale,
  copy,
  tierNames,
  typeLabels,
  durationLabels,
}: Props) {
  const [type, setType] = useState<PackageType>(initial.type);
  const [market, setMarket] = useState<PackageMarket>(initial.market);
  const [chosenByRank, setChosenByRank] = useState<
    Partial<Record<TierRank, string>>
  >({});
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);

  const entry =
    model.types.find((item) => item.type === type) ?? model.types[0]!;
  const gridBox = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion() ?? false;
  const switchRef = useRef<HTMLButtonElement>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const switchId = useId();
  const outside = market === 'International';
  const rtl = locale === 'ar';
  const marketData = entry.markets[market];
  const marketLabel = outside ? copy.marketOutside : copy.marketEgypt;

  useEffect(() => {
    return () => {
      confettiCanvasRef.current?.remove();
      confettiCanvasRef.current = null;
    };
  }, []);

  const ranks = entry.ranks;
  const count = ranks.length as 1 | 2 | 3;

  // Resolve each tier's active duration and cell in the current market.
  const resolvedCards = ranks.map((rank) => {
    const options = durationsFor(entry, market, rank);
    const duration =
      options.find((item) => item.key === chosenByRank[rank]) ?? options[0];
    const cell = duration ? priceFor(entry, market, rank, duration.key) : null;
    return { rank, options, duration, cell };
  });

  const visibleNames = new Set(
    resolvedCards
      .map((card) => card.cell?.name)
      .filter((name): name is string => Boolean(name)),
  );
  const sharedPackageName =
    visibleNames.size === 1 ? [...visibleNames][0] : undefined;

  function buildMarketSummary(
    nextEntry: TypePricing,
    nextMarket: PackageMarket,
    nextChosen: Partial<Record<TierRank, string>>,
  ): string {
    const nextData = nextEntry.markets[nextMarket];
    if (!nextData) {
      return nextMarket === 'International'
        ? copy.marketEmptyOutside
        : copy.marketEmptyEgypt;
    }
    const parts = nextEntry.ranks.map((rank) => {
      const options = durationsFor(nextEntry, nextMarket, rank);
      const duration =
        options.find((item) => item.key === nextChosen[rank]) ?? options[0];
      const cell = duration
        ? priceFor(nextEntry, nextMarket, rank, duration.key)
        : null;
      if (!cell || !duration) {
        return `${tierNames[rank]}: ${
          nextMarket === 'International'
            ? copy.notOfferedOutside
            : copy.notOfferedEgypt
        }`;
      }
      const { exact } = formatExactPrice(
        cell.amountMinor,
        cell.currency,
        locale,
      );
      const durText = durationLabels[duration.key] ?? '';
      return `${tierNames[rank]} (${cell.name}): ${exact} ${copy.per.replace('{duration}', durText)}`;
    });
    return parts.join('; ');
  }

  function fireConfetti() {
    if (reduced || !switchRef.current) return;
    const rect = switchRef.current.getBoundingClientRect();
    const style = getComputedStyle(document.documentElement);
    const colors = ['--tint', '--sys-green', '--sys-purple', '--sys-orange']
      .map((name) => style.getPropertyValue(name).trim())
      .filter(Boolean);
    const options = {
      particleCount: 50,
      spread: 60,
      origin: {
        x: (rect.left + rect.width / 2) / window.innerWidth,
        y: (rect.top + rect.height / 2) / window.innerHeight,
      },
      colors,
      ticks: 200,
      gravity: 1.2,
      decay: 0.94,
      startVelocity: 30,
      shapes: ['circle' as const],
      disableForReducedMotion: true,
    };

    if (typeof confetti.create === 'function') {
      confettiCanvasRef.current?.remove();
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.position = 'fixed';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'none';
      canvas.style.zIndex = '50';
      document.body.append(canvas);
      confettiCanvasRef.current = canvas;
      const run = confetti.create(canvas, { resize: true, useWorker: false });
      Promise.resolve(run(options)).finally(() => {
        canvas.remove();
        if (confettiCanvasRef.current === canvas) {
          confettiCanvasRef.current = null;
        }
      });
    } else {
      confetti(options);
    }
  }

  function handleToggle(checked: boolean) {
    const nextMarket: PackageMarket = checked ? 'International' : 'Egypt';
    setMarket(nextMarket);
    setAnnouncement({
      kind: 'market',
      marketLabel: checked ? copy.marketOutside : copy.marketEgypt,
      summary: buildMarketSummary(entry, nextMarket, chosenByRank),
    });
    if (checked) fireConfetti();
  }

  function handleTypeChange(nextType: PackageType) {
    setType(nextType);
    const nextEntry =
      model.types.find((item) => item.type === nextType) ?? model.types[0]!;
    setAnnouncement({
      kind: 'market',
      marketLabel,
      summary: buildMarketSummary(nextEntry, market, chosenByRank),
    });
  }

  function handleDurationChange(rank: TierRank, durationKey: string) {
    const nextChosen = { ...chosenByRank, [rank]: durationKey };
    setChosenByRank(nextChosen);
    const cell = priceFor(entry, market, rank, durationKey);
    if (!cell) return;
    const { exact } = formatExactPrice(cell.amountMinor, cell.currency, locale);
    const durText = durationLabels[durationKey] ?? '';
    setAnnouncement({
      kind: 'duration',
      marketLabel,
      tierName: tierNames[rank],
      offerName: cell.name,
      exactPrice: exact,
      perDuration: copy.per.replace('{duration}', durText),
    });
  }

  const highlightedRank: TierRank | null = ranks.includes(2) ? 2 : null;
  const dir = rtl ? -1 : 1;
  const isDesktop = useMultiColumn(gridBox, count);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full flex-col items-center gap-3">
        <div className="flex items-center gap-3 text-body">
          <span
            onClick={() => {
              if (outside) handleToggle(false);
            }}
            className={cn(
              'cursor-pointer font-semibold transition-colors',
              outside ? 'text-label-secondary' : 'text-label',
            )}
          >
            {copy.marketEgypt}
          </span>
          <Switch.Root
            ref={switchRef}
            id={switchId}
            checked={outside}
            onCheckedChange={handleToggle}
            aria-label={copy.marketSwitch}
            className="ds-press relative inline-flex h-[var(--toggle-height)] w-[var(--toggle-width)] shrink-0 cursor-pointer items-center rounded-full bg-fill-secondary p-[var(--segment-inset)] ring-1 ring-inset ring-gray-text transition-colors before:absolute before:-inset-2 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint data-[state=checked]:bg-tint-fill data-[state=checked]:ring-tint-fill forced-colors:border forced-colors:border-[ButtonText]"
          >
            <Switch.Thumb className="block size-[var(--toggle-thumb)] translate-x-0 rounded-full bg-[var(--toggle-thumb-color)] shadow-[var(--toggle-thumb-shadow)] ring-1 ring-inset ring-gray-text transition-transform data-[state=checked]:translate-x-[var(--toggle-travel)] data-[state=checked]:ring-transparent rtl:data-[state=checked]:-translate-x-[var(--toggle-travel)] forced-colors:bg-[CanvasText]" />
          </Switch.Root>
          <span
            onClick={() => {
              if (!outside) handleToggle(true);
            }}
            className={cn(
              'cursor-pointer font-semibold transition-colors',
              outside ? 'text-label' : 'text-label-secondary',
            )}
          >
            {copy.marketOutside}
          </span>
        </div>
        {model.types.length > 1 ? (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <SegmentedControl
              aria-label={copy.type}
              value={type}
              onValueChange={handleTypeChange}
              segments={model.types.map((item) => ({
                value: item.type,
                label: typeLabels[item.type],
              }))}
            />
          </div>
        ) : null}
      </div>

      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement?.kind === 'duration' ? (
          <>
            {announcement.marketLabel} — <bdi>{announcement.tierName}</bdi> (
            <bdi>{announcement.offerName}</bdi>):{' '}
            <bdi dir="ltr">{announcement.exactPrice}</bdi>{' '}
            {announcement.perDuration}
          </>
        ) : announcement?.kind === 'market' ? (
          <>
            {announcement.marketLabel}: <bdi>{announcement.summary}</bdi>
          </>
        ) : null}
      </p>

      {marketData ? (
        <>
          <h2 className="m-0 max-w-[var(--readable-width)] text-center text-headline text-label text-balance [overflow-wrap:anywhere]">
            {sharedPackageName ? (
              <bdi>{sharedPackageName}</bdi>
            ) : (
              typeLabels[entry.type]
            )}
          </h2>

          <div ref={gridBox} className="@container w-full">
            <ul
              className={cn(
                'm-0 mx-auto grid w-full list-none gap-4 p-0 pt-3',
                GRID_COLS[count],
              )}
            >
              {resolvedCards.map(({ rank, options, duration, cell }, index) => (
                <PlanCard
                  key={rank}
                  market={market}
                  rank={rank}
                  options={options}
                  duration={duration}
                  cell={cell}
                  onDurationChange={(key) => handleDurationChange(rank, key)}
                  highlighted={rank === highlightedRank && cell !== null}
                  edge={
                    count === 3 && index === 0
                      ? 1
                      : count === 3 && index === 2
                        ? -1
                        : 0
                  }
                  isDesktop={isDesktop}
                  offsetClass={OFFSET[count]}
                  reduced={reduced}
                  dir={dir}
                  rtl={rtl}
                  locale={locale}
                  copy={copy}
                  tierName={tierNames[rank]}
                  durationLabels={durationLabels}
                />
              ))}
            </ul>
          </div>
        </>
      ) : (
        <div className="mx-auto flex max-w-[var(--readable-width)] flex-col items-center py-8 text-center">
          <p role="status" className="m-0 text-body text-label-secondary">
            {outside ? copy.marketEmptyOutside : copy.marketEmptyEgypt}
          </p>
        </div>
      )}
    </div>
  );
}

function PlanCard({
  market,
  rank,
  options,
  duration,
  cell,
  onDurationChange,
  highlighted,
  edge,
  isDesktop,
  offsetClass,
  reduced,
  dir,
  rtl,
  locale,
  copy,
  tierName,
  durationLabels,
}: {
  market: PackageMarket;
  rank: TierRank;
  options: DurationOption[];
  duration: DurationOption | undefined;
  cell: PricingCell | null;
  onDurationChange: (durationKey: string) => void;
  highlighted: boolean;
  edge: -1 | 0 | 1;
  isDesktop: boolean;
  offsetClass: string;
  reduced: boolean;
  dir: 1 | -1;
  rtl: boolean;
  locale: 'en' | 'ar';
  copy: PricingCopy;
  tierName: string;
  durationLabels: Record<string, string>;
}) {
  const headingId = useId();
  const tone = TIER_TONE[rank];
  const outside = market === 'International';
  const durationText = duration ? (durationLabels[duration.key] ?? '') : '';
  const displayPrice = cell
    ? formatExactPrice(cell.amountMinor, cell.currency, locale)
    : null;
  const priceStyle = displayPrice ? priceScaleClass(displayPrice.exact) : null;
  const useNumberFlow =
    displayPrice !== null &&
    displayPrice.animatedValue !== null &&
    !priceStyle?.forceStatic;

  const animate = isDesktop
    ? {
        y: highlighted ? -10 : 0,
        opacity: 1,
        x: edge * 16 * dir,
        scale: edge !== 0 ? 0.97 : 1,
      }
    : { y: 0, opacity: 1, x: 0, scale: 1 };

  const edgeGeometryClass =
    isDesktop && edge !== 0
      ? cn(
          'transform -translate-z-[32px] rotate-y-[6deg]',
          edge === 1
            ? rtl
              ? 'origin-left'
              : 'origin-right'
            : rtl
              ? 'origin-right'
              : 'origin-left',
        )
      : '';

  return (
    <motion.li
      aria-labelledby={headingId}
      initial={reduced ? false : { y: 50, opacity: 1 }}
      animate={reduced ? animate : undefined}
      whileInView={reduced ? undefined : animate}
      viewport={{ once: true }}
      transition={{
        duration: 1.6,
        type: 'spring',
        stiffness: 100,
        damping: 30,
        delay: 0.4,
        opacity: { duration: 0.5 },
      }}
      className={cn(
        'relative flex min-w-0 flex-col rounded-3xl border bg-grouped-secondary p-6 text-center continuous @4xl:px-7 @4xl:py-8',
        highlighted
          ? 'z-10 border-tint'
          : cn('z-0 border-separator-opaque', offsetClass),
        edgeGeometryClass,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <h3
          id={headingId}
          className={cn('m-0 text-headline font-semibold', TONE_LABEL[tone])}
        >
          <bdi>{tierName}</bdi>
        </h3>
        {cell ? (
          <p className="m-0 mt-1 min-w-0 max-w-full text-footnote text-label-secondary [overflow-wrap:anywhere]">
            <bdi>{cell.name}</bdi>
          </p>
        ) : null}

        <div className="mt-4 flex min-h-10 min-w-0 max-w-full flex-wrap items-baseline justify-center gap-x-2 gap-y-1">
          {cell && displayPrice && priceStyle ? (
            <>
              <span
                aria-hidden
                className={cn(
                  'min-w-0 max-w-full font-bold text-label',
                  priceStyle.sizeClass,
                  useNumberFlow
                    ? 'whitespace-nowrap'
                    : 'whitespace-normal [overflow-wrap:anywhere]',
                )}
                dir="ltr"
              >
                {useNumberFlow ? (
                  <NumberFlow
                    value={displayPrice.animatedValue!}
                    locales={intlLocale(locale)}
                    format={{
                      style: 'currency',
                      currency: cell.currency,
                      currencyDisplay: 'code',
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 2,
                      trailingZeroDisplay: 'stripIfInteger',
                    }}
                    transformTiming={{ duration: 500, easing: 'ease-out' }}
                    willChange
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  />
                ) : (
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {displayPrice.exact}
                  </span>
                )}
              </span>
              <span
                aria-hidden
                className="min-w-0 max-w-full text-subheadline font-semibold text-label-secondary [overflow-wrap:anywhere]"
              >
                / {durationText}
              </span>
              <span className="sr-only">
                <bdi dir="ltr">{displayPrice.exact}</bdi>{' '}
                {copy.per.replace('{duration}', durationText)}
              </span>
            </>
          ) : (
            <span className="text-title-3 font-semibold text-label-secondary">
              {copy.notOffered}
            </span>
          )}
        </div>

        {cell && options.length > 1 ? (
          <div className="mt-3 flex justify-center">
            <SegmentedControl
              size="sm"
              aria-label={`${copy.duration}: ${tierName}`}
              value={duration?.key ?? ''}
              onValueChange={onDurationChange}
              segments={options.map((item) => ({
                value: item.key,
                label: durationLabels[item.key] ?? item.key,
              }))}
            />
          </div>
        ) : null}

        {cell ? (
          <>
            {cell.commissionBp !== null ? (
              <p className="m-0 mt-2 text-footnote text-label-secondary">
                {copy.commission}{' '}
                <bdi>
                  {new Intl.NumberFormat(intlLocale(locale), {
                    style: 'percent',
                    maximumFractionDigits: 2,
                  }).format(cell.commissionBp / 10000)}
                </bdi>
              </p>
            ) : null}

            <ul className="m-0 mt-5 flex list-none flex-col gap-2.5 p-0 text-start">
              {copy.features[rank].map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-2 text-subheadline"
                >
                  <Check
                    aria-hidden
                    className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT[tone])}
                  />
                  <span className="min-w-0 text-label [overflow-wrap:anywhere]">
                    {feature}
                  </span>
                </li>
              ))}
            </ul>

            <hr className="my-4 w-full border-0 border-t border-separator" />
            <p className="m-0 mt-auto text-footnote text-label-secondary [overflow-wrap:anywhere]">
              {copy.descriptions[rank]}
            </p>
          </>
        ) : (
          <p className="m-0 mt-3 text-footnote text-label-secondary">
            {outside ? copy.notOfferedOutside : copy.notOfferedEgypt}
          </p>
        )}
      </div>
    </motion.li>
  );
}
