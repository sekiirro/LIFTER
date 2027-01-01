import { cairo, type Event, type Reason } from './model';

export type Lang = 'ar' | 'en';
type P = readonly [ar: string, en: string];
const MONTHS: P[] = [
  ['يناير', 'January'],
  ['فبراير', 'February'],
  ['مارس', 'March'],
  ['أبريل', 'April'],
  ['مايو', 'May'],
  ['يونيو', 'June'],
  ['يوليو', 'July'],
  ['أغسطس', 'August'],
  ['سبتمبر', 'September'],
  ['أكتوبر', 'October'],
  ['نوفمبر', 'November'],
  ['ديسمبر', 'December'],
];
const at = (p: P, l: Lang) => p[l === 'ar' ? 0 : 1];
export const monthName = (m: string, l: Lang) =>
  at(MONTHS[Number(m.slice(5, 7)) - 1]!, l);
/** The day in Cairo; a plain date stays as it is. */
export const day = (at: string, l: Lang) => {
  const c = cairo(at);
  return `${c.day} ${monthName(c.month, l)}`;
};
/** A month with its year, when it is not the year on screen. */
export const monthYear = (m: string, now: string, l: Lang) =>
  m.slice(0, 4) === now.slice(0, 4)
    ? monthName(m, l)
    : `${monthName(m, l)} ${m.slice(0, 4)}`;

const REASON: Record<Reason, P> = {
  plans: ['أول خطة لعميل', 'First plans'],
  cover: ['تغطية زميل', 'Covering a colleague'],
  results: ['نتائج العملاء', 'Client results'],
  back: ['خصم رجع لك', 'Given back'],
  hand: ['من الإدارة', 'From LIFTER'],
  missed: ['ميعاد فات', 'Missed deadlines'],
  delay: ['متابعة اتأخرت أو اترفضت', 'Late or refused check-in'],
  refused: ['مراجعة اترفضت', 'Refused review'],
  planLate: ['خطة اتأخرت', 'Late first plan'],
  refund: ['استرداد', 'Refund'],
};
export const reasonName = (r: Reason, l: Lang) => at(REASON[r], l);

const BRIEF: Record<Event['kind'], P> = {
  plan_nutrition: ['أول خطة تغذية', 'First nutrition plan'],
  plan_workout: ['أول خطة تمرين', 'First workout plan'],
  activation: ['عميل جديد', 'New client'],
  checkin_coverage: ['تغطية متابعة زميل', 'Colleague’s check-in covered'],
  coverage_clawback: ['مكافأة التغطية اتسحبت', 'Cover reward taken back'],
  coverage_restore: ['مكافأة التغطية رجعت', 'Cover reward given back'],
  checkin_delay: ['متابعة اتأخرت أو اترفضت', 'Check-in late or refused'],
  plan_delay: ['الخطط الأولى اتأخرت', 'First plans were late'],
  dispute: ['خصم اترجع لك', 'Deduction given back'],
  refund: ['استرداد فلوس', 'Refund'],
  manual: ['نقط من الإدارة', 'Points from LIFTER'],
  results: ['نتائج عملاءك في الشهر', 'Your clients’ results'],
};
const CAUSE: Record<'missed' | 'refused', P> = {
  missed: ['متابعة عدّت الـ 24 ساعة', 'Check-in passed 24 hours'],
  refused: ['مراجعتك اترفضت', 'Your review was refused'],
};
/** The same in a list, where the person stands on the line below. */
export const brief = (e: Event, l: Lang) =>
  at(e.kind === 'checkin_delay' && e.cause ? CAUSE[e.cause] : BRIEF[e.kind], l);

/** What happened, as a person says it. Names are isolated by the caller through the returned parts. */
export function story(
  e: Event,
  l: Lang,
): { say: [string, string | null, string]; why: string } {
  const ar = l === 'ar';
  const c = e.client?.name ?? null;
  const w = e.week
    ? ar
      ? `أسبوع ${day(e.week, l)}`
      : `week of ${day(e.week, l)}`
    : '';
  const t = (
    a: [string, string],
    b: [string, string],
    why: P,
  ): ReturnType<typeof story> => {
    const [x, y] = ar ? a : b;
    return {
      say: [x, c, y],
      why: [at(why, l), w].filter(Boolean).join(ar ? '، ' : ', '),
    };
  };
  switch (e.kind) {
    case 'plan_nutrition':
      return t(
        [c ? 'أول خطة تغذية لـ' : 'أول خطة تغذية لعميل', ''],
        [c ? 'First nutrition plan for ' : 'First nutrition plan', ''],
        ['سلّمتها إنت', 'You delivered it'],
      );
    case 'plan_workout':
      return t(
        [c ? 'أول خطة تمرين لـ' : 'أول خطة تمرين لعميل', ''],
        [c ? 'First workout plan for ' : 'First workout plan', ''],
        ['سلّمتها إنت', 'You delivered it'],
      );
    case 'activation':
      return t(
        ['عميل جديد ', ''],
        ['New client ', ''],
        ['بالقاعدة القديمة', 'By the earlier rule'],
      );
    case 'checkin_coverage':
      return t(
        [c ? 'غطّيت متابعة ' : 'غطّيت متابعة زميل', ''],
        [c ? 'Covered the check-in of ' : 'Covered a colleague’s check-in', ''],
        ['كانت مستنية عند مدرب تاني', 'It was waiting for another coach'],
      );
    case 'coverage_clawback':
      return t(
        [c ? 'مكافأة تغطية ' : 'مكافأة تغطية', c ? ' اتسحبت' : ' اتسحبت'],
        [c ? 'Cover reward for ' : 'Cover reward', ' taken back'],
        ['عشان المراجعة اترفضت', 'Because the review was refused'],
      );
    case 'coverage_restore':
      return t(
        [c ? 'مكافأة تغطية ' : 'مكافأة تغطية', ' رجعت'],
        [c ? 'Cover reward for ' : 'Cover reward', ' given back'],
        ['الرفض اتلغى', 'The refusal was withdrawn'],
      );
    case 'checkin_delay':
      if (e.cause === 'refused')
        return t(
          [c ? 'مراجعتك لمتابعة ' : 'مراجعتك لمتابعة', ' اترفضت'],
          [c ? 'Your review of ' : 'Your review', ' was refused'],
          ['الإدارة رفضتها', 'LIFTER refused it'],
        );
      if (e.cause === 'missed')
        return t(
          [c ? 'متابعة ' : 'متابعة', ' عدّت الـ 24 ساعة'],
          [c ? 'Check-in of ' : 'A check-in', ' passed 24 hours'],
          ['كانت مسئوليتك وقتها', 'It was yours at the time'],
        );
      return t(
        [c ? 'متابعة ' : 'متابعة', ' اتأخرت أو اترفضت'],
        [c ? 'Check-in of ' : 'A check-in', ' was late or refused'],
        ['', ''],
      );
    case 'plan_delay':
      return t(
        [c ? 'الخطط الأولى لـ' : 'الخطط الأولى لعميل', ' اتأخرت'],
        [c ? 'First plans for ' : 'First plans', ' were late'],
        ['اتسلّمت بعد ميعادها', 'Delivered after the deadline'],
      );
    case 'dispute':
      return t(
        [c ? 'خصم ' : 'خصم', ' اترجع لك'],
        [c ? 'Deduction for ' : 'A deduction', ' given back'],
        ['الإدارة وافقت إنه ماكانش عليك', 'LIFTER agreed it was not yours'],
      );
    case 'refund':
      return t(
        [c ? 'استرداد فلوس ' : 'استرداد فلوس', ''],
        [c ? 'Refund of ' : 'Refund', ''],
        ['', ''],
      );
    case 'results':
      return t(
        ['نتائج عملاءك في الشهر', ''],
        ['Your clients’ results this month', ''],
        ['الإدارة سجّلتها', 'Entered by LIFTER'],
      );
    default:
      return t(
        ['نقط من الإدارة', ''],
        ['Points from LIFTER', ''],
        ['اتسجّلت بالإيد', 'Entered by hand'],
      );
  }
}
