import styles from './TodayView.module.css';

/**
 * Sparkline (structure from 21st chatcn Stat Card 45564): non-scaling 2px
 * stroke, soft wash, latest point as an end dot on a card-coloured halo.
 * Decorative — the figure and delta beside it carry the meaning.
 */
export function Sparkline({
  values,
  className,
}: {
  values: number[];
  className?: string;
}) {
  const points = values.filter((v) => Number.isFinite(v));
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map(
    (v, i) =>
      [
        (i / (points.length - 1)) * 94 + 3,
        29 - ((v - min) / span) * 26,
      ] as const,
  );
  const d = xy
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`)
    .join('');
  const [lx, ly] = xy[xy.length - 1]!;
  const [fx] = xy[0]!;
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      className={`${styles.sparkSvg} ${className ?? ''}`}
    >
      <path
        d="M3 3H97 M3 16H97 M3 29H97"
        className={styles.guides}
        vectorEffect="non-scaling-stroke"
      />
      <path d={`${d}L${lx},32L${fx},32Z`} className={styles.sparkArea} />
      <path
        d={d}
        className={styles.sparkLine}
        vectorEffect="non-scaling-stroke"
      />
      {xy.slice(0, -1).map(([x, y]) => (
        <path
          key={x}
          d={`M${x},${y}h0`}
          className={styles.sparkDot}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <path
        d={`M${lx},${ly}h0`}
        className={styles.sparkHalo}
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={`M${lx},${ly}h0`}
        className={styles.sparkDot}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
