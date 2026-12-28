/** The page's own mark: a handful of the points everything here is drawn with. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const POINTS = Array.from({ length: 34 }, (_, i) => {
  const r = 3.35 * Math.sqrt(i + 0.5);
  return {
    x: Number((28 + r * Math.cos(i * GOLDEN)).toFixed(2)),
    y: Number((28 + r * Math.sin(i * GOLDEN)).toFixed(2)),
    r: i < 14 ? 1.75 : 1.35,
    o: i < 5 ? 1 : i < 14 ? 0.92 : i < 24 ? 0.6 : 0.34,
  };
});
export const PageMark = () => (
  <span className="gm-pagemark" aria-hidden>
    <svg viewBox="0 0 56 56" width="56" height="56">
      {POINTS.map((point) => (
        <circle
          key={`${point.x}:${point.y}`}
          cx={point.x}
          cy={point.y}
          r={point.r}
          opacity={point.o}
          fill="currentColor"
        />
      ))}
    </svg>
  </span>
);
