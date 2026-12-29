import { Hourglass } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { calm } from '../../po/links/logic';
import { play } from '../../po/links/motion';
import { GLIDE } from './motion';

/** What has happened, what waits, and when money is recorded: three moments, and where things stand among them. */
export function Moments({
  at,
  of,
  way,
}: {
  at: 0 | 1;
  of: readonly (readonly [string, string])[];
  /** The way to what waits, while the main action is something else. */
  way?: ReactNode;
}) {
  const list = useRef<HTMLOListElement>(null);
  const was = useRef(at);
  /* Saved: the light leaves the first moment and goes along the line to the one that waits for somebody. */
  useLayoutEffect(() => {
    const el = list.current!,
      from = was.current;
    was.current = at;
    if (from === at || calm()) return;
    const [a, b] = [...el.querySelectorAll('i')].map((x) =>
      x.getBoundingClientRect(),
    );
    const light = document.createElement('u');
    light.ariaHidden = 'true';
    el.children[at]!.append(light);
    el.dataset.gliding = '';
    const run = play(
      light,
      [
        { transform: `translate(${a!.x - b!.x}px, ${a!.y - b!.y}px)` },
        { transform: 'none' },
      ],
      { duration: 620, easing: GLIDE, fill: 'both' },
    );
    const end = () => {
      delete el.dataset.gliding;
      light.remove();
    };
    run.onfinish = end;
    return () => {
      run.cancel();
      end();
    };
  }, [at]);
  return (
    <ol ref={list} className="ad-moments" data-at={at}>
      {of.map(([what, more], i) => (
        <li key={i} aria-current={i === at ? 'step' : undefined}>
          <i aria-hidden>
            {i === 0 && at ? (
              <svg className="ad-tick" viewBox="0 0 16 16" width={16}>
                <path d="M3 8.500l3.300 3.300L13 4.800" pathLength={1} />
              </svg>
            ) : i === 1 && at ? (
              <Hourglass size={13} strokeWidth={2.4} />
            ) : null}
          </i>
          <b>{what}</b>
          <span>
            {more}
            {i === at ? way : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
