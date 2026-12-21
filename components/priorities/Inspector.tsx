'use client';

/* The selected priority: one sentence, the action, state, timeline and facts. */
import Link from 'next/link';
import {
  copyFor,
  duration,
  FAMILY,
  fDay,
  fFull,
  fill,
  fOn,
  fTime,
  fWeekDay,
  fWhen,
  KIND_ICON,
  plural,
  type Lang,
  type PriorityRow,
} from '../../lib/priorities/model';
import { stageLabel } from '../../lib/priorities/present';
import { Art, Icon } from './icons';

const DAY = 864e5;

/** Renders the copy's <b> and {c} placeholders without injecting HTML. */
function Sentence({ text, name }: { text: string; name: string }) {
  return text.split(/(<b>.*?<\/b>|\{c\})/g).map((part, i) =>
    part === '{c}' ? (
      <bdi dir="auto" key={i}>
        {name}
      </bdi>
    ) : part.startsWith('<b>') ? (
      <b key={i}>{part.slice(3, -4)}</b>
    ) : (
      part
    ),
  );
}

function sentenceFor(row: PriorityRow, lang: Lang, now: number) {
  const c = copyFor(lang);
  const overdue = (row.dueDays ?? 0) < 0;
  const at =
    row.kind === 'approval' || row.kind === 'replacement'
      ? row.arrived
      : (row.due ?? row.arrived);
  const k = row.kind;
  const key =
    k === 'review' || k === 'plan'
      ? `s_${k}${overdue ? '_late' : ''}`
      : k === 'payment' && row.dueDays === 0
        ? 's_payment_today'
        : `s_${k}`;
  const template = c[key as keyof typeof c];
  return fill(template, {
    d: fOn(at, lang, now),
    // Same elapsed figure as the row chip, so the two never disagree.
    late:
      overdue && row.due !== null
        ? duration(now - row.due, lang)
        : plural(1, 'day', lang),
  });
}

type Step = {
  label: string;
  at: number;
  time: string;
  cls: string;
  tag?: string;
};

/** Real events only: recorded stage times, the existing due date, and now. */
function stepsFor(
  row: PriorityRow,
  lang: Lang,
  now: number,
  messages: Record<string, string>,
): Step[] {
  const c = copyFor(lang);
  const overdue = (row.dueDays ?? 0) < 0;
  const steps: Step[] = [];
  const add = (label: string, at: number, cls = '', time = fFull(at, lang)) =>
    steps.push({ label, at, cls, time });
  if (row.kind === 'approval') add(c.sp_signup, row.arrived);
  if (row.kind === 'replacement') add(c.sp_req, row.arrived);
  if (row.kind === 'exp_soon') add(c.sp_notice, row.arrived);
  for (const activity of row.item?.activities ?? []) {
    const at = activity.createdAt ? Date.parse(activity.createdAt) : Number.NaN;
    if (!Number.isNaN(at))
      add(stageLabel(activity.stage, messages), at, overdue ? 'lateseg' : '');
  }
  if (row.due !== null) {
    if (row.kind === 'exp_soon')
      add(c.sp_ends, row.due, 'future', fWeekDay(row.due, lang));
    else if (row.kind === 'expired')
      add(c.sp_ended, row.due, '', fWeekDay(row.due, lang));
    else
      add(
        c.sp_due,
        row.due,
        overdue ? 'bad lateseg' : now < row.due ? 'future' : '',
        fWeekDay(row.due, lang),
      );
  }
  const late = overdue && ['review', 'plan', 'payment'].includes(row.kind);
  steps.push({
    label: c.sp_now,
    at: now,
    time: fTime(now, lang),
    cls: late ? 'now bad' : 'now',
    tag: late ? fill(c.late, { d: duration(now - row.due!, lang) }) : undefined,
  });
  return steps.sort((a, b) => a.at - b.at);
}

const initials = (s: string) => {
  const words = s
    .replace(/[^\p{L}\s]/gu, ' ')
    .trim()
    .split(/\s+/);
  return ((words[0] ?? '')[0] ?? '') + ((words[1] ?? '')[0] ?? '');
};

export function Inspector({
  row,
  others,
  lang,
  now,
  messages,
  copy,
  open,
  onClose,
  onRead,
  onSelect,
}: {
  row: PriorityRow | null;
  others: PriorityRow[];
  lang: Lang;
  now: number;
  messages: Record<string, string>;
  copy?: ReturnType<typeof copyFor>;
  open: boolean;
  onClose: () => void;
  onRead: (key: string, read: boolean) => void;
  onSelect: (key: string) => void;
}) {
  const c = copy ?? copyFor(lang);
  const cls = `insp${open ? ' open' : ''}`;
  if (!row)
    return (
      <aside className={cls} aria-label={c.insp} tabIndex={-1}>
        <div className="iempty">
          <Art kind="empty" />
          <h3>{c.ie_t}</h3>
          <p>{c.ie_s}</p>
          <div className="kh">
            <span>
              <kbd className="k">↑</kbd>
              <kbd className="k">↓</kbd>
              {c.k_move}
            </span>
            <span>
              <kbd className="k">M</kbd>
              {c.k_read}
            </span>
            <span>
              <kbd className="k">O</kbd>
              {c.k_go}
            </span>
          </div>
        </div>
      </aside>
    );

  const steps = stepsFor(row, lang, now, messages);
  const left = Math.max(0, row.dueDays ?? 0);
  const readText =
    row.read && row.platform
      ? c.readS
      : row.read
        ? fill(c.readOn, { t: fWhen(row.readAt ?? now, lang, now) })
        : '';
  return (
    <aside
      className={cls}
      aria-label={c.insp}
      role={row.platform && open ? 'dialog' : undefined}
      aria-modal={row.platform && open ? true : undefined}
      tabIndex={-1}
    >
      {/* Keyed by item so the content fade replays on selection only. */}
      <div className="ib-in" key={row.key}>
        <div className="ih">
          <button type="button" className="mback" onClick={onClose}>
            <Icon n="chevl" c="flip" />
            {c.back}
          </button>
          <span className={`tile f-${FAMILY[row.kind]}`} aria-hidden="true">
            <Icon n={KIND_ICON[row.kind]} c="s14" />
          </span>
          <span className="ty">
            {row.platform?.label ??
              ((row.dueDays ?? 0) < 0 &&
              (row.kind === 'review' || row.kind === 'plan')
                ? c[`it_${row.kind}_late`]
                : c[`it_${row.kind}`])}
          </span>
          <span className="rs">
            {row.read ? (
              readText
            ) : (
              <>
                <i aria-hidden="true" />
                {c.unreadS}
              </>
            )}
          </span>
          <button
            type="button"
            className="ib x"
            onClick={onClose}
            aria-label={c.close}
          >
            <Icon n="x" />
          </button>
        </div>
        <div className="iwho">
          <span className="av" aria-hidden="true">
            {initials(row.name)}
          </span>
          <div className="cut">
            <h2>
              <bdi dir="auto">{row.name}</bdi>
            </h2>
            <p className="cut">{row.packageName || row.context}</p>
          </div>
        </div>
        {row.platform ? null : (
          <p className="isent">
            <Sentence text={sentenceFor(row, lang, now)} name={row.name} />
          </p>
        )}
        <div className="iact">
          {row.href ? (
            <Link className="btn primary" href={row.href}>
              {row.platform?.destination ?? c[`go_${row.kind}`]}
              <Icon n="arrow" c="s14 flip" />
            </Link>
          ) : null}
          {row.read ? (
            <>
              <span className="done">
                <Icon n="check" c="s14" />
                {readText}
              </span>
              {/* Spec 033 FR-003: read state is reversible. */}
              <button
                type="button"
                className="btn ghost"
                onClick={() => onRead(row.key, false)}
              >
                {c.markUnread}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={() => onRead(row.key, true)}
            >
              <Icon n="cimg" c="s14" />
              {c.markRead}
            </button>
          )}
        </div>

        <div className="isec">
          <h3>{c.stateT}</h3>
          <div className={`state${row.status.tone === 'late' ? ' late' : ''}`}>
            <Icon n={row.status.icon} />
            <div>
              <b>
                {row.platform?.label ??
                  fill(c[`stl_${row.kind}`], {
                    d: fOn(row.due ?? row.arrived, lang, now),
                  })}
              </b>
              {row.platform ? null : <small>{c[`sts_${row.kind}`]}</small>}
            </div>
          </div>
        </div>

        {row.kind === 'exp_soon' && row.due !== null ? (
          <div className="meter">
            <div className="mh">
              <span>{c.mtT}</span>
              <b>{fill(c.mtLeft, { d: plural(left, 'day', lang) })}</b>
            </div>
            <div className="mbar">
              <i
                style={{
                  width: `${Math.max(6, Math.min(100, Math.round(((3 - left) / 3) * 100)))}%`,
                }}
              />
            </div>
            <div className="mk">
              <span>{fDay(row.due - 3 * DAY, lang)}</span>
              <span>{fDay(row.due, lang)}</span>
            </div>
          </div>
        ) : null}

        {row.platform ? null : (
          <div className="isec">
            <h3>{c.stepsT}</h3>
            <ol className="steps">
              {steps.map((step, i) => (
                <li
                  key={`${step.label}${step.at}${i}`}
                  className={step.cls}
                  style={{ '--i': i } as React.CSSProperties}
                >
                  <span className="sd" aria-hidden="true" />
                  <span>
                    <span className="sl">
                      {step.label}
                      {step.tag ? (
                        <span className="stag"> {step.tag}</span>
                      ) : null}
                    </span>
                  </span>
                  <span className="stm">{step.time}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="isec">
          <dl className="facts">
            {row.clientId ? (
              <>
                <dt>{c.f_client}</dt>
                <dd>
                  <span>
                    <bdi dir="auto">{row.name}</bdi>
                  </span>
                </dd>
              </>
            ) : null}
            {row.trainer ? (
              <>
                <dt>{c.f_trainer}</dt>
                <dd>
                  <span>
                    <bdi dir="auto">{row.trainer}</bdi>
                  </span>
                </dd>
              </>
            ) : null}
            {row.packageName ? (
              <>
                <dt>{c.f_pkg}</dt>
                <dd>
                  <span>
                    <bdi dir="auto">{row.packageName}</bdi>
                  </span>
                </dd>
              </>
            ) : null}
            {row.hasArrival ? (
              <>
                <dt>{c.f_arrived}</dt>
                <dd>
                  <span>{fFull(row.arrived, lang)}</span>
                </dd>
              </>
            ) : null}
            {row.due !== null ? (
              <>
                <dt>{c.f_due}</dt>
                <dd>
                  <span>{fWeekDay(row.due, lang)}</span>
                </dd>
              </>
            ) : null}
            <dt>{c.f_read}</dt>
            <dd>
              <span>
                {row.read
                  ? row.platform
                    ? c.readS
                    : fFull(row.readAt ?? now, lang)
                  : c.f_notRead}
              </span>
            </dd>
          </dl>
        </div>

        {others.length ? (
          <div className="isec">
            <h3>{fill(c.alsoT, { c: row.name })}</h3>
            <div className="rel-list">
              {others.map((other) => (
                <button
                  type="button"
                  key={other.key}
                  onClick={() => onSelect(other.key)}
                >
                  <span
                    className={`tile f-${FAMILY[other.kind]}`}
                    aria-hidden="true"
                  >
                    <Icon n={KIND_ICON[other.kind]} />
                  </span>
                  <span className="cut">{c[`it_${other.kind}`]}</span>
                  <span className={`st ${other.status.tone}`}>
                    {other.status.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <p className="note">
          <Icon n="info" />
          <span>{c.readNote}</span>
        </p>
      </div>
    </aside>
  );
}
