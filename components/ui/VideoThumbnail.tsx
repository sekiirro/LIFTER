/*
 * C58 shadcnspace aspect-ratio-04 "Video Thumbnail Aspect Ratio" (21st 28693), Commit B. Upstream:
 * components/vendor/shadcnspace__aspect-ratio-04/commit-a/upstream/component.tsx
 * Kept: 16:9 rounded media surface, centred round play button over a dim scrim, bottom-corner badge, hover scrim + play scale.
 * Deltas: components/vendor/shadcnspace__aspect-ratio-04/DELTA-P17W.md
 */
import { Dumbbell, Play } from 'lucide-react';
import { cn } from '../../lib/utils';

const SURFACE =
  'group relative block aspect-video w-full overflow-hidden rounded-2xl continuous bg-fill-tertiary';

/** A linked video reference: opens the https video in a new tab (no embedded third-party player, no runtime CDN). */
export function VideoThumbnail({
  href,
  host,
  label,
  className,
}: {
  href: string;
  /** Host badge text (upstream: the duration badge). */
  host: string | null;
  /** Accessible name of the link. */
  label: string;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={host ? undefined : label}
      data-slot="video-thumbnail"
      className={cn(
        SURFACE,
        'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
        className,
      )}
    >
      <span
        aria-hidden
        className="absolute inset-0 bg-[var(--overlay)] opacity-60 transition-opacity group-hover:opacity-80 motion-reduce:transition-none"
      />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-background/95 text-label transition-transform group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
          <Play
            aria-hidden
            className="size-6 translate-x-px fill-current rtl:-scale-x-100"
          />
        </span>
      </span>
      {host ? <span className="sr-only">{label} </span> : null}
      {host ? (
        <span className="absolute bottom-2 end-2 rounded bg-[var(--bg-grouped-secondary)] px-1.5 py-0.5 text-caption-1 font-medium text-label">
          <bdi dir="ltr">{host}</bdi>
        </span>
      ) : null}
    </a>
  );
}

/** Same surface when the exercise has no video yet (spec: honest empty field, never a fake player). */
export function VideoPlaceholder({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <div
      data-slot="video-placeholder"
      className={cn(
        'relative flex w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl continuous bg-fill-tertiary py-8 text-label-secondary lg:aspect-video lg:py-0',
        className,
      )}
    >
      <Dumbbell aria-hidden className="size-8 lg:size-10" />
      <span className="text-subheadline">{label}</span>
    </div>
  );
}
