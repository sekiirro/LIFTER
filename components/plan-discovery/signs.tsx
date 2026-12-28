/*
 * Signs that do what they mean. Each is still until it arrives, is pointed at, or changes; none of them loops.
 * Studied from the approved Registration Links signs: drawn in, answered once, then quiet.
 */
import type { Goal } from '../../lib/plan-discovery/types';
import { GoalGlyph } from './art';
import { Face } from './kit';

const turn = (i: number, of: number, r: number) => ({
  cx: 12 + Math.cos((i / of) * 2 * Math.PI) * r,
  cy: 12 + Math.sin((i / of) * 2 * Math.PI) * r,
});
/** No goal yet: a compass whose needle has nowhere to point. Pointed at, it tries down, then up, and gives up. */
export function SeekSign({ size = 20 }: { size?: number }) {
  return (
    <svg
      className="d3-seek"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      aria-hidden
    >
      <g className="d3-seek-ring">
        {Array.from({ length: 9 }, (_, i) => {
          const { cx, cy } = turn(i, 9, 8.6);
          return (
            <circle
              key={i}
              cx={cx.toFixed(2)}
              cy={cy.toFixed(2)}
              r="1.25"
              fill="currentColor"
              style={{ animationDelay: `${120 + i * 34}ms` }}
            />
          );
        })}
      </g>
      <g className="d3-seek-needle">
        <path
          d="M9.200 12h6.600"
          stroke="currentColor"
          strokeWidth="2.200"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
/** Opens and closes. The two arms of the arrow slide over each other and are a cross. */
export function Fold({ open, size = 20 }: { open: boolean; size?: number }) {
  return (
    <svg
      className="d3-arms"
      data-open={open || undefined}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden
    >
      <path d="m9 9 6 6" />
      <path d="m15 9-6 6" />
    </svg>
  );
}
/** Two knobs on two rails. They pass each other when something is set. */
export function Knobs({ size = 20 }: { size?: number }) {
  return (
    <svg
      className="d3-knobs"
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M3 6.500h14M3 13.500h14" />
      <circle cx="7" cy="6.500" r="2.300" />
      <circle cx="13" cy="13.500" r="2.300" />
    </svg>
  );
}
/** Two plans facing each other. Pointed at, they trade places. */
export function FaceOff({ size = 19 }: { size?: number }) {
  return (
    <svg
      className="d3-faceoff"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <g>
        <path d="M4 8.500h13" />
        <path d="m13.500 5 3.500 3.500-3.500 3.500" />
      </g>
      <g>
        <path d="M20 16H7" />
        <path d="M10.500 12.500 7 16l3.500 3.500" />
      </g>
    </svg>
  );
}
/** Kept as a template: the plus is written on the ribbon, and the ribbon drops a little. */
export function Keep({ size = 19 }: { size?: number }) {
  return (
    <svg
      className="d3-keep"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 21 12 17l-6 4V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" />
      <path data-plus pathLength={1} d="M12 7v6" />
      <path data-plus pathLength={1} d="M9 10h6" />
    </svg>
  );
}
/** Not for this coach. The shackle drops when it is pointed at. */
export function Locked({ size = 17 }: { size?: number }) {
  return (
    <svg
      className="d3-locked"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M8 11V7.500a4 4 0 0 1 8 0V11" />
      <rect x="5" y="11" width="14" height="9.500" rx="2.500" />
    </svg>
  );
}
/** A stack of days: the templates library. A person: the plans of clients. The same two shapes mark every plan. */
export function SourceSign({
  source,
  size = 20,
}: {
  source: 'templates' | 'clients';
  size?: number;
}) {
  return source === 'templates' ? (
    <svg
      className="d3-source"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3.500" y="5" width="17" height="6" rx="2.200" />
      <rect x="3.500" y="14" width="12" height="6" rx="2.200" />
    </svg>
  ) : (
    <svg
      className="d3-source"
      data-person
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4.500 20.500c.7-4 3.600-6 7.500-6s6.800 2 7.500 6" />
    </svg>
  );
}
/** What kind of plan a row is, by its shape: a square tile with the goal's curve for a template, a round face for a client. */
export function Mark({
  source,
  name,
  goal,
  size = 40,
}: {
  source: 'templates' | 'clients';
  name: string;
  goal: Goal | null;
  size?: number;
}) {
  if (source === 'clients') return <Face name={name} size={size} />;
  return (
    <span
      className="d3-tile"
      data-goal={goal ?? 'none'}
      style={{ inlineSize: size, blockSize: size }}
    >
      {goal ? (
        <GoalGlyph goal={goal} size={Math.round(size * 0.58)} />
      ) : (
        <SeekSign size={Math.round(size * 0.55)} />
      )}
    </span>
  );
}
