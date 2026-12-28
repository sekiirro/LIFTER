import { css } from './parts';

/**
 * The Command Center's own mark: the gauge the sidebar uses for this page, reading how much of the month
 * has passed. The hand swings there once when the page opens. A closed month or all time is a full arc.
 * The same fact is written on the page, so the drawing is hidden from assistive technology.
 */
export function TitleMark({ part }: { part: number }) {
  return (
    <span className="ccn-mark" style={css({ '--p': part })} aria-hidden>
      <svg viewBox="4 4 40 40">
        <path d="M12.74 32.50A13 13 0 1 1 35.26 32.50" pathLength={100} />
        <path d="M12.74 32.50A13 13 0 1 1 35.26 32.50" pathLength={100} />
        <g>
          <path d="M24 26V18" />
          <circle cx="24" cy="26" r="2.5" />
        </g>
      </svg>
    </span>
  );
}
