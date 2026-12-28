/* Icon paths copied from the approved Priorities prototype. */
const PATHS: Record<string, React.ReactNode> = {
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />,
  checks: <path d="M2.5 12.5 6.5 16.5 14 8.5M10.5 15.5l1 1L19 8.5" />,
  plan: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 9h6M9 13h6M9 17h3" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20c1-3.8 4-6 7.5-6s6.5 2.2 7.5 6" />
    </>
  ),
  swap: (
    <path d="M4 8h13M14 4.5 17.5 8 14 11.5M20 16H7M10 12.5 6.5 16 10 19.5" />
  ),
  wallet: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <rect x="4" y="8" width="16" height="11" rx="2.5" />
      <circle cx="16" cy="13.5" r="1.2" />
    </>
  ),
  calc: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16M12 13v3l2 1.5" />
    </>
  ),
  calx: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16M10 13.5l4 4M14 13.5l-4 4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  alarm: (
    <>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M12 9v4l2.5 1.7M5 3.5 2.5 6M19 3.5 21.500 6M6.7 18.7 4.800 20.700M17.300 18.700l1.900 2" />
    </>
  ),
  hour: (
    <path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 8 4.5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 4.5-8 8.5s8 4.5 8 8.5" />
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8v.01" />
    </>
  ),
  layers: (
    <>
      <path d="m12 4 8.5 4.5L12 13 3.5 8.5z" />
      <path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20c1-3.8 4-6 7.5-6s6.5 2.2 7.5 6" />
    </>
  ),
  cimg: <path d="M4 12.5 8.5 17 20 6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  down: <path d="m6 9 6 6 6-6" />,
  up: <path d="m6 15 6-6 6 6" />,
  chevl: <path d="m15 6-6 6 6 6" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6 6 18" />,
  alert: (
    <>
      <path d="M12 4 21 19.5H3z" />
      <path d="M12 10v4.5M12 17v.01" />
    </>
  ),
  retry: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4h-4" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  kbd: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7.5 14h9" />
    </>
  ),
};

export function Icon({ n, c = '' }: { n: string; c?: string }) {
  return (
    <svg className={`i ${c}`} viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[n]}
    </svg>
  );
}

export function Art({ kind }: { kind: 'err' | 'done' | 'empty' }) {
  const solid = { fill: 'currentColor', stroke: 'none' };
  return (
    <svg
      className="art"
      viewBox="0 0 148 104"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'err' ? (
        <>
          <rect
            className="a1"
            x="22"
            y="22"
            width="104"
            height="66"
            rx="14"
            {...solid}
          />
          <path className="a3" d="M74 40v20M74 70v.5" />
        </>
      ) : kind === 'done' ? (
        <>
          {[18, 43, 68].map((y, i) => (
            <rect
              key={y}
              className={i === 1 ? 'a2' : 'a1'}
              x="24"
              y={y}
              width="100"
              height="18"
              rx="9"
              {...solid}
            />
          ))}
          <path className="a3" d="M58 52l9 9 19-19" strokeWidth="3" />
        </>
      ) : (
        <>
          <rect
            className="a1"
            x="18"
            y="20"
            width="112"
            height="16"
            rx="8"
            {...solid}
          />
          <rect
            className="a2"
            x="18"
            y="44"
            width="84"
            height="16"
            rx="8"
            {...solid}
          />
          <rect
            className="a1"
            x="18"
            y="68"
            width="62"
            height="16"
            rx="8"
            {...solid}
          />
          <circle className="a3" cx="116" cy="76" r="12" />
          <path className="a3" d="M125 85l7 7" />
        </>
      )}
    </svg>
  );
}
