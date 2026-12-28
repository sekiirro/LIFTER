'use client';

/*
 * The one question a suggestion asks. It stands where it was asked for: the button under the day's donut becomes the
 * two answers, right below the numbers they are about. When that place is out of sight, because the column is folded,
 * a tool stands over it or the card was scrolled away, the same two answers stand in the head of the plan, where
 * "Publish" was. Never both, never over a food, and it waits as long as the coach does.
 */
import { Scale } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { cameIn, command, showComing } from './commands';
import { Fold } from './kit';
import { nudge } from './motion';
import { asks, useLab, useLabStore, useT, type Way, hasKinds } from './store';
import { Keys, Segmented } from './ui';

/** What the question is about, for whoever hears it. */
export const useAsking = () => {
  const t = useT();
  const kind = useLab((s) => s.proposal?.kind);
  return kind === 'bring'
    ? t('الخطة اللي جاية', 'What is coming in')
    : t('الكميات الجديدة', 'The new amounts');
};

/** Meals that come to a day that has its own: beside them, or in their place. Shown at once, decided after. */
export function ComingWay({ size }: { size?: 'sm' }) {
  const lab = useLabStore();
  const t = useT();
  const proposal = useLab((s) => s.proposal);
  const now = proposal?.coming;
  /* What it said stays while it closes. */
  const [way, setWay] = useState<Way>('add');
  if (now?.way && now.way !== way) setWay(now.way);
  return (
    <Segmented<Way>
      size={size}
      label={t('الوجبات الجديدة', 'The new meals')}
      value={way}
      onChange={(next) => {
        const { docs } = now ?? {};
        if (!proposal || !now || !docs) return;
        lab.propose({
          ...proposal,
          doc: docs[next],
          coming: { ...now, way: next },
          done: cameIn(lab, next, now.fresh.size),
        });
        showComing(lab);
      }}
      options={[
        { value: 'add', label: t('مع وجبات اليوم', 'With today’s') },
        { value: 'replace', label: t('بدل وجبات اليوم', 'Instead of them') },
      ]}
    />
  );
}

/** What was a different button a moment ago does not take the second half of a double press. */
function useAnswers() {
  const lab = useLabStore();
  const asking = useLab((s) => asks(s.proposal));
  const since = useRef(0);
  useEffect(() => {
    if (asking) since.current = performance.now();
  }, [asking]);
  const fresh = () => performance.now() - since.current < 380;
  return {
    asking,
    yes: () => !fresh() && lab.acceptProposal(),
    no: () => !fresh() && lab.propose(null),
  };
}
/** Something else was tried first: the question says that it is still here. */
function useAsked(node: RefObject<HTMLElement | null>, here: boolean) {
  const asked = useLab((s) => s.asked);
  const seen = useRef(asked);
  useEffect(() => {
    if (asked === seen.current) return;
    seen.current = asked;
    if (here) nudge(node.current);
  }, [asked, here, node]);
}

export function BalanceGo() {
  const lab = useLabStore();
  const t = useT();
  const { asking, yes, no } = useAnswers();
  const name = useAsking();
  const way = useLab((s) => Boolean(s.proposal?.coming?.way));
  /* A day with training meals, or one that is getting some, has a row for this already, above. */
  const above = useLab(hasKinds);
  const box = useRef<HTMLDivElement>(null);
  const covered = useLab((s) => s.shape.meals);
  useAsked(box, !covered);
  useEffect(() => {
    const node = box.current;
    if (!asking || !node) return;
    if (covered) {
      lab.set({ asking: false });
      return;
    }
    const watch = new IntersectionObserver(
      ([entry]) => lab.set({ asking: entry!.intersectionRatio > 0.9 }),
      { threshold: [0, 0.9, 1] },
    );
    watch.observe(node);
    return () => {
      watch.disconnect();
      lab.set({ asking: false });
    };
  }, [asking, covered, lab]);
  return (
    <div
      ref={box}
      className="nx-go"
      data-keep=""
      data-asking={asking || undefined}
      role={asking ? 'group' : undefined}
      aria-label={asking ? name : undefined}
    >
      {!above && (
        <Fold open={way} className="nx-go-way">
          <ComingWay />
        </Fold>
      )}
      <button
        type="button"
        className="nx-btn nx-go-main"
        onClick={asking ? yes : () => command('balance').run(lab)}
      >
        <span aria-hidden={asking || undefined}>
          <Scale size={16} aria-hidden />
          {t('اظبط الكميات على الهدف', 'Balance to target')}
        </span>
        <span aria-hidden={!asking || undefined}>{t('طبّق', 'Apply')}</span>
      </button>
      <button
        type="button"
        className="nx-btn nx-go-no"
        inert={!asking}
        onClick={no}
      >
        {t('سيبها زي ما كانت', 'Keep as it was')}
      </button>
    </div>
  );
}

/** The same two answers in the head of the plan. */
export function BarAnswers() {
  const t = useT();
  const { asking, yes, no } = useAnswers();
  const name = useAsking();
  const here = useLab((s) => asks(s.proposal) && !s.asking);
  const way = useLab((s) => Boolean(s.proposal?.coming?.way));
  const box = useRef<HTMLDivElement>(null);
  useAsked(box, here);
  return (
    <div
      ref={box}
      className="nx-bar-ask"
      data-on={(asking && here) || undefined}
      inert={!here}
      role="group"
      aria-label={name}
    >
      {way && <ComingWay size="sm" />}
      <button type="button" className="nx-btn" onClick={no}>
        {t('سيبها زي ما كانت', 'Keep as it was')}
        <Keys combo="esc" />
      </button>
      <button
        type="button"
        className="nx-btn"
        data-kind="primary"
        onClick={yes}
      >
        {t('طبّق', 'Apply')}
        <Keys combo="enter" />
      </button>
    </div>
  );
}
