/** The page's own mark: a faded page with one place lit and a word beside it. */
export function TileMark() {
  return (
    <span className="tg-tile-mark" aria-hidden>
      <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
        <rect
          x="13"
          y="13"
          width="30"
          height="30"
          rx="7"
          fill="currentColor"
          opacity=".26"
        />
        <rect
          x="17"
          y="19"
          width="10"
          height="3"
          rx="1.5"
          fill="currentColor"
          opacity=".4"
        />
        <rect
          x="17"
          y="35"
          width="14"
          height="3"
          rx="1.5"
          fill="currentColor"
          opacity=".4"
        />
        <rect
          x="21"
          y="24.5"
          width="17"
          height="8"
          rx="4"
          fill="currentColor"
        />
        <path
          d="M33 36.6c0-.9.7-1.6 1.6-1.6H45c1.7 0 3 1.3 3 3v5c0 1.700-1.300 3-3 3h-9c-1.700 0-3-1.300-3-3v-6.400Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}
