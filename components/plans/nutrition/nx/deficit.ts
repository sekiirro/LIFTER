'use client';

/*
 * A word about a large deficit. It is said once the number has come to rest, once for each time the line is crossed, and
 * it takes itself back when the deficit does. It holds nothing up: what must stop a coach is written under the target and
 * stays there (`guards`), and the mark beside the number keeps the reasons for as long as they are true.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { LARGE_DEFICIT } from '../../../../lib/nutrition-lab/energy';
import { useToast } from '../../../ui/Toast';
import { useLab, useLabStore, useT } from './store';

/** What was already said about a client: whether the deficit is over the line, and when it was last mentioned. */
export type Said = { over: boolean; at: number };
/** Going back and forth over the line is one conversation, not many. */
export const QUIET = 120_000;
/** Once over, a hair under the line is still the same deficit. */
const SLACK = 0.02;

export function weigh(
  was: Said | undefined,
  /** How much of the need is taken away, from 0 to 1. */
  share: number,
  /** The day already has this target: it was looked at and chosen. */
  accepted: boolean,
  now: number,
): { next: Said; say: boolean; drop: boolean } {
  const over = share >= LARGE_DEFICIT - (was?.over ? SLACK : 0);
  const say =
    over && !was?.over && !accepted && now - (was?.at ?? -QUIET) >= QUIET;
  return {
    next: { over, at: say ? now : (was?.at ?? -QUIET) },
    say,
    drop: Boolean(was?.over) && !over,
  };
}

const KEY = 'deficit';
/** For as long as the tab is open. */
const said = new Map<string, Said>();
const inHand = () =>
  document.querySelector('.nx-energy[data-held], .nx-scrub[data-pulling]') !==
  null;

/** The calculator is kept ready in two places, and only one of them is in front of the coach. */
const inSight = (node: HTMLElement | null) =>
  node !== null &&
  node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
  !node.closest('[inert], [data-aside]');

export function useDeficitWord(
  head: RefObject<HTMLElement | null>,
  share: number | null,
  accepted: boolean,
) {
  const lab = useLabStore();
  const t = useT();
  const { warning, dismiss } = useToast();
  const client = lab.get().init.clientId;
  /* A tool that is put away is not in front of anybody, so its number waits until it is opened. */
  const tool = useLab((s) => `${s.tool}:${s.open}:${s.calc.tab}`);
  const speak = useRef(() => {});
  useEffect(() => {
    speak.current = () =>
      warning(
        t(
          'العجز ده كبير بالنسبة لاحتياج العميل.',
          'This is a large deficit for this client’s daily need.',
        ),
        {
          key: KEY,
          beside: head.current?.closest('.nx-calc'),
          clear: head.current
            ?.closest('.nx-calc')
            ?.querySelector('.nx-calc-foot'),
          detail: t(
            'راجع الهدف قبل ما تعتمده.',
            'Check the target before you set it.',
          ),
        },
      );
  });
  useEffect(() => {
    if (share === null) return;
    const was = said.get(client);
    const back = weigh(was, share, accepted, performance.now());
    if (back.drop) {
      said.set(client, back.next);
      dismiss(KEY);
      return;
    }
    let timer = 0;
    const settle = () => {
      if (inHand()) {
        timer = window.setTimeout(settle, 200);
        return;
      }
      if (!inSight(head.current)) return;
      const { next, say } = weigh(
        said.get(client),
        share,
        accepted,
        performance.now(),
      );
      said.set(client, next);
      if (say) speak.current();
    };
    timer = window.setTimeout(settle, 520);
    return () => window.clearTimeout(timer);
  }, [share, accepted, client, tool, head, dismiss]);
}
