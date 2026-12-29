/** Sending in a coach's words. `server.ts` holds the same rule the way the database stores it. */
import {
  addDays,
  clientsCount,
  count,
  dayMonth,
  daysCount,
  diffDays,
  friendly,
  nextWeekday,
  weekday,
  weekdayName,
  type Day,
  type Lang,
} from './dates';

export type Moment = 'join' | 'checkin' | 'repeat' | 'renew' | 'once' | 'hand';
export type Who = 'everyone' | 'new' | 'some';

export type Rule = {
  moment: Moment;
  who: Who;
  clientIds: string[];
  /** Days between sends, for `repeat`. */
  every: number;
  /** First send for `repeat`, the day for `once`. */
  startsOn: Day;
  /** Days to answer. */
  answerIn: number;
  paused?: boolean;
  /** When the rule was set. "New" clients are the ones approved from this day on. */
  since?: Day;
};

export type DeliveryClient = {
  id: string;
  name: { en: string; ar: string };
  /** First active day of the first subscription. Not there yet for someone who has not started. */
  activeSince?: Day;
  /** The same day moved on by every day of freeze since: the anchor of their weekly check-in. */
  countsFrom?: Day;
  /** `soon` is approved and waiting to start. */
  status: 'active' | 'frozen' | 'soon' | 'ended';
  approvedOn?: Day;
  /** Last day of the subscription as it stands. Nothing is sent after it. */
  endsOn?: Day;
  renewsOn?: Day;
};

export const freshRule = (today: Day): Rule => ({
  moment: 'hand',
  who: 'everyone',
  clientIds: [],
  every: 7,
  startsOn: nextWeekday(addDays(today, 1), 0),
  answerIn: 3,
});

const audience = (rule: Rule, clients: readonly DeliveryClient[]) => {
  const picked = new Set(rule.who === 'some' ? rule.clientIds : []);
  return clients.filter(
    (c) =>
      c.status === 'active' &&
      (rule.who === 'some'
        ? picked.has(c.id)
        : rule.who !== 'new' ||
          !rule.since ||
          !c.approvedOn ||
          c.approvedOn >= rule.since),
  );
};

/** The next sends with who gets them. A weekly check-in lands on a different day for each client. */
export function upcoming(
  rule: Rule,
  clients: readonly DeliveryClient[],
  today: Day,
  days = 28,
): { day: Day; clients: DeliveryClient[] }[] {
  if (rule.paused) return [];
  const people = audience(rule, clients);
  const out = new Map<Day, DeliveryClient[]>();
  const put = (day: Day, c: DeliveryClient) => {
    if (c.endsOn && day > c.endsOn && !c.renewsOn) return;
    const list = out.get(day);
    if (list) list.push(c);
    else out.set(day, [c]);
  };
  for (let i = 0; i <= days; i += 1) {
    const day = addDays(today, i);
    if (rule.moment === 'checkin') {
      for (const c of people) {
        const from = c.countsFrom ?? c.activeSince;
        const n = from ? diffDays(from, day) : 0;
        if (n > 0 && n % 7 === 0) put(day, c);
      }
    } else if (rule.moment === 'repeat') {
      const n = diffDays(rule.startsOn, day);
      if (n >= 0 && n % rule.every === 0) for (const c of people) put(day, c);
    } else if (rule.moment === 'once') {
      if (day === rule.startsOn) for (const c of people) put(day, c);
    } else if (rule.moment === 'renew') {
      for (const c of people) if (c.renewsOn === day) put(day, c);
    }
  }
  return [...out].map(([day, list]) => ({ day, clients: list }));
}

const rhythm = (rule: Rule, lang: Lang) => {
  const ar = lang === 'ar';
  const day = weekdayName(weekday(rule.startsOn), lang);
  if (rule.every === 7) return ar ? `كل يوم ${day}` : `every ${day}`;
  if (rule.every % 7 === 0) {
    const w = rule.every / 7;
    return ar
      ? `كل ${count(w, lang, ['', ''], ['أسبوع', 'أسبوعين', 'أسابيع', 'أسبوع'])}، يوم ${day}`
      : `every ${w} weeks on ${day}`;
  }
  return rule.every === 1
    ? ar
      ? 'كل يوم'
      : 'every day'
    : ar
      ? `كل ${daysCount(rule.every, lang)}`
      : `every ${rule.every} days`;
};

const whom = (rule: Rule, clients: readonly DeliveryClient[], lang: Lang) => {
  const ar = lang === 'ar';
  if (rule.who === 'some') {
    const ids = new Set(rule.clientIds);
    const picked = clients.filter((c) => ids.has(c.id));
    // The names are still on their way; how many were chosen is known already.
    if (!clients.length && ids.size)
      return ar
        ? `لـ ${clientsCount(ids.size, lang)}`
        : `to ${clientsCount(ids.size, lang)}`;
    if (picked.length === 0)
      return ar ? 'لعملاء تختارهم' : 'to clients you pick';
    if (picked.length === 1)
      return ar ? `لـ ${picked[0]!.name.ar}` : `to ${picked[0]!.name.en}`;
    return ar
      ? `لـ ${clientsCount(picked.length, lang)}`
      : `to ${clientsCount(picked.length, lang)}`;
  }
  if (rule.who === 'new') return ar ? 'لكل عميل جديد' : 'to every new client';
  return ar ? 'لكل العملاء النشطين' : 'to all active clients';
};

/** One plain sentence. Read-only by design: controls next to it do the editing. */
export function sentence(
  rule: Rule | null,
  clients: readonly DeliveryClient[],
  today: Day,
  lang: Lang,
): string {
  const ar = lang === 'ar';
  if (!rule) return ar ? 'لسه مش بتتبعت لحد' : 'Not sent to anyone yet';
  const who = whom(rule, clients, lang);
  switch (rule.moment) {
    case 'join':
      return ar
        ? 'بتتبعت لكل عميل جديد أول ما يتقبل'
        : 'Sent to every new client as soon as they are approved';
    case 'checkin':
      return ar
        ? 'بتتبعت لكل عميل نشط كل 7 أيام، من يوم ما بدأ'
        : 'Sent to every active client each 7 days, counted from the day they started';
    case 'renew':
      return ar
        ? `بتتبعت ${who} يوم ما اشتراكه الجديد يبدأ`
        : `Sent ${who} the day their renewed subscription starts`;
    case 'repeat':
      return ar
        ? `بتتبعت ${who} ${rhythm(rule, lang)}`
        : `Sent ${who} ${rhythm(rule, lang)}`;
    case 'once':
      return ar
        ? `بتتبعت ${who} مرة واحدة، ${friendly(rule.startsOn, today, lang)}`
        : `Sent ${who} once, ${friendly(rule.startsOn, today, lang)}`;
    case 'hand':
      return ar
        ? `بتتبعت ${who} لما تبعتها إنت`
        : `Sent ${who} when you send it`;
  }
}

/** The next send in a few words, for a list. */
export function nextLine(
  rule: Rule | null,
  clients: readonly DeliveryClient[],
  today: Day,
  lang: Lang,
): string | null {
  if (!rule) return null;
  const ar = lang === 'ar';
  if (rule.paused) return ar ? 'واقفة دلوقتي' : 'Paused';
  if (rule.moment === 'join' || rule.moment === 'hand') return null;
  const [next] = upcoming(rule, clients, today, 370);
  if (!next) return ar ? 'مفيش مواعيد قريبة' : 'Nothing coming up';
  return `${friendly(next.day, today, lang)}${ar ? '، ' : ', '}${clientsCount(next.clients.length, lang)}`;
}

export const answerWindow = (rule: Rule, lang: Lang) =>
  lang === 'ar'
    ? `${rule.answerIn === 1 ? 'يوم واحد' : daysCount(rule.answerIn, lang)} للإجابة`
    : `${daysCount(rule.answerIn, lang)} to answer`;

export const lastAnswerDay = (sent: Day, rule: Rule, lang: Lang) =>
  dayMonth(addDays(sent, rule.answerIn), lang);
