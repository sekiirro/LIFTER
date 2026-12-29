'use client';

/** Which day the money came. Three days one press away and any other from a calendar, or one key that holds both. */
import { CalendarDays, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Month } from '../../po/approvals/parts';
import '../../po/approvals/approvals.css';
import { Panel } from '../../po/deck/shared';
import { useDates } from './bits';
import { useLight } from './decide';

const back = (iso: string, by: number) =>
  new Date(Date.parse(iso) - by * 864e5).toISOString().slice(0, 10);
const near = (today: string) => [today, back(today, 1), back(today, 2)];

type Which = {
  value: string | null;
  onPick: (iso: string) => void;
  /** Cairo's day. Later ones can't be chosen. */
  today: string;
  /** The day that means something here, and what it means. */
  marked: string;
  mark: string;
  /** The question this answers. */
  label: string;
  off?: boolean;
};

/** The three days as keys. */
function Near({
  value,
  onPick,
  today,
  keys,
}: Pick<Which, 'value' | 'onPick' | 'today'> & {
  /** The page's number keys press these. */
  keys?: boolean;
}) {
  const { t } = useLight();
  const say = useDates();
  return near(today).map((iso, k) => (
    <button
      key={iso}
      type="button"
      data-day={keys || undefined}
      aria-pressed={iso === value}
      aria-label={say.long(iso)}
      onClick={() => onPick(iso)}
    >
      <b>{k === 0 ? t.today : k === 1 ? t.yesterday : say.weekday(iso)}</b>
      <small>{say.brief(iso)}</small>
    </button>
  ));
}

/** The calendar says whose day is asked for: on a phone it covers the row it belongs to. */
function Card({
  title,
  about,
  said,
  children,
  value,
  onPick,
  today,
  marked,
  mark,
}: Omit<Which, 'label' | 'off'> & {
  title: string;
  about?: ReactNode;
  /** The question stands right above the calendar already. */
  said?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="hm hm-cal ap">
      <header data-said={said || undefined}>
        <h3>{title}</h3>
        {about ? <p>{about}</p> : null}
      </header>
      {children}
      <Month
        value={value}
        signup={marked}
        mark={mark}
        today={today}
        onPick={onPick}
      />
    </div>
  );
}

export function Days({
  about,
  ...w
}: Which & {
  about?: ReactNode;
}) {
  const { value, onPick, today, label, off } = w;
  const { t } = useLight();
  const say = useDates();
  const [open, setOpen] = useState(false);
  const far = value && !near(today).includes(value) ? value : null;
  return (
    <div className="hm-days" role="group" aria-label={label} inert={off}>
      <Near value={value} onPick={onPick} today={today} keys />
      <Panel
        open={open}
        onOpenChange={setOpen}
        label={label}
        className="hm-pop"
        trigger={
          <button
            type="button"
            aria-pressed={!!far}
            aria-label={far ? say.long(far) : t.other}
          >
            {far ? (
              <>
                <b>{say.weekday(far)}</b>
                <small>{say.brief(far)}</small>
              </>
            ) : (
              <>
                <CalendarDays size={18} aria-hidden />
                <small>{t.other}</small>
              </>
            )}
          </button>
        }
      >
        <Card
          {...w}
          said
          title={label}
          about={about}
          onPick={(iso) => {
            onPick(iso);
            setOpen(false);
          }}
        />
      </Panel>
    </div>
  );
}

/** One key for a person in a list: it says the day once there is one, and takes it back with a second small key. */
export function DayKey({
  about,
  onClear,
  ...w
}: Which & { about: string; onClear: () => void }) {
  const { value, onPick, today, label, off } = w;
  const { t } = useLight();
  const say = useDates();
  const [open, setOpen] = useState(false);
  const at = value ? near(today).indexOf(value) : -1;
  const pick = (iso: string) => {
    onPick(iso);
    setOpen(false);
  };
  return (
    <div className="hm-key" data-set={!!value || undefined} inert={off}>
      <Panel
        open={open}
        onOpenChange={setOpen}
        label={`${label} ${about}`}
        className="hm-pop"
        trigger={
          <button
            type="button"
            aria-label={`${about}. ${value ? say.long(value) : t.pickDay}`}
          >
            <CalendarDays size={17} strokeWidth={2.2} aria-hidden />
            {value ? (
              <span key={value}>
                {at === 0
                  ? t.today
                  : at === 1
                    ? t.yesterday
                    : say.weekday(value)}{' '}
                <small>{say.brief(value)}</small>
              </span>
            ) : (
              <span>{t.pickDay}</span>
            )}
          </button>
        }
      >
        <Card {...w} title={label} about={<bdi>{about}</bdi>} onPick={pick}>
          <div className="hm-days">
            <Near value={value} onPick={pick} today={today} />
          </div>
        </Card>
      </Panel>
      {value ? (
        <button
          type="button"
          className="hm-icon"
          aria-label={t.leaveOut(about)}
          onClick={onClear}
        >
          <X size={15} strokeWidth={2.4} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
