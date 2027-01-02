'use client';

/**
 * The place a client left when they stepped into the dial, opened: what is due, by when, what else they are waiting for
 * and what the coach can do. Answers are never here by themselves; a press brings two or three (COORDINATION 15).
 */
import { Check, ChevronUp, MessageSquareText } from 'lucide-react';
import { useLive, useToday, useWords } from './ctx';
import type { Seat } from './model';
import { Failed, FileLink, Go, KindIcon, Name, Said, Telegram } from './parts';
import type { Answer } from './port';
import { clock, task, unitWord, when, type Lang } from './words';

/** Sent, deadline and now in the order they happened, so being late is a stretch of line and not a colour alone. */
export function Facts({ seat, brief }: { seat: Seat; brief?: boolean }) {
  const { day, l } = useToday();
  const w = useWords();
  const i = seat.lead;
  const start = {
    key: 'from',
    k: w(i.fresh ? 'yours' : i.kind === 'plan' ? 'begun' : 'sent'),
    v: when(day.cal, i.from, l),
  };
  const steps: { key: string; k: string; v: string }[] = seat.at
    ? [{ key: 'done', k: w('done'), v: clock(seat.at) }]
    : i.due === null
      ? [{ ...start, v: `${start.v} · ${w('noDue')}` }]
      : i.due < day.now
        ? [
            start,
            { key: 'due', k: w('dueWas'), v: when(day.cal, i.due, l) },
            { key: 'over', k: w('nowBig'), v: clock(day.now) },
          ]
        : [
            start,
            { key: 'now', k: w('nowBig'), v: clock(day.now) },
            { key: 'due', k: w('due'), v: when(day.cal, i.due, l) },
          ];
  return (
    <dl className="tdy-facts" data-brief={brief || undefined}>
      {steps.map((x) => (
        <div key={x.key} data-step={x.key}>
          <dt>{x.k}</dt>
          <dd>{x.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What else decides this task, when it is not a check-in: the client's own words, or the half that is missing. */
export function Matter({ seat }: { seat: Seat }) {
  const { l } = useToday();
  const w = useWords();
  const i = seat.lead;
  if (seat.at) return null;
  if (i.kind === 'food')
    return (
      <div className="tdy-matter">
        <Said quote>{i.words!}</Said>
        {i.prepared ? (
          <p className="tdy-note">
            <b>
              {w('instead')}: {i.prepared[l]}
            </b>{' '}
            {w('prepared')}
          </p>
        ) : null}
      </div>
    );
  if (i.kind === 'plan' && i.halves)
    return (
      <ul className="tdy-matter tdy-halves">
        {(['workout', 'food'] as const).map((k) => (
          <li key={k} data-there={i.halves![k] || undefined}>
            <span aria-hidden>
              {i.halves![k] ? <Check strokeWidth={3} /> : null}
            </span>
            {w(k === 'workout' ? 'workoutPlan' : 'foodPlan')}
            <small>{w(i.halves![k] ? 'delivered' : 'missing')}</small>
          </li>
        ))}
      </ul>
    );
  return null;
}

/** "84.2 كجم، نزل 0.8": the number, and in words which way it went. */
const told = (x: Answer, l: Lang) => {
  const main = x.unit ? `${x.a} ${unitWord(x.unit, l)}` : x.a;
  if (!x.delta) return main;
  const by = x.delta.replace(/^[-+\u2212]/, '');
  if (Number(by) === 0)
    return `${main}${l === 'ar' ? '، زي ما هو' : ', no change'}`;
  const down = /^[-\u2212]/.test(x.delta);
  return l === 'ar'
    ? `${main}، ${down ? 'نزل' : 'زاد'} ${by}`
    : `${main}, ${down ? 'down' : 'up'} ${by}`;
};

export function Answers() {
  const { l, ask, hush } = useToday();
  const { sel, preview, answers } = useLive();
  const w = useWords();
  if (!sel || sel.at || sel.lead.kind !== 'checkin') return null;
  if (preview === 'idle')
    return (
      <button type="button" className="tdy-ask" onClick={ask}>
        <MessageSquareText aria-hidden />
        {w('answers')}
      </button>
    );
  if (preview === 'failed')
    return <Failed onRetry={ask}>{w('cantAnswers')}</Failed>;
  if (preview === 'denied' || preview === 'answered' || preview === 'gone')
    return (
      <p className="tdy-quiet" role="status">
        {w(
          preview === 'denied'
            ? 'answersDenied'
            : preview === 'answered'
              ? 'answeredAlready'
              : 'answersGone',
        )}
      </p>
    );
  if (preview === 'ok' && !answers.length)
    return (
      <p className="tdy-quiet" role="status">
        {w('answersNone')}
      </p>
    );
  return (
    <div
      className="tdy-answers"
      data-loading={preview === 'loading' || undefined}
      aria-busy={preview === 'loading'}
    >
      {preview === 'loading'
        ? [0, 1].map((k) => (
            <div key={k}>
              <i />
              <i />
            </div>
          ))
        : answers.map((x, k) => (
            <div key={k} data-short={x.a.length < 22 || undefined}>
              <span>{x.q[l]}</span>
              <Said>{told(x, l)}</Said>
            </div>
          ))}
      {preview === 'ok' ? (
        <button
          type="button"
          className="tdy-hush"
          onClick={hush}
          aria-label={w('hideAnswers')}
        >
          <ChevronUp aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/** Everything this client waits for, always in the same order, with the one that is open now. */
function Tasks({ seat }: { seat: Seat }) {
  const { l, press } = useToday();
  const w = useWords();
  if (seat.at || !seat.more.length)
    return (
      <p>
        <KindIcon kind={seat.lead.kind} />
        {task(seat.lead, l)}
      </p>
    );
  const all = [seat.lead, ...seat.more].sort(
    (a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || a.from - b.from,
  );
  return (
    <div className="tdy-tasks" role="group" aria-label={w('tasksOf')}>
      {all.map((i) => (
        <button
          key={i.id}
          type="button"
          aria-pressed={i === seat.lead}
          onClick={() => press(i, false)}
        >
          <KindIcon kind={i.kind} />
          {task(i, l)}
        </button>
      ))}
    </div>
  );
}

export function Acts({ seat }: { seat: Seat }) {
  const w = useWords();
  const i = seat.lead;
  return (
    <div className="tdy-acts">
      {seat.at ? null : (
        <Go i={i}>
          {w(
            i.kind === 'checkin'
              ? 'review'
              : i.kind === 'plan'
                ? 'write'
                : i.prepared
                  ? 'publish'
                  : 'pick',
          )}
        </Go>
      )}
      <Telegram who={seat.who} icon />
      <FileLink who={seat.who} icon />
    </div>
  );
}

export function Place({ seat }: { seat: Seat }) {
  const { day } = useToday();
  const { preview } = useLive();
  return (
    <div
      className="tdy-place"
      data-late={
        (!seat.at && seat.lead.due !== null && seat.lead.due < day.now) ||
        undefined
      }
    >
      <header>
        <h2>
          <Name who={seat.who} />
        </h2>
        <Tasks seat={seat} />
      </header>
      {/* The panel never changes its height: open answers take the room of the timeline, whose deadline stays. */}
      <div className="tdy-mid">
        <Facts seat={seat} brief={preview === 'loading' || preview === 'ok'} />
        <Matter seat={seat} />
        <Answers />
      </div>
      <Acts seat={seat} />
    </div>
  );
}
