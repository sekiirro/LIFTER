'use client';

/*
 * Workspace chooser for roles whose shell has no workspace switcher (PO, trainer, sales).
 * C42 select; navigates with ?workspace=. Enables client-side type-ahead filtering and bounded
 * rendering (50 options + always-visible selected workspace) when the loaded list is long (SOL-P15W-10 / AR-P15W-6).
 */
import { usePathname, useRouter } from 'next/navigation';
import type { Locale } from '../../../lib/design/preferences';
import { formatNumber } from '../../../lib/i18n/format';
import { fillTemplate } from '../../../lib/leaderboard/wo-view';
import { Select } from '../../ui/Select';

const SEARCH_THRESHOLD = 12;
const MAX_VISIBLE_OPTIONS = 50;

export function WorkspaceSelectNav({
  workspaces,
  selectedId,
  label,
  closeLabel,
  searchPlaceholder,
  showingCountTemplate,
  noMatchesLabel,
  locale = 'en',
  dir,
  disabled = false,
}: {
  workspaces: readonly { id: string; name: string }[];
  selectedId: string;
  label: string;
  closeLabel: string;
  searchPlaceholder?: string;
  showingCountTemplate?: string;
  noMatchesLabel?: string;
  locale?: Locale;
  dir: 'ltr' | 'rtl';
  disabled?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isLong = workspaces.length > SEARCH_THRESHOLD;
  return (
    <div className="w-full min-w-0 max-w-full sm:w-fit sm:min-w-[16rem] sm:max-w-[24rem]">
      <Select
        label={label}
        closeLabel={closeLabel}
        dir={dir}
        disabled={disabled}
        value={selectedId}
        searchable={isLong}
        searchPlaceholder={searchPlaceholder}
        maxVisibleOptions={isLong ? MAX_VISIBLE_OPTIONS : undefined}
        showingCountText={
          showingCountTemplate
            ? (shown, total) =>
                fillTemplate(showingCountTemplate, {
                  shown: formatNumber(shown, locale),
                  total: formatNumber(total, locale),
                })
            : undefined
        }
        noMatchesText={noMatchesLabel}
        onChange={(id) =>
          router.push(`${pathname}?workspace=${encodeURIComponent(id)}`)
        }
        data={workspaces.map((w) => ({
          value: w.id,
          label: w.name,
          labelNode: <bdi>{w.name}</bdi>,
        }))}
      />
    </div>
  );
}
