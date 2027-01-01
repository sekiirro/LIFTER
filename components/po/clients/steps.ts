/** What a client needs, the most pressing first, and whose turn it is. Every line comes from a stored fact. */
import {
  add,
  between,
  coachOf,
  currentTerm,
  endingIn,
  iceNow,
  isLate,
  lastEnd,
  isOwed,
  dueOf,
  weekState,
  type Client,
} from './model';
import { firstName } from './names';
import type { Say } from './kit';

export type Tab =
  | 'overview'
  | 'checkins'
  | 'progress'
  | 'notes'
  | 'subscription'
  | 'nutrition'
  | 'workout';
export type Step = {
  id: string;
  say: string;
  why: string;
  tone?: 'red' | 'orange';
  act?: {
    label: string;
    tab?: Tab;
    week?: number;
    ask?: 'renew' | 'goal' | 'coach';
    out?: 'approvals' | 'payments';
    pay?: string;
  };
  /** The check-in the step is about: its answers are shown with it. */
  week?: number;
  checkin?: string;
  term?: string;
};
/**
 * What comes first when several things are wrong: what can still be saved today, then what is already lost, then somebody else's
 * delay. The same for every reader (Astra A1).
 */
const RANK: [RegExp, number][] = [
  [/^(approve|start|ice)$/, 0],
  [/^last$/, 1],
  [/^ended$/, 2],
  [/^(old)?pay/, 3],
  [/^late/, 4],
  [/^coach$/, 5],
  [/^ending$/, 6],
  [/^(old)?ci/, 7],
  [/^(nutrition|workout)$/, 8],
  [/^goal$/, 9],
];
const rank = (id: string) => RANK.find(([r]) => r.test(id))?.[1] ?? 9;
export function stepsOf(
  c: Client,
  s: Say,
  /** What this reader can do about it. Without the power, the step says who can. */
  may: { coach: boolean; approve?: boolean } = { coach: true },
): Step[] {
  const { t, unit, date, money, ago } = s,
    out: Step[] = [];
  const who = firstName(c),
    /* Nobody is told about themselves by name. */
    coach = coachOf(c) && c.coach !== c.me ? firstName(coachOf(c)!) : null,
    term = currentTerm(c),
    life = c.life,
    { today: TODAY, now: NOW } = c;
  if (life === 'pending_approval')
    out.push({
      id: 'approve',
      say:
        may.approve === false
          ? t(
              `${who}’s registration is waiting for a decision`,
              `تسجيل ${who} لسه مستني قرار`,
            )
          : t(`Decide on ${who}’s registration`, `القرار في تسجيل ${who}`),
      why: t(
        'Nothing else can start before it is approved.',
        'مفيش حاجة تانية هتبدأ قبل الموافقة.',
      ),
      act:
        may.approve === false
          ? undefined
          : {
              label: t('Open the registration', 'افتح التسجيل'),
              out: 'approvals',
            },
    });
  /* The one that has waited longest first, whichever subscription it came with. */
  const owed = c.terms
    .flatMap((y) => y.checkins.map((x) => ({ ...x, term: y.id })))
    .filter((x) => isOwed(x, NOW));
  for (const x of owed) {
    const left = dueOf(x) - NOW,
      h = Math.max(1, Math.floor(Math.abs(left) / 3_600_000)),
      late = weekState(x, NOW) === 'late',
      long = h >= 48 ? unit(Math.floor(h / 24), 'day') : unit(h, 'hour');
    out.push({
      id: `${late ? 'late' : 'ci'}${x.id}`,
      week: x.k,
      checkin: x.id,
      term: x.term === term?.id ? undefined : x.term,
      tone: late ? 'red' : undefined,
      say: late
        ? coach
          ? t(
              `${coach} is ${long} late reviewing ${who}’s check-in`,
              `مراجعة ${coach} لمتابعة ${who} متأخرة ${long}`,
            )
          : t(
              `${who}’s check-in is ${long} past its review time`,
              `متابعة ${who} عدّت ميعاد المراجعة بـ ${long}`,
            )
        : coach
          ? t(
              `${coach} has ${long} left to review ${who}’s check-in`,
              `قدام ${coach} ${long} لمراجعة متابعة ${who}`,
            )
          : t(
              `${who}’s check-in needs a review within ${long}`,
              `متابعة ${who} محتاجة مراجعة خلال ${long}`,
            ),
      why: t(
        `Week ${x.k}, sent ${ago(x.sent!, NOW)}`,
        `الأسبوع ${x.k}، اتبعتت ${ago(x.sent!, NOW)}`,
      ),
      act: {
        label: t('Open the check-in', 'افتح المتابعة'),
        tab: 'checkins',
        week: x.k,
      },
    });
  }
  const end = lastEnd(c);
  if (life === 'expired')
    out.push({
      id: 'ended',
      tone: 'red',
      say: t(
        `${who}’s subscription ended ${unit(between(end!, TODAY), 'day')} ago`,
        `اشتراك ${who} خلص من ${unit(between(end!, TODAY), 'day')}`,
      ),
      why: t(
        'No renewal has been recorded since.',
        'مفيش تجديد اتسجّل من ساعتها.',
      ),
      act: {
        label: t('Record a renewal', 'سجّل تجديد'),
        ask: 'renew',
        tab: 'subscription',
      },
    });
  const days = endingIn(c);
  if (days !== null) {
    const last = add(end!, -1),
      soon = days <= 3;
    out.push({
      id: soon ? 'last' : 'ending',
      tone: 'orange',
      say:
        days === 1
          ? t(
              `${who}’s subscription ends today`,
              `اشتراك ${who} بيخلص النهارده`,
            )
          : days === 2
            ? t(
                `${who}’s subscription ends tomorrow`,
                `اشتراك ${who} بيخلص بكرة`,
              )
            : t(
                `${who}’s subscription ends in ${unit(days - 1, 'day')}`,
                `اشتراك ${who} بيخلص بعد ${unit(days - 1, 'day')}`,
              ),
      why: t(
        `The last day is ${date(last)}. No renewal has been recorded yet.`,
        `آخر يوم ${date(last)}، ولسه مفيش تجديد متسجّل.`,
      ),
      act: {
        label: t('Record a renewal', 'سجّل تجديد'),
        ask: 'renew',
        tab: 'subscription',
      },
    });
  }
  if (life === 'awaiting_activation') {
    const w = !!c.workout?.rev,
      n = !!c.nutrition?.rev;
    out.push({
      id: 'start',
      say:
        w && !n
          ? t(
              'The nutrition plan is the last thing before the start',
              'خطة التغذية آخر حاجة قبل البداية',
            )
          : n && !w
            ? t(
                'The workout plan is the last thing before the start',
                'خطة التمرين آخر حاجة قبل البداية',
              )
            : t(
                'Both first plans are still to be written',
                'لسه أول خطتين ما اتكتبوش',
              ),
      why: t(
        `${who}’s ${unit(term!.pack.days, 'day')} begin when both first plans are delivered.`,
        `الـ ${unit(term!.pack.days, 'day')} بتوع ${who} بيبدأوا لما أول خطتين يوصلوا.`,
      ),
      act: {
        label: w
          ? t('Write the nutrition plan', 'اكتب خطة التغذية')
          : t('Write the workout plan', 'اكتب خطة التمرين'),
        tab: w ? 'nutrition' : 'workout',
      },
    });
  }
  const ice = iceNow(c);
  if (ice)
    out.push({
      id: 'ice',
      say: t(
        `${who} is frozen and returns ${date(add(ice.on, ice.held))}`,
        `اشتراك ${who} متجمد لحد ${date(add(ice.on, ice.held))}`,
      ),
      why: t(
        'No check-in is due while the subscription is frozen.',
        'مفيش متابعات مطلوبة طول ما الاشتراك متجمد.',
      ),
      act: { label: t('See the freeze', 'شوف التجميد'), tab: 'subscription' },
    });
  else if (life === 'frozen')
    out.push({
      id: 'ice',
      say: t(`${who} is frozen`, `اشتراك ${who} متجمد`),
      why: t(
        'No return day is recorded. No check-in is due until then.',
        'مفيش يوم رجوع متسجّل، ومفيش متابعات مطلوبة لحد ساعتها.',
      ),
      act: {
        label: t('See the subscription', 'شوف الاشتراك'),
        tab: 'subscription',
      },
    });
  for (const x of c.terms)
    for (const p of x.payments ?? [])
      if (isLate(c, p))
        out.push({
          id: `pay${p.id}`,
          tone: 'orange',
          say: t(
            `${money(p.minor, x.cur!)} was due ${date(p.due!)}`,
            `${money(p.minor, x.cur!)} كان ميعادها ${date(p.due!)}`,
          ),
          why:
            p.of > 1
              ? t(
                  `Payment ${p.n} of ${p.of} for ${x.pack.name}`,
                  `الدفعة ${p.n} من ${p.of} في ${x.pack.name}`,
                )
              : t(`The payment for ${x.pack.name}`, `دفعة ${x.pack.name}`),
          act: {
            label: t('See the payment', 'شوف الدفعة'),
            tab: 'subscription',
            pay: p.id,
          },
        });
  for (const [k, p, en, ar] of [
    ['nutrition', c.nutrition, 'nutrition plan', 'خطة التغذية'],
    ['workout', c.workout, 'workout plan', 'خطة التمرين'],
  ] as const)
    if (p?.ahead)
      out.push({
        id: k,
        say: t(
          `The ${en} has changes ${who} has not received`,
          `${ar} فيها تعديلات ما وصلتش لـ ${who}`,
        ),
        why: t(
          `Edited ${date(p.edited)}, not published`,
          `اتعدلت ${date(p.edited)} وما اتنشرتش`,
        ),
        act: {
          label:
            k === 'nutrition'
              ? t('Open Nutrition Lab', 'افتح معمل التغذية')
              : t('Open Workout Lab', 'افتح معمل التمرين'),
          tab: k,
        },
      });
  /* So long ago that it is not on this page yet, and still open. */
  if (c.past.reviews > 0)
    out.push({
      id: 'oldci',
      say: t(
        c.past.reviews === 1
          ? 'An old check-in was never reviewed'
          : `${s.n(c.past.reviews)} old check-ins were never reviewed`,
        c.past.reviews === 1
          ? 'فيه متابعة قديمة ما اتراجعتش'
          : `فيه ${s.n(c.past.reviews)} متابعات قديمة ما اتراجعتش`,
      ),
      why: t('From subscriptions a long time ago.', 'من اشتراكات قديمة.'),
      act: { label: t('See the check-ins', 'شوف المتابعات'), tab: 'checkins' },
    });
  if (c.past.pays)
    out.push({
      id: 'oldpay',
      tone: 'orange',
      say: t(
        c.past.pays === 1
          ? 'An old payment is still open'
          : `${s.n(c.past.pays)} old payments are still open`,
        c.past.pays === 1
          ? 'فيه دفعة قديمة لسه مفتوحة'
          : `فيه ${s.n(c.past.pays)} دفعات قديمة لسه مفتوحة`,
      ),
      why: t('From subscriptions a long time ago.', 'من اشتراكات قديمة.'),
      act: {
        label: t('See the subscriptions', 'شوف الاشتراكات'),
        tab: 'subscription',
      },
    });
  const running = c.approved && !c.closed && life !== 'refunded';
  if (!c.coach && !c.assigned && running) {
    const any = c.weeks.some((w) => w.sent);
    out.push({
      id: 'coach',
      say: may.coach
        ? t(`Nobody coaches ${who}`, `مفيش مدرب مع ${who}`)
        : t(`${who} has no coach`, `${who} لسه من غير مدرب`),
      why: may.coach
        ? t(
            'Check-ins have no one to review them.',
            'المتابعات ملهاش حد يراجعها.',
          )
        : t(
            'LIFTER chooses the coach. Until then you can review the check-ins yourself.',
            'LIFTER هي اللي بتحدد المدرب. لحد ساعتها تقدر تراجع المتابعات بنفسك.',
          ),
      act: may.coach
        ? { label: t('Choose a coach', 'اختار مدرب'), ask: 'coach' }
        : any
          ? { label: t('See the check-ins', 'شوف المتابعات'), tab: 'checkins' }
          : undefined,
    });
  }
  if (!c.goal && running)
    out.push({
      id: 'goal',
      say: t('The goal is not set', 'الهدف مش متحدد'),
      why: t(
        'The Labs use it for their first suggestions.',
        'المعامل بتعتمد عليه في أول اقتراحاتها.',
      ),
      act: { label: t('Set the goal', 'حدد الهدف'), ask: 'goal' },
    });
  return out
    .map((x, i) => [rank(x.id), i, x] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map((x) => x[2]);
}
/** When nothing waits: what comes next, said calmly. */
export function calmOf(c: Client, s: Say): { say: string; why: string } {
  const { t, date, money } = s,
    term = currentTerm(c),
    who = firstName(c);
  if (c.life === 'refunded')
    return {
      say:
        c.refund && !c.refund.cur
          ? t(`${who}’s subscription is closed`, `اشتراك ${who} اتقفل`)
          : t(`${who}’s money was returned`, `فلوس ${who} رجعت`),
      why: c.refund?.cur
        ? t(
            `${money(c.refund.minor!, c.refund.cur)} on ${date(c.refund.on, 'long')}. The subscription is closed.`,
            `${money(c.refund.minor!, c.refund.cur)} يوم ${date(c.refund.on, 'long')}. الاشتراك اتقفل.`,
          )
        : c.refund
          ? t(
              `Since ${date(c.refund.on, 'long')}.`,
              `من ${date(c.refund.on, 'long')}.`,
            )
          : t('The subscription is closed.', 'الاشتراك اتقفل.'),
    };
  if (c.life === 'rejected')
    return {
      say: t(
        `${who}’s registration was not approved`,
        `تسجيل ${who} ما اتوافقش عليه`,
      ),
      why: t(
        'Nothing was recorded, and the client cannot sign in to a plan.',
        'مفيش حاجة اتسجلت، والعميل مش هيلاقي خطة.',
      ),
    };
  if (c.life === 'future' && term?.start)
    return {
      say: t(
        `${who} starts ${date(term.start)}`,
        `${who} بيبدأ ${date(term.start)}`,
      ),
      why: t('Nothing is waiting until then.', 'مفيش حاجة مستنية لحد ساعتها.'),
    };
  if (!term?.start)
    return {
      say: t('Nothing to do now', 'مفيش حاجة دلوقتي'),
      why: t('No subscription is running.', 'مفيش اشتراك شغال.'),
    };
  const now = term.cells.find((x) => x.type === 'week' && x.state === 'now'),
    x = now?.type === 'week' ? now : null;
  if (x?.x?.until)
    return {
      say: t(`It is ${who}’s turn`, `الدور على ${who}`),
      why: t(
        `This week’s check-in was asked on ${date(x.x.on)}. It can be sent until ${date(x.x.until)}.`,
        `متابعة الأسبوع ده اتطلبت ${date(x.x.on)}، وممكن تتبعت لحد ${date(x.x.until)}.`,
      ),
    };
  return {
    say: t(`It is ${who}’s turn`, `الدور على ${who}`),
    why: x?.ask
      ? t(
          `Nothing waits for a review. The next check-in is asked on ${date(x.ask)}.`,
          `مفيش حاجة مستنية مراجعة. المتابعة الجاية هتتطلب ${date(x.ask)}.`,
        )
      : t('Nothing waits for a review.', 'مفيش حاجة مستنية مراجعة.'),
  };
}
export type { Cell } from './model';
