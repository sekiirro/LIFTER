/*
 * WO leaderboard rows (P15W): C55 Item rows, flat (no row hairlines per C55 DELTA-P10W), one rank marker + one username.
 * Rank and username are the ONLY fields (FR-022..FR-024). The rank number is always printed; podium tint (1-3) is
 * decoration, never the sole signal. Rank column accommodates 4 tabular digits (up to 5,000) without colliding at 320px
 * or 200% text resize; username wraps cleanly with overflow-wrap:anywhere while preserving the full identifier.
 */
import { cn } from '../../../lib/utils';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { formatNumber } from '../../../lib/i18n/format';
import { formatRankLabel } from '../../../lib/leaderboard/format';
import type { LeaderboardEntryView } from '../../../lib/leaderboard/projection';
import { rankTone, type RankTone } from '../../../lib/leaderboard/wo-view';
import { Bidi } from '../../ui/Bidi';
import {
  Item,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '../../ui/Item';

const TONE: Record<Exclude<RankTone, null>, string> = {
  yellow: 'bg-yellow-tinted text-yellow-text',
  gray: 'bg-gray-tinted text-gray-text',
  orange: 'bg-orange-tinted text-orange-text',
};

export function RankRows({
  entries,
  locale,
  messages,
  label,
}: {
  entries: readonly LeaderboardEntryView[];
  locale: Locale;
  messages: Messages;
  label: string;
}) {
  return (
    <ItemGroup aria-label={label} className="w-full min-w-0 gap-1">
      {entries.map((entry) => {
        const tone = rankTone(entry.rank);
        return (
          <Item
            key={entry.rank}
            data-testid="leaderboard-row"
            size="sm"
            className="flex-nowrap items-center gap-3 rounded-lg border-0 px-2 py-2.5 transition-colors hover:bg-fill-quaternary"
          >
            <ItemMedia aria-hidden className="shrink-0">
              <span
                className={cn(
                  'inline-flex min-h-[36px] min-w-[4.5ch] shrink-0 items-center justify-center rounded-full px-2.5 text-headline tabular-nums',
                  tone ? TONE[tone] : 'bg-fill-tertiary text-label-secondary',
                )}
              >
                {formatNumber(entry.rank, locale)}
              </span>
            </ItemMedia>
            <ItemContent className="min-w-0 flex-1 basis-0">
              <ItemTitle className="w-full min-w-0">
                <span className="sr-only">
                  {formatRankLabel(
                    entry.rank,
                    messages['leaderboard.rankLabel'],
                    locale,
                  )}
                  {': '}
                </span>
                <Bidi
                  dir="ltr"
                  className="min-w-0 max-w-full [overflow-wrap:anywhere]"
                >
                  {entry.username}
                </Bidi>
              </ItemTitle>
            </ItemContent>
          </Item>
        );
      })}
    </ItemGroup>
  );
}
