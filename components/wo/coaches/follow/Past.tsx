'use client';

/**
 * What was reviewed in the last seven days, quiet at the foot of the lane and read only when somebody opens it. A review
 * that was not accepted says so and why: it is never counted as done well.
 */
import { ChevronDown, CircleAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Group, Reviewed } from '../../../../lib/team/work';
import { Again, momentText, useSettle } from '../kit';
import { useDesk } from '../store';
import { num, whoDid } from '../words';

const FOLD = { gridTemplateRows: '0fr', opacity: 0 };
const OPEN = { gridTemplateRows: '1fr', opacity: 1 };

export function Past({ g }: { g: Group }) {
  const { t, l, port, work } = useDesk();
  const settle = useSettle();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Reviewed[] | null>(null);
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const { id, reviewed, rejected } = g;
  const load = async (before?: Reviewed) => {
    const mine = ++seq.current;
    setBusy(true);
    const got = await port.reviewed(id, before);
    if (mine !== seq.current) return;
    setBusy(false);
    setLost(!got);
    if (got) setList((x) => (before ? [...(x ?? []), ...got] : got));
  };
  const now = useRef(load);
  useEffect(() => {
    now.current = load;
  });
  /* One more was reviewed while this is open: it is read again, from the newest. */
  useEffect(() => {
    if (open) void now.current();
  }, [open, reviewed, rejected]);
  if (!reviewed) return null;
  const rest = list ? reviewed - list.length : 0;
  return (
    <div className="gla-past">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((x) => !x)}
      >
        <span>
          {t.pastT} <b className="gec-num">{num(reviewed)}</b>
        </span>
        {rejected ? (
          <em className="gec-num">
            <CircleAlert size={16} aria-hidden />
            {t.notTaken(rejected)}
          </em>
        ) : null}
        <ChevronDown size={18} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (list || lost) ? (
          <motion.div
            className="gla-open"
            initial={FOLD}
            animate={OPEN}
            exit={FOLD}
            transition={settle}
          >
            <ul>
              {list?.map((i) => (
                <li key={i.id} data-state={i.state}>
                  <bdi>{t.person(i.name)}</bdi>
                  <span>{t.pastState[i.state]}</span>
                  <small>{whoDid(t, i, momentText(i.at, work.asOf, l))}</small>
                  {i.reason ? (
                    <p>
                      {t.whyRejected}: <q dir="auto">{i.reason}</q>
                    </p>
                  ) : null}
                </li>
              ))}
              {lost ? (
                <li className="gla-lost" role="alert">
                  {list ? t.moreFailed : t.failed}{' '}
                  <Again
                    quiet
                    busy={busy}
                    onAgain={() => void load(list?.at(-1))}
                  />
                </li>
              ) : rest > 0 && list?.length ? (
                <li>
                  <button
                    type="button"
                    className="gec-link"
                    aria-disabled={busy}
                    onClick={() => busy || void load(list.at(-1))}
                  >
                    {t.more(rest)}
                  </button>
                </li>
              ) : null}
            </ul>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
