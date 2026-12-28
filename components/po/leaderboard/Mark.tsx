/** The page's own sign: two orders crossing. */
export const Mark = () => (
  <span className="lb-mark" aria-hidden data-scope-theme="light">
    <svg viewBox="0 0 56 56">
      <defs>
        <linearGradient
          id="lb-mark-g"
          gradientUnits="userSpaceOnUse"
          x1="10"
          x2="46"
          y1="0"
          y2="0"
        >
          <stop offset="0" stopColor="currentColor" stopOpacity="0.1" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
      </defs>
      <path
        d="M9 41C28 41 28 17 47 17"
        fill="none"
        stroke="url(#lb-mark-g)"
        strokeWidth="9"
      />
      <path
        d="M9 17C28 17 28 40 47 40"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.500"
        opacity="0.5"
      />
    </svg>
  </span>
);
