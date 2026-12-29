'use client';

/** Who gets it and when: one sentence whose words can be changed, and the month it makes. */
import {
  CalendarDays,
  Check,
  ChevronDown,
  Pause,
  Play,
  Search,
  Send as SendIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  addDays,
  clientsCount,
  dayMonth,
  dayName,
  daysCount,
  diffDays,
  friendly,
  nextWeekday,
  weekday,
  weekdayName,
  type Day,
} from '../../lib/forms-studio/dates';
import {
  freshRule,
  upcoming,
  type DeliveryClient,
  type Moment,
  type Rule,
} from '../../lib/forms-studio/delivery';
import type { StudioForm } from '../../lib/forms-studio/model';
import { same } from '../../lib/forms-studio/same';
import { useStudio } from './shared/studio';
import { travel } from './move';
import { tell } from './saying';
import { useGo } from './Room';
import { Btn, Face, Pop, Unfold } from './ui';

const WHEN: { id: Moment; ar: [string, string]; en: [string, string] }[] = [
  {
    id: 'repeat',
    ar: ['بتتكرر', 'كل أسبوع أو كل شهر، زي ما تحب'],
    en: ['again and again', 'Every week, every month, any rhythm'],
  },
  {
    id: 'join',
    ar: ['أول ما يتقبل', 'مرة واحدة لكل عميل جديد'],
    en: ['when they join', 'Once for each new client'],
  },
  {
    id: 'renew',
    ar: ['لما يجدد', 'يوم ما الاشتراك الجديد يبدأ'],
    en: ['when they renew', 'The day the new subscription starts'],
  },
  {
    id: 'once',
    ar: ['مرة واحدة', 'في يوم تختاره من التقويم'],
    en: ['once', 'On a day you pick on the calendar'],
  },
  {
    id: 'hand',
    ar: ['لما أبعتها بنفسي', 'مفيش حاجة بتتبعت لوحدها'],
    en: ['when I send it', 'Nothing goes out on its own'],
  },
];
/** Offered where weekly check-ins are used. Its day is counted for each client, so there is nothing to set. */
const WEEKLY: (typeof WHEN)[number] = {
  id: 'checkin',
  ar: ['متابعة أسبوعية', 'كل عميل كل 7 أيام من يوم ما بدأ'],
  en: [
    'as the weekly check-in',
    'Each client, every 7 days from their own start',
  ],
};

/** Each way of sending, drawn in the same hand as the answers but never borrowing one of theirs. */
function MomentPic({ id }: { id: Moment }) {
  const r = {
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;
  return (
    <svg
      className="fr-gl"
      width="34"
      height="34"
      viewBox="0 0 36 36"
      aria-hidden
    >
      {id === 'repeat' ? (
        <>
          {[0, 1, 2].map((i) => (
            <rect
              key={i}
              x="5"
              y={6 + i * 8.6}
              width="26"
              height="6.600"
              rx="3.300"
              className="fr-w"
            />
          ))}
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              cx="24.500"
              cy={9.3 + i * 8.6}
              r="3.300"
              className="fr-s fr-g-dot"
              style={{ '--i': i } as React.CSSProperties}
            />
          ))}
        </>
      ) : id === 'join' ? (
        <>
          <circle cx="15" cy="12" r="6" className="fr-s" />
          <path
            d="M4.500 29a10.500 10.500 0 0 1 21 0 2 2 0 0 1-2 2h-17a2 2 0 0 1-2-2z"
            className="fr-w"
          />
          <path
            d="M28.500 9v9M24 13.500h9"
            {...r}
            className="fr-sl fr-g-word"
            strokeWidth="3"
          />
        </>
      ) : id === 'renew' ? (
        <>
          <circle
            cx="18"
            cy="18"
            r="11.500"
            {...r}
            className="fr-wl"
            strokeWidth="5"
          />
          <g className="fr-g-wedge">
            <path
              d="M18 6.500A11.500 11.500 0 0 1 29.500 18"
              {...r}
              className="fr-sl"
              strokeWidth="5"
            />
            <path
              d="M24.600 15.600l4.900 4.900 4.500-5.300"
              {...r}
              className="fr-sl"
              strokeWidth="3"
            />
          </g>
        </>
      ) : id === 'checkin' ? (
        <>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
            return (
              <circle
                key={i}
                cx={18 + Math.cos(a) * 11.5}
                cy={18 + Math.sin(a) * 11.5}
                r={i ? 2.9 : 4.1}
                className={i ? 'fr-w' : 'fr-s fr-g-dot'}
                style={{ '--i': i } as React.CSSProperties}
              />
            );
          })}
        </>
      ) : id === 'once' ? (
        <>
          <rect
            x="5.500"
            y="6"
            width="25"
            height="25"
            rx="7"
            className="fr-w"
          />
          <path
            d="M5.500 13a7 7 0 0 1 7-7h11a7 7 0 0 1 7 7v1.200h-25z"
            className="fr-s"
          />
          <circle cx="18" cy="22.500" r="4" className="fr-s fr-g-halo" />
        </>
      ) : (
        <>
          <path
            d="M31 6.500L4.500 15.800a1.200 1.200 0 0 0 0 2.300l9.700 3.700z"
            className="fr-w"
          />
          <path
            d="M31 6.500L14.200 21.800l.8 7.700a1.200 1.200 0 0 0 2.100.6l4.200-5.300 5.200 2.600a1.200 1.200 0 0 0 1.700-.8z"
            className="fr-s"
          />
        </>
      )}
    </svg>
  );
}

const nameOf = (form: StudioForm, lang: 'ar' | 'en') =>
  form.draft.title[lang] ||
  form.draft.title.ar ||
  form.draft.title.en ||
  (lang === 'ar' ? 'الاستمارة' : 'this form');

export function Send({
  form,
  pending,
  onPending,
}: {
  form: StudioForm;
  pending: Rule | null | undefined;
  onPending: (r: Rule | null | undefined) => void;
}) {
  const {
    ar,
    lang,
    today,
    clients,
    setRule: write,
    say,
    createForm,
    catchUp,
    sendNow,
    sending,
    asleep,
    weekly,
    clientsLoad,
    retryClients,
  } = useStudio();
  const go = useGo();
  // A form nobody gets yet changes at once. One that clients already get waits for a clear yes.
  const careful = Boolean(form.live && form.rule);
  // Taking the weekly place changes what every client gets, so it waits for a yes as well.
  const held = weekly?.form && weekly.form !== form ? weekly.form : null;
  const taking = Boolean(held) && pending?.moment === 'checkin';
  const changed = pending !== undefined && (careful || taking);
  const rule = changed ? pending : form.rule;
  const setRule = (id: string, next: Rule | null) => {
    if (careful || (held && next?.moment === 'checkin'))
      onPending(same(next, form.rule) ? undefined : next);
    else {
      onPending(undefined);
      write(id, next);
    }
  };
  const ready = !rule || rule.who !== 'some' || rule.clientIds.length > 0;
  const fixed = form.role === 'checkin' || form.role === 'onboarding';
  const checkin = form.role === 'checkin' || taking;
  const set = (patch: Partial<Rule>) =>
    setRule(form.draft.id, { ...(rule ?? freshRule(today)), ...patch });
  const active = useMemo(
    () => clients.filter((c) => c.status === 'active'),
    [clients],
  );
  const [day, setDay] = useState<Day | null>(null);
  const [month, setMonth] = useState(false);
  const sends = useMemo(
    () =>
      rule
        ? upcoming(
            rule,
            clients,
            today,
            rule.moment === 'repeat' ? Math.min(370, rule.every * 5) : 60,
          )
        : [],
    [rule, clients, today],
  );
  const shown = sends.find((s) => s.day === day) ?? sends[0];
  // Said once when every date reaches the same number; on each date when they differ.
  const even =
    sends.length > 1 &&
    sends.every((s) => s.clients.length === sends[0]!.clients.length);
  const name = nameOf(form, lang);
  const pickDay =
    !fixed && rule && (rule.moment === 'repeat' || rule.moment === 'once')
      ? (d: Day) => set({ startsOn: d })
      : undefined;

  return (
    <div className="fr-sd">
      <section className="fr-sd-say fr-card">
        <p>
          {ar ? 'ابعت' : 'Send'} <b>{name}</b>{' '}
          {rule ? (
            <>
              {fixed || taking || rule.moment === 'join' ? (
                <WhoFixed rule={rule} checkin={checkin} active={active} />
              ) : (
                <Who rule={rule} active={active} set={set} />
              )}{' '}
            </>
          ) : null}
          {fixed ? (
            <WhenFixed form={form} />
          ) : (
            <When form={form} rule={rule} set={set} />
          )}
          {rule ? (
            <>
              {ar
                ? rule.moment === 'join' || checkin
                  ? ' ومعاه '
                  : ' ومعاهم '
                : ' with '}
              {fixed || taking ? (
                <Fact
                  label={daysCount(rule.answerIn, lang)}
                  title={ar ? 'وقت الإجابة' : 'Time to answer'}
                >
                  <b>
                    {ar
                      ? `${daysCount(rule.answerIn, lang)} من يوم ما توصله`
                      : `${daysCount(rule.answerIn, lang)} from the day it arrives`}
                  </b>
                  <small>
                    {ar
                      ? 'بعدها بتتحسب فاتته، وتلاقيه في «الردود».'
                      : 'After that it counts as missed and shows under Replies.'}
                  </small>
                </Fact>
              ) : (
                <Room rule={rule} set={set} />
              )}
              {ar
                ? rule.moment === 'join' || checkin
                  ? ' يجاوب.'
                  : ' يجاوبوا.'
                : ' to answer.'}
            </>
          ) : (
            '.'
          )}
        </p>
        <footer>
          {!form.live && rule ? (
            <span className="fr-sd-note">
              {ar
                ? 'هتبدأ تتبعت بعد ما تنشرها'
                : 'Sending starts once you publish it'}
            </span>
          ) : null}
          {form.live && rule && !rule.paused && asleep(rule) ? (
            <span className="fr-sd-note" data-warn>
              {ar
                ? 'الإرسال التلقائي مقفول على السيرفر ده'
                : 'Automatic sending is switched off on this server'}
            </span>
          ) : null}
          {rule?.moment === 'hand' ? (
            <Btn
              look="main"
              icon={<SendIcon size={16} className="fr-flip" />}
              disabled={!form.live || !ready || changed || sending}
              aria-busy={sending || undefined}
              onClick={() => sendNow(form.draft.id)}
            >
              {ar ? 'ابعتها دلوقتي' : 'Send it now'}
            </Btn>
          ) : null}
          {rule &&
          form.live &&
          rule.moment !== 'hand' &&
          rule.moment !== 'once' &&
          !fixed &&
          !taking ? (
            <Btn
              icon={rule.paused ? <Play size={16} /> : <Pause size={16} />}
              onClick={() => set({ paused: !rule.paused })}
            >
              {rule.paused
                ? ar
                  ? 'كمّل الإرسال'
                  : 'Resume'
                : ar
                  ? 'وقّفها شوية'
                  : 'Pause'}
            </Btn>
          ) : null}
          {rule && !fixed && !taking ? (
            <Btn look="quiet" onClick={() => setRule(form.draft.id, null)}>
              {ar ? 'ما تتبعتش خالص' : 'Do not send it'}
            </Btn>
          ) : null}
        </footer>
        {fixed ? (
          <p className="fr-sd-own">
            {form.role === 'checkin'
              ? ar
                ? 'ميعاد المتابعة الأسبوعية LIFTER بيحسبه لكل عميل لوحده.'
                : 'LIFTER works out the weekly timing for each client.'
              : ar
                ? 'أول استمارة بتتبعت لوحدها يوم القبول.'
                : 'The first form goes out by itself on approval.'}{' '}
            <button
              type="button"
              onClick={() => {
                const id = createForm(form);
                say(
                  ar
                    ? 'اتعملت نسخة بميعادها لوحدها'
                    : 'Copy made, with its own timing',
                );
                go({ view: 'send', form: id });
              }}
            >
              {ar ? 'اعمل نسخة بميعاد تاني' : 'Make a copy with other timing'}
            </button>
          </p>
        ) : null}
        <Unfold open={Boolean(form.behind) && !changed}>
          <div className="fr-sd-hold">
            <p>
              <b>
                {ar
                  ? 'عملاءك لسه بتوصلهم النسخة اللي قبلها'
                  : 'Your clients still get the version before this one'}
              </b>
              <small>
                {ar
                  ? 'اللي نشرتها جاهزة ومستنية موافقتك.'
                  : 'The one you published is ready and waiting for you.'}
              </small>
            </p>
            <Btn look="main" onClick={() => catchUp(form.draft.id)}>
              {ar
                ? 'ابعت الجديدة من هنا ورايح'
                : 'Send the new one from now on'}
            </Btn>
          </div>
        </Unfold>
        <Unfold open={changed}>
          <div className="fr-sd-hold">
            <p>
              <b>
                {ar
                  ? 'التغيير ده لسه ما اتطبقش'
                  : 'This change is not applied yet'}
              </b>
              <small>
                {taking && held ? (
                  ar ? (
                    <>
                      هتاخد مكان «<bdi>{nameOf(held, lang)}</bdi>»، وكل ردودها
                      القديمة محفوظة. واللي وصلته واحدة النهارده مش هتوصله
                      التانية.
                    </>
                  ) : (
                    <>
                      It takes the place of “<bdi>{nameOf(held, lang)}</bdi>”,
                      whose replies are all kept. Whoever got one today will not
                      get a second.
                    </>
                  )
                ) : (
                  <>
                    {ar ? 'لحد دلوقتي: ' : 'Until then: '}
                    {tell(form.rule, clients, today, lang)}
                    {form.rule
                      ? ar
                        ? `، و${daysCount(form.rule.answerIn, lang)} للإجابة`
                        : `, ${daysCount(form.rule.answerIn, lang)} to answer`
                      : ''}
                  </>
                )}
              </small>
            </p>
            <Btn look="quiet" onClick={() => onPending(undefined)}>
              {ar ? 'سيبها زي ما كانت' : 'Leave it as it was'}
            </Btn>
            <Btn
              look="main"
              disabled={!ready}
              onClick={() => {
                const was = form.rule;
                write(form.draft.id, pending ?? null);
                onPending(undefined);
                say(ar ? 'التغيير اتطبق' : 'Change applied', {
                  undo: () =>
                    // The one before goes back to its place, and this one leaves it.
                    taking && held?.rule
                      ? write(held.draft.id, held.rule)
                      : write(form.draft.id, was),
                });
              }}
            >
              {ar ? 'طبّق التغيير' : 'Apply the change'}
            </Btn>
          </div>
        </Unfold>
      </section>

      {rule && rule.moment !== 'join' && rule.moment !== 'hand' ? (
        <section className="fr-up fr-card">
          <header>
            <h3 aria-level={2}>
              {rule.paused
                ? ar
                  ? 'الإرسال واقف'
                  : 'Sending is paused'
                : sends.length === 1
                  ? ar
                    ? `هتوصل ${friendly(sends[0]!.day, today, lang)}`
                    : `Arrives ${friendly(sends[0]!.day, today, lang)}`
                  : ar
                    ? 'المواعيد الجاية'
                    : 'Next sends'}
              {even && !rule.paused ? (
                <small>
                  {ar
                    ? `${clientsCount(sends[0]!.clients.length, lang)} كل مرة`
                    : `${clientsCount(sends[0]!.clients.length, lang)} each time`}
                </small>
              ) : null}
            </h3>
            {pickDay ? (
              <button
                type="button"
                className="fr-up-pick"
                aria-expanded={month}
                onClick={() => setMonth((m) => !m)}
              >
                <CalendarDays size={17} aria-hidden />
                {month
                  ? ar
                    ? 'اقفل التقويم'
                    : 'Close the calendar'
                  : ar
                    ? 'اختار يوم تاني'
                    : 'Choose another day'}
              </button>
            ) : null}
          </header>
          <Unfold open={month && Boolean(pickDay)}>
            {pickDay ? (
              <Calendar
                rule={rule}
                sends={sends}
                today={today}
                on={shown?.day ?? null}
                onDay={setDay}
                onPick={pickDay}
              />
            ) : null}
          </Unfold>
          {clientsLoad !== 'ready' && !rule.paused ? (
            clientsLoad === 'error' ? (
              <p className="fr-sd-why" role="alert">
                {ar
                  ? 'قايمة العملاء ما وصلتش، فمش باين هتروح لمين.'
                  : 'The list of clients did not arrive, so who gets it cannot be shown.'}{' '}
                <Btn onClick={retryClients}>
                  {ar ? 'جرّب تاني' : 'Try again'}
                </Btn>
              </p>
            ) : (
              <div
                className="fr-up-wait"
                role="status"
                aria-label={ar ? 'بيحسب المواعيد' : 'Working out the days'}
              >
                {[0, 1, 2, 3].map((i) => (
                  <u key={i} aria-hidden />
                ))}
              </div>
            )
          ) : rule.paused ? (
            <p className="fr-sd-why">
              {ar
                ? 'محدش هيستلمها لحد ما تكمّل.'
                : 'Nobody gets it until you resume.'}
            </p>
          ) : shown ? (
            <>
              <Unfold open={!(month && pickDay) && sends.length > 1}>
                <div
                  className="fr-up-run"
                  role="tablist"
                  aria-label={ar ? 'المواعيد الجاية' : 'Next sends'}
                >
                  {sends.slice(0, 7).map((s) => (
                    <button
                      key={s.day}
                      type="button"
                      role="tab"
                      aria-selected={s === shown}
                      onClick={() => setDay(s.day)}
                      onPointerEnter={(e) => {
                        if (e.pointerType === 'mouse') setDay(s.day);
                      }}
                    >
                      {s === shown ? (
                        <motion.i
                          layoutId="up-on"
                          className="fr-up-on"
                          transition={travel}
                          aria-hidden
                        />
                      ) : null}
                      <small>
                        {diffDays(today, s.day) < 2
                          ? friendly(s.day, today, lang)
                          : dayName(s.day, lang)}
                      </small>
                      <b>{Number(s.day.slice(8))}</b>
                      <small>
                        {dayMonth(s.day, lang).replace(/^\d+\s*/, '')}
                      </small>
                      {even ? null : (
                        <em>{clientsCount(s.clients.length, lang)}</em>
                      )}
                    </button>
                  ))}
                </div>
              </Unfold>
              <motion.div
                key={shown.day}
                className="fr-up-who"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={travel}
              >
                <p>
                  {ar ? 'آخر يوم يجاوبوا' : 'Last day to answer:'}{' '}
                  <b>
                    {friendly(addDays(shown.day, rule.answerIn), today, lang)}
                  </b>
                </p>
                <ul>
                  {shown.clients.slice(0, 12).map((c) => (
                    <li key={c.id}>
                      <Face name={c.name[lang]} seed={c.id} size={28} />
                      <bdi>{c.name[lang]}</bdi>
                    </li>
                  ))}
                  {shown.clients.length > 12 ? (
                    <li className="fr-sd-more">
                      {ar
                        ? `و${shown.clients.length - 12} كمان`
                        : `and ${shown.clients.length - 12} more`}
                    </li>
                  ) : null}
                </ul>
              </motion.div>
            </>
          ) : (
            <p className="fr-sd-why">
              {ar
                ? 'مفيش حد هيستلمها في الشهر ده.'
                : 'Nobody is due to get it this month.'}
            </p>
          )}
        </section>
      ) : rule?.moment === 'join' ? (
        <Newcomers />
      ) : null}
    </div>
  );
}

function Token({
  title,
  label,
  width,
  unset = false,
  children,
}: {
  title: string;
  label: ReactNode;
  width?: number;
  /** Nothing is chosen yet: it says it opens, where a chosen word reads as part of the sentence. */
  unset?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Pop
      open={open}
      onOpenChange={setOpen}
      width={width}
      title={title}
      trigger={
        <button type="button" className="fr-tok">
          <span className="sr-only">{title}: </span>
          {label}
          {unset ? (
            <ChevronDown aria-hidden size={18} strokeWidth={2.4} />
          ) : null}
        </button>
      }
    >
      {children(() => setOpen(false))}
    </Pop>
  );
}

/** One idea, one word: when it goes out, and how often if it goes out again. */
function When({
  form,
  rule,
  set,
}: {
  form: StudioForm;
  rule: Rule | null;
  set: (p: Partial<Rule>) => void;
}) {
  const { ar, lang, today, barred, firstForm, weekly: place } = useStudio();
  const ways = place ? [...WHEN, WEEKLY] : WHEN;
  const m = ways.find((w) => w.id === rule?.moment);
  // New clients start with one form, and there is one weekly check-in: choosing either here takes the place of the one before.
  const instead = (one: StudioForm | null | undefined) =>
    one && one !== form ? nameOf(one, lang) : null;
  const before = { join: instead(firstForm), checkin: instead(place?.form) };
  const weekly = rule ? rule.every % 7 === 0 : false;
  const weeks = (rule?.every ?? 7) / 7;
  const label =
    !rule || !m
      ? ar
        ? 'اختار إمتى'
        : 'choose when'
      : rule.moment === 'once'
        ? ar
          ? `مرة واحدة، ${friendly(rule.startsOn, today, lang)}`
          : `once, ${friendly(rule.startsOn, today, lang)}`
        : rule.moment !== 'repeat'
          ? m[lang][0]
          : weekly
            ? ar
              ? `${weeks === 1 ? 'كل أسبوع' : weeks === 2 ? 'كل أسبوعين' : `كل ${weeks} أسابيع`}، يوم ${weekdayName(weekday(rule.startsOn), lang)}`
              : `${weeks === 1 ? 'every week' : `every ${weeks} weeks`} on ${weekdayName(weekday(rule.startsOn), lang)}`
            : ar
              ? `كل ${daysCount(rule.every, lang)}`
              : `every ${rule.every} days`;
  return (
    <Token
      title={ar ? 'بتتبعت إمتى' : 'When it is sent'}
      width={420}
      label={label}
      unset={!rule || !m}
    >
      {(close) => (
        <div
          className="fr-sd-list"
          role="radiogroup"
          aria-label={ar ? 'بتتبعت إمتى' : 'When it is sent'}
        >
          {ways
            .map((w) => ({ ...w, why: barred(form, w.id) }))
            .map((w) => (
              <Fragment key={w.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={rule?.moment === w.id}
                  className="fr-gl-live"
                  data-f="feel"
                  disabled={w.why !== null && rule?.moment !== w.id}
                  onClick={() => {
                    set({
                      moment: w.id,
                      ...(w.id === 'join'
                        ? { who: 'new' }
                        : rule?.who === 'new' || !rule
                          ? { who: 'everyone' }
                          : {}),
                    });
                    if (w.id !== 'repeat') close();
                  }}
                >
                  <MomentPic id={w.id} />
                  <span>
                    <b>{w[lang][0]}</b>
                    <small>
                      {w.why ??
                        (w.id === 'join' && before.join
                          ? ar
                            ? `كل عميل جديد هيبدأ بيها بدل «${before.join}»`
                            : `New clients start with it instead of “${before.join}”`
                          : w.id === 'checkin' && before.checkin
                            ? ar
                              ? `بدل «${before.checkin}»`
                              : `Instead of “${before.checkin}”`
                            : w[lang][1])}
                    </small>
                  </span>
                </button>
                {w.id === 'repeat' ? (
                  <Unfold open={rule?.moment === 'repeat'}>
                    {rule ? <Rhythm rule={rule} set={set} /> : null}
                  </Unfold>
                ) : null}
              </Fragment>
            ))}
        </div>
      )}
    </Token>
  );
}
function Rhythm({
  rule,
  set,
}: {
  rule: Rule;
  set: (p: Partial<Rule>) => void;
}) {
  const { ar, lang, today } = useStudio();
  const [own, setOwn] = useState(![7, 14, 28].includes(rule.every));
  return (
    <div className="fr-sd-every">
      <div
        className="fr-sd-beats"
        role="radiogroup"
        aria-label={ar ? 'كل قد إيه' : 'How often'}
      >
        {(
          [
            [7, ar ? 'كل أسبوع' : 'Weekly'],
            [14, ar ? 'أسبوعين' : '2 weeks'],
            [28, ar ? '4 أسابيع' : '4 weeks'],
          ] as const
        ).map(([n, t]) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rule.every === n && !own}
            onClick={() => {
              setOwn(false);
              set({ every: n });
            }}
          >
            <span aria-hidden>
              {Array.from({ length: 28 }, (_, i) => (
                <i key={i} data-on={i % n === 0 || undefined} />
              ))}
            </span>
            <b>{t}</b>
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={own}
          onClick={() => setOwn(true)}
        >
          <span aria-hidden>
            {Array.from({ length: 28 }, (_, i) => (
              <i
                key={i}
                data-on={i % (own ? rule.every : 10) === 0 || undefined}
              />
            ))}
          </span>
          <b>{ar ? 'غيره' : 'Other'}</b>
        </button>
      </div>
      {own ? (
        <Slide
          value={rule.every}
          min={1}
          max={60}
          label={ar ? 'كل كام يوم' : 'Days between'}
          say={
            ar
              ? `كل ${daysCount(rule.every, lang)}`
              : `Every ${daysCount(rule.every, lang)}`
          }
          onChange={(every) => set({ every })}
        />
      ) : null}
      {rule.every % 7 === 0 ? (
        <div
          className="fr-sd-week"
          role="radiogroup"
          aria-label={ar ? 'يوم إيه' : 'Which day'}
        >
          {[6, 0, 1, 2, 3, 4, 5].map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={weekday(rule.startsOn) === d}
              onClick={() =>
                set({ startsOn: nextWeekday(addDays(today, 1), d) })
              }
            >
              {ar
                ? weekdayName(d, lang).replace(/^ال/, '')
                : weekdayName(d, lang, 'short')}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Room({ rule, set }: { rule: Rule; set: (p: Partial<Rule>) => void }) {
  const { ar, lang } = useStudio();
  return (
    <Token
      title={ar ? 'وقت الإجابة' : 'Time to answer'}
      width={330}
      label={daysCount(rule.answerIn, lang)}
    >
      {() => (
        <div className="fr-sd-every">
          <h4 aria-level={3}>
            {ar ? 'قدامهم قد إيه يجاوبوا' : 'How long they have'}
          </h4>
          <Slide
            value={rule.answerIn}
            min={1}
            max={14}
            label={ar ? 'أيام الإجابة' : 'Days to answer'}
            say={daysCount(rule.answerIn, lang)}
            onChange={(answerIn) => set({ answerIn })}
          />
        </div>
      )}
    </Token>
  );
}
function Slide({
  value,
  min,
  max,
  label,
  say,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  say: string;
  onChange: (n: number) => void;
}) {
  return (
    <label
      className="fr-sd-slide"
      style={{ '--part': (value - min) / (max - min) } as React.CSSProperties}
    >
      <output>{say}</output>
      <input
        type="range"
        dir="ltr"
        min={min}
        max={max}
        value={value}
        aria-label={label}
        aria-valuetext={say}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Who({
  rule,
  active,
  set,
}: {
  rule: Rule;
  active: readonly DeliveryClient[];
  set: (p: Partial<Rule>) => void;
}) {
  const { ar, lang } = useStudio();
  const [find, setFind] = useState('');
  const some = rule.who === 'some';
  const picked = active.filter((c) => rule.clientIds.includes(c.id));
  const label = some ? (
    <>
      {picked.length ? (
        <span className="fr-faces" aria-hidden>
          {picked.slice(0, 3).map((c) => (
            <Face key={c.id} name={c.name[lang]} seed={c.id} size={28} />
          ))}
        </span>
      ) : null}
      <span>
        {picked.length === 0
          ? ar
            ? 'لناس تختارهم'
            : 'to people you choose'
          : picked.length === 1
            ? ar
              ? `لـ ${picked[0]!.name.ar}`
              : `to ${picked[0]!.name.en}`
            : ar
              ? `لـ ${clientsCount(picked.length, lang)}`
              : `to ${clientsCount(picked.length, lang)}`}
      </span>
    </>
  ) : ar ? (
    `لكل النشطين (${active.length})`
  ) : (
    `to all active clients (${active.length})`
  );
  const t = find.trim().toLowerCase();
  return (
    <Token title={ar ? 'لمين' : 'Who gets it'} width={440} label={label}>
      {() => (
        <div className="fr-sd-who">
          <div className="fr-sd-who-top">
            <button
              type="button"
              aria-pressed={!some}
              onClick={() => set({ who: 'everyone' })}
            >
              <b>{ar ? 'كل النشطين' : 'All active clients'}</b>
              <small>
                {ar ? 'واللي هيشترك بعدين كمان' : 'And whoever joins later'}
              </small>
            </button>
            <label>
              <Search size={16} aria-hidden />
              <input
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder={ar ? 'أو اختار بالاسم' : 'Or choose by name'}
                aria-label={ar ? 'دوّر باسم العميل' : 'Search by name'}
              />
            </label>
          </div>
          <ul>
            {[...active]
              .filter(
                (c) =>
                  !t ||
                  c.name.ar.includes(find.trim()) ||
                  c.name.en.toLowerCase().includes(t),
              )
              .map((c) => {
                const on = some && rule.clientIds.includes(c.id);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set({
                          who: 'some',
                          clientIds: on
                            ? rule.clientIds.filter((x) => x !== c.id)
                            : some
                              ? [...rule.clientIds, c.id]
                              : [c.id],
                        })
                      }
                    >
                      <Face name={c.name[lang]} seed={c.id} size={32} />
                      <bdi>{c.name[lang]}</bdi>
                      {on ? (
                        <Check size={17} strokeWidth={2.6} aria-hidden />
                      ) : null}
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
    </Token>
  );
}

/** Five weeks. A send is a lit day with the people it reaches; the days they have to answer trail behind it. */
function Calendar({
  rule,
  sends,
  today,
  on,
  onDay,
  onPick,
}: {
  rule: Rule;
  sends: { day: Day; clients: DeliveryClient[] }[];
  today: Day;
  on: Day | null;
  onDay: (d: Day | null) => void;
  onPick?: (d: Day) => void;
}) {
  const { ar, lang } = useStudio();
  const start = addDays(today, -((weekday(today) - 6 + 7) % 7));
  const by = new Map(sends.map((s) => [s.day, s.clients]));
  const top = Math.max(1, ...sends.map((s) => s.clients.length));
  const trail = (d: Day) => {
    if (!on) return false;
    const n = diffDays(on, d);
    return n > 0 && n <= rule.answerIn;
  };
  return (
    <section
      className="fr-cal"
      aria-label={ar ? 'مواعيد الإرسال' : 'Send days'}
    >
      <div className="fr-cal-names" aria-hidden>
        {[6, 0, 1, 2, 3, 4, 5].map((d) => (
          <span key={d}>
            {ar
              ? weekdayName(d, lang).replace(/^ال/, '')
              : weekdayName(d, lang, 'short')}
          </span>
        ))}
      </div>
      <div className="fr-cal-days">
        {Array.from({ length: 35 }, (_, i) => {
          const d = addDays(start, i),
            list = by.get(d),
            past = d < today,
            n = Number(d.slice(8));
          const can = !past && (list || (onPick && d > today));
          return (
            <button
              key={d}
              type="button"
              disabled={!can}
              data-past={past || undefined}
              data-send={list ? '' : undefined}
              data-on={(on === d && list) || undefined}
              data-trail={trail(d) || undefined}
              data-last={(on && diffDays(on, d) === rule.answerIn) || undefined}
              data-today={d === today || undefined}
              style={
                {
                  '--part': list ? list.length / top : 0,
                } as React.CSSProperties
              }
              aria-label={`${friendly(d, today, lang)}${list ? `، ${clientsCount(list.length, lang)}` : onPick ? (ar ? '، خليه يوم الإرسال' : ', make it the send day') : ''}`}
              onPointerEnter={() => {
                if (list) onDay(d);
              }}
              onFocus={() => {
                if (list) onDay(d);
              }}
              onClick={() => {
                if (list) onDay(d);
                else {
                  onPick?.(d);
                  onDay(d);
                }
              }}
            >
              <span className="fr-cal-n">
                {n === 1 || i === 0 ? dayMonth(d, lang) : n}
              </span>
              {list ? (
                <span className="fr-cal-who">
                  <span className="fr-faces" aria-hidden>
                    {list.slice(0, list.length > 3 ? 2 : 3).map((c) => (
                      <Face
                        key={c.id}
                        name={c.name[lang]}
                        seed={c.id}
                        size={24}
                      />
                    ))}
                  </span>
                  {list.length > 3 ? <em>{list.length}</em> : null}
                </span>
              ) : on && diffDays(on, d) === rule.answerIn ? (
                <span className="fr-cal-last">
                  {ar ? 'آخر يوم' : 'Last day'}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {onPick ? (
        <p className="fr-cal-tip">
          {ar
            ? 'دوس على أي يوم عشان يبقى يوم الإرسال'
            : 'Press any day to make it the send day'}
        </p>
      ) : null}
    </section>
  );
}
/** The same words in the same sentence, for the parts LIFTER decides. Pressing one says why it is so and what can be done instead. */
function Fact({
  label,
  title,
  children,
}: {
  label: ReactNode;
  title: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Pop
      open={open}
      onOpenChange={setOpen}
      width={350}
      title={title}
      trigger={
        <button type="button" className="fr-tok" data-still>
          <span className="sr-only">{title}: </span>
          {label}
        </button>
      }
    >
      <div className="fr-sd-fact">{children}</div>
    </Pop>
  );
}
function WhoFixed({
  rule,
  checkin,
  active,
}: {
  rule: Rule;
  checkin: boolean;
  active: readonly DeliveryClient[];
}) {
  const { ar, lang, clients } = useStudio();
  const cold = clients.filter((c) => c.status === 'frozen');
  if (rule.moment === 'join' || !checkin)
    return (
      <Fact
        label={ar ? 'لكل عميل جديد' : 'to every new client'}
        title={ar ? 'لمين' : 'Who gets it'}
      >
        <b>{ar ? 'اللي يتقبل من النهارده' : 'Anyone approved from today on'}</b>
        <small>
          {ar
            ? 'عملاءك الحاليين مش هتوصلهم.'
            : 'Clients you already have do not get it.'}
        </small>
      </Fact>
    );
  return (
    <Fact
      label={
        ar
          ? `لكل النشطين (${active.length})`
          : `to all active clients (${active.length})`
      }
      title={ar ? 'لمين' : 'Who gets it'}
    >
      <b>
        {ar
          ? `${clientsCount(active.length, lang)} بتوصلهم`
          : `${clientsCount(active.length, lang)} get it`}
      </b>
      {cold.length ? (
        <>
          <small>
            {ar
              ? 'المتجمدين مستنيين لحد ما يرجعوا:'
              : 'Frozen clients wait until they are back:'}
          </small>
          <ul>
            {cold.slice(0, 6).map((c) => (
              <li key={c.id}>
                <Face name={c.name[lang]} seed={c.id} size={28} />
                <bdi>{c.name[lang]}</bdi>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Fact>
  );
}
function WhenFixed({ form }: { form: StudioForm }) {
  const { ar } = useStudio();
  const checkin = form.role === 'checkin';
  return (
    <Fact
      label={
        checkin
          ? ar
            ? 'كل 7 أيام من يوم ما بدأ'
            : 'every 7 days from the day they started'
          : ar
            ? 'أول ما يتقبل'
            : 'as soon as they are approved'
      }
      title={ar ? 'بتتبعت إمتى' : 'When it is sent'}
    >
      <b>
        {checkin
          ? ar
            ? 'كل عميل ليه يومه'
            : 'Each client has their own day'
          : ar
            ? 'مرة واحدة، يوم القبول'
            : 'Once, on the day you approve them'}
      </b>
      <small>
        {checkin
          ? ar
            ? 'العدّ من أول يوم في اشتراكه، والتجميد بيوقفه.'
            : 'Counted from the first day of the subscription. A freeze stops the count.'
          : ar
            ? 'دي أول استمارة بتقابل أي عميل جديد.'
            : 'It is the first form every new client meets.'}
      </small>
    </Fact>
  );
}

/** New clients have no calendar: the day each one starts is the date. The same strip, told by the last ones in. */
function Newcomers() {
  const { ar, lang, today, clients } = useStudio();
  const last = clients
    .flatMap((c) =>
      c.activeSince && c.activeSince <= today && c.status !== 'ended'
        ? [{ ...c, activeSince: c.activeSince }]
        : [],
    )
    .sort((a, b) => b.activeSince.localeCompare(a.activeSince))
    .slice(0, 7);
  if (!last.length) return null;
  return (
    <section className="fr-up fr-card">
      <header>
        <h3 aria-level={2}>
          {ar ? 'آخر ناس بدأوا معاك' : 'The last to join you'}
          <small>
            {ar
              ? 'اللي بعدهم هتوصله يوم ما يتقبل'
              : 'The next one gets it on their first day'}
          </small>
        </h3>
      </header>
      <ul className="fr-up-run fr-up-new">
        {last.map((c) => (
          <li key={c.id}>
            <small>
              {diffDays(c.activeSince, today) < 2
                ? friendly(c.activeSince, today, lang)
                : dayName(c.activeSince, lang)}
            </small>
            <b>{Number(c.activeSince.slice(8))}</b>
            <small>
              {dayMonth(c.activeSince, lang).replace(/^\d+\s*/, '')}
            </small>
            <span>
              <Face name={c.name[lang]} seed={c.id} size={26} />
              <bdi>{c.name[lang].split(' ')[0]}</bdi>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
