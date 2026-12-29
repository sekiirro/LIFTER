'use client';

/** The client's own words, then the one act. Reading changes nothing. */
import { Check, CircleAlert, RotateCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Item } from '../../../../lib/team/work';
import { Again, intoSight, momentText, useSettle } from '../kit';
import { useDesk, type Line } from '../store';
import { whoDid } from '../words';

const long = (a: Line) => a.value.length > 40;

export function Answer({ i, onNext }: { i: Item; onNext?: () => void }) {
  const { t, answers, read } = useDesk();
  const got = answers[i.id];
  /* What was not read cannot be marked as read: without the answers there is no act. */
  if (got === 'lost')
    return (
      <div ref={intoSight} className="gec-lost" role="alert">
        <p>
          <CircleAlert size={18} aria-hidden />
          {t.answerFailed}
        </p>
        <Again busy={false} onAgain={() => read(i)} />
      </div>
    );
  if (!got || got === 'busy')
    return (
      <div className="gec-wait" role="status" aria-label={t.reading}>
        <i />
        <i />
        <i />
      </div>
    );
  const said = got.filter((a) => a.value.trim());
  const blank = got.length - said.length;
  return (
    <div className="gec-answer">
      {said.length ? (
        <dl>
          {/* What the client wrote comes first and large, the facts of the week after it. */}
          {said
            .toSorted((a, b) => Number(long(b)) - Number(long(a)))
            .map((a, k) => (
              <div key={k} data-long={long(a) || undefined}>
                <dt>{a.label}</dt>
                {/* A bare number has no direction of its own: it stands under its question like everything else. */}
                <dd dir={/\p{L}/u.test(a.value) ? 'auto' : undefined}>
                  {a.value}
                  {a.unit ? <small> {a.unit}</small> : null}
                </dd>
              </div>
            ))}
        </dl>
      ) : null}
      {blank ? <small>{t.blank(blank)}</small> : null}
      <Review i={i} onNext={onNext} />
    </div>
  );
}

function Review({ i, onNext }: { i: Item; onNext?: () => void }) {
  const { t, l, work, acts, done, review, check } = useDesk();
  const act = acts[i.id] ?? 'idle';
  const settle = useSettle();
  const by = done[i.id];
  /* Their next week takes the place of this one, so the count can stay as it was: said, not left to be wondered at. */
  const another = work.groups.some((g) =>
    g.items.some(
      (x) => x.client === i.client && x.kind === 'checkin' && x.id !== i.id,
    ),
  );
  const scene =
    act === 'checking' || act === 'lost'
      ? 'lost'
      : act === 'busy' || act === 'unsaved'
        ? 'idle'
        : act;
  return (
    <div className="gec-act" aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={scene}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.09 } }}
          transition={settle}
        >
          {act === 'done' && by ? (
            <p className="gec-receipt">
              <i>
                <Check size={18} strokeWidth={2.6} aria-hidden />
              </i>
              <b>
                {whoDid(t, by, momentText(by.at, work.asOf, l))}
                {another ? <small>{t.another}</small> : null}
              </b>
              {onNext ? (
                <button type="button" className="gec-do" onClick={onNext}>
                  {t.nextOne}
                </button>
              ) : null}
            </p>
          ) : act === 'lost' || act === 'checking' ? (
            <div ref={intoSight} className="gec-lost" role="alert">
              <p>
                <CircleAlert size={18} aria-hidden />
                {t.lost}
              </p>
              <button
                type="button"
                className="gec-do"
                aria-disabled={act === 'checking'}
                onClick={() => act === 'lost' && check(i)}
              >
                <RotateCw
                  size={18}
                  aria-hidden
                  data-spin={act === 'checking' || undefined}
                />
                {act === 'checking' ? t.checking : t.check}
              </button>
            </div>
          ) : act === 'denied' || act === 'closed' ? (
            <div ref={intoSight} className="gec-lost" role="alert">
              <p>
                <CircleAlert size={18} aria-hidden />
                {act === 'denied' ? t.denied : t.closed}
              </p>
            </div>
          ) : (
            <>
              {act === 'unsaved' ? (
                <p className="gec-unsaved" role="alert">
                  {t.unsaved}
                </p>
              ) : null}
              <button
                type="button"
                className="gec-do"
                data-wide=""
                aria-disabled={act === 'busy'}
                onClick={() => act !== 'busy' && review(i)}
              >
                {act === 'busy' ? (
                  <RotateCw size={18} aria-hidden data-spin="" />
                ) : (
                  <Check size={18} strokeWidth={2.6} aria-hidden />
                )}
                {act === 'busy' ? t.marking : t.mark}
              </button>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
