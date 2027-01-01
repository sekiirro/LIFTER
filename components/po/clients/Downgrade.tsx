'use client';

/**
 * A smaller package: which one, when, and what goes back. Opening it and trying the choices changes nothing. The server says what is possible and how
 * much the rule gives back; an agreement for a day is confirmed here when the day has come, and only somebody who ticks it says that money went back.
 */
import { useEffect, useId, useRef, useState } from 'react';
import {
  amountOf,
  shareOf,
  type Block,
  type Smaller,
  type SmallerOffer,
} from '../../../lib/platform-owner/downgrade';
import { tierLabel, type TierRank } from '../../../lib/packages/tier-label';
import { Act, Ask, useFile, useSay } from './kit';
import { agreed, dropped, movedTo } from './proof';
import {
  add,
  currentTerm,
  iceNow,
  lastEnd,
  type Client,
  type OwnerClient,
} from './model';

export type When = 'now' | 'date' | 'renewal';
type T = (en: string, ar: string) => string;
/** With what goes back: for the reader who arranges it. */
type Planned = NonNullable<NonNullable<OwnerClient['sub']>['next']>;
/** What anybody who opens the file may read of it. */
type Said = NonNullable<NonNullable<Client['sub']>['next']>;
const plannedOf = (c: Client) => (c.sub?.next ?? null) as Planned | null;

/** Why it can't start before the term ends, in the owner's words. */
const blockLine = (b: Block, t: T): string =>
  ({
    ahead: t('A renewal is paid already.', 'فيه تجديد مدفوع خلاص.'),
    unpaid: t('Something is still not paid.', 'لسه فيه فلوس ما اتدفعتش.'),
    back: t(
      'Money went back from this term before.',
      'فيه فلوس رجعت من الاشتراك ده قبل كده.',
    ),
    dates: t(
      'The dates of this term were changed by hand.',
      'مواعيد الاشتراك ده اتغيرت بالإيد.',
    ),
    length: t('It is not equally long.', 'مش نفس المدة.'),
    price: t(
      'It does not cost less than they pay now.',
      'مش أرخص من اللي بيدفعه دلوقتي.',
    ),
    gone: t('It is not on sale any more.', 'مابقتش معروضة.'),
    day: t('That day is outside the term.', 'اليوم ده بره الاشتراك.'),
    all: t(
      'Everything would go back. That is a refund, in Payments.',
      'كل الفلوس هترجع، وده استرداد من المدفوعات.',
    ),
    closed: t('This subscription is closed.', 'الاشتراك ده مقفول.'),
    waits: t('The term has not started.', 'الاشتراك لسه ما بدأش.'),
    expired: t('The term has ended.', 'الاشتراك خلص.'),
  })[b];

export function DowngradeAsk({ c, close }: { c: Client; close: () => void }) {
  const planned = plannedOf(c),
    [change, setChange] = useState(false),
    { t } = useSay();
  return (
    <Ask
      open
      close={close}
      title={t('Move to a smaller package', 'انقله لباقة أصغر')}
      who={c}
    >
      {planned?.on && planned.state === 'due' && !change ? (
        <Due
          c={c}
          p={planned as Planned & { on: string }}
          close={close}
          other={() => setChange(true)}
        />
      ) : (
        <Choose c={c} close={close} />
      )}
    </Ask>
  );
}

/** What was agreed, how it stands today, and the way out of it. */
function Agreed({ p, close }: { p: Planned; close: () => void }) {
  const say = useSay(),
    { t } = say,
    { port, act } = useFile(),
    less = port.less!,
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState<string | null>(null);
  return (
    <div className="dg-has">
      <p>
        <b>{agreedLine(p, say)}</b> {stateLine(p, t, say.money)}
        {failed && (
          <span role="alert" className="cd-bad">
            {' '}
            {failed}
          </span>
        )}
      </p>
      <button
        type="button"
        className="cd-plain"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const done = await act(() => less.drop(p.id), dropped(p.id));
          setBusy(false);
          if (done.ok) close();
          else setFailed(say.why(done.why));
        }}
      >
        {t('Cancel it', 'الغيه')}
      </button>
    </div>
  );
}

function Choose({ c, close }: { c: Client; close: () => void }) {
  const say = useSay(),
    { t, n, date, unit, money, lang } = say,
    { port, act } = useFile(),
    less = port.less!,
    id = useId(),
    planned = plannedOf(c),
    now = currentTerm(c)!,
    end = lastEnd(c)!,
    first = add(c.today, 1),
    lastDay = add(now.end!, -1);
  const [on, setOn] = useState(
      planned?.on && planned.on >= first && planned.on <= lastDay
        ? planned.on
        : first,
    ),
    [when, setWhen] = useState<When>(planned?.on ? 'date' : 'renewal'),
    [pick, setPick] = useState(planned?.offer ?? ''),
    [found, setFound] = useState<Smaller | null | 'failed'>(null),
    [turn, setTurn] = useState(0),
    good = on > c.today && on <= lastDay,
    day = when === 'date' && good ? on : null;
  useEffect(() => {
    let here = true;
    less
      .offers(day)
      .catch(() => null)
      .then((x) => {
        if (here) setFound(x ?? 'failed');
      });
    return () => {
      here = false;
    };
  }, [less, day, turn]);
  if (found === null)
    return (
      <p className="cd-note" role="status">
        {t('Reading the packages', 'بنقرا الباقات')}
      </p>
    );
  if (found === 'failed')
    return (
      <div className="dg-has">
        <p role="alert">
          {t('The packages could not be read.', 'مقدرناش نقرا الباقات.')}
        </p>
        <button
          type="button"
          className="cd-plain"
          onClick={() => {
            setFound(null);
            setTurn((x) => x + 1);
          }}
        >
          {t('Try again', 'جرّب تاني')}
        </button>
      </div>
    );
  const p =
      found.offers.find((o) => o.id === pick) ??
      /* One that can start now is the likelier choice. */
      found.offers.find((o) => !o.why) ??
      found.offers[0] ??
      null,
    /* The numbers on screen belong to the day before while the next ones are on their way. */
    stale = found.on !== (day ?? found.today),
    level = (tier: number) => tierLabel(tier as TierRank, lang),
    stop = found.why ?? (when === 'renewal' ? null : (p?.why ?? null)),
    ice = iceNow(c),
    inTerm = when !== 'renewal';
  const groups: [SmallerOffer['kind'], string][] = [
    ['lower', t('A lower level', 'مستوى أقل')],
    [
      'shorter',
      t(
        `The same level, ${level(found.from.tier)}, for fewer days`,
        `نفس المستوى، ${level(found.from.tier)}، لأيام أقل`,
      ),
    ],
  ];
  const WHEN: [When, string, string, boolean][] = [
    [
      'renewal',
      t('At the next renewal', 'مع التجديد الجاي'),
      t(
        'What they paid for now stays as it is',
        'اللي دفعه دلوقتي هيفضل زي ما هو',
      ),
      false,
    ],
    ...(
      [
        [
          'now',
          t('Now', 'دلوقتي'),
          t('From today, the last day stays', 'من النهارده، وآخر يوم زي ما هو'),
        ],
        [
          'date',
          t('On a date', 'في يوم معين'),
          t('You confirm it here on that day', 'هتأكّد من هنا في اليوم ده'),
        ],
      ] as const
    ).map(([k, a, b]): [When, string, string, boolean] => {
      const no =
        found.why ??
        (p?.kind === 'shorter' || p?.why === 'length' ? 'length' : null);
      return [k, a, no ? blockLine(no, t) : b, !!no];
    }),
  ];
  return (
    <>
      {planned && <Agreed p={planned} close={close} />}
      {!p ? (
        <p className="cd-note">
          {t(
            'No package on sale is a lower level or shorter than theirs, in the same currency. A cheaper one alone is not a smaller one.',
            'مفيش باقة معروضة بمستوى أقل أو مدة أقصر من بتاعته بنفس العملة. كون الباقة أرخص مش معناه إنها أصغر.',
          )}
        </p>
      ) : (
        <>
          {groups.map(([kind, name]) => {
            const list = found.offers.filter((o) => o.kind === kind);
            return list.length ? (
              <div key={kind} className="dg-group">
                <h3 id={`${id}${kind}`}>{name}</h3>
                <div
                  className="cd-pick"
                  role="radiogroup"
                  aria-labelledby={`${id}${kind}`}
                >
                  {list.map((x) => (
                    <label key={x.id} data-on={p.id === x.id || undefined}>
                      <input
                        type="radio"
                        name={`${id}p`}
                        checked={p.id === x.id}
                        onChange={() => {
                          setPick(x.id);
                          if (x.kind === 'shorter' || x.why === 'length')
                            setWhen('renewal');
                        }}
                      />
                      <span>
                        <b>
                          <bdi>{x.name}</bdi>
                        </b>
                        <small>
                          {level(x.tier)}
                          {t(', ', '، ')}
                          {unit(x.days, 'day')}
                        </small>
                      </span>
                      <em className="rn-m">
                        <bdi dir="ltr">{money(x.minor, x.cur)}</bdi>
                      </em>
                    </label>
                  ))}
                </div>
              </div>
            ) : null;
          })}
          <div
            className="cd-pick"
            role="radiogroup"
            aria-label={t('When', 'إمتى')}
          >
            {WHEN.map(([k, name, more, off]) => (
              <label
                key={k}
                data-on={when === k || undefined}
                data-off={off || undefined}
              >
                <input
                  type="radio"
                  name={`${id}w`}
                  checked={when === k}
                  disabled={off}
                  onChange={() => setWhen(k)}
                />
                <span>
                  <b>{name}</b>
                  <small>{more}</small>
                </span>
              </label>
            ))}
          </div>
          {when === 'date' && (
            <label className="dg-field">
              <span>
                {t('First day on the smaller one', 'أول يوم على الأصغر')}
              </span>
              <input
                type="date"
                dir="ltr"
                value={on}
                min={first}
                max={lastDay}
                aria-invalid={!good || undefined}
                aria-describedby={`${id}d`}
                onChange={(e) => setOn(e.target.value)}
              />
              <small id={`${id}d`} role={good ? undefined : 'alert'}>
                {good
                  ? t(
                      `A calendar day, in Cairo time. It is not a renewal: their term runs to ${date(lastDay, 'long')}.`,
                      `يوم في النتيجة بتوقيت القاهرة، ومش تجديد: اشتراكه مكمّل لـ ${date(lastDay, 'long')}.`,
                    )
                  : t(
                      `Choose a day from ${date(first)} to ${date(lastDay)}. From the end on, it is the next renewal.`,
                      `اختار يوم من ${date(first)} لـ ${date(lastDay)}. بعد كده يبقى التجديد الجاي.`,
                    )}
              </small>
            </label>
          )}
          {!inTerm ? (
            <>
              <What
                rows={[
                  [
                    t('It starts', 'بتبدأ'),
                    t(
                      'When their next renewal is recorded, not on a set day',
                      'لما التجديد الجاي يتسجل، مش في يوم محدد',
                    ),
                  ],
                  [
                    t('Until then', 'لحد وقتها'),
                    t(
                      `${found.from.name} goes on to ${date(add(end, -1), 'long')}`,
                      `${found.from.name} مكمّلة لـ ${date(add(end, -1), 'long')}`,
                    ),
                  ],
                  [
                    t('Last day after it', 'آخر يوم بعدها'),
                    t(
                      `${date(add(end, p.days - 1), 'long')}, if it is recorded in time`,
                      `${date(add(end, p.days - 1), 'long')}، لو اتسجل في ميعاده`,
                    ),
                  ],
                  [
                    t('Price', 'السعر'),
                    t(
                      `${money(p.minor, p.cur)}, now ${money(found.from.minor, found.from.cur)}`,
                      `${money(p.minor, p.cur)}، ودلوقتي ${money(found.from.minor, found.from.cur)}`,
                    ),
                  ],
                  [t('Goes back', 'هيرجع'), t('Nothing', 'ولا حاجة')],
                  ...(ice
                    ? [
                        [
                          t('Freeze', 'التجميد'),
                          t(
                            'It has to end before the renewal',
                            'لازم يخلص قبل التجديد',
                          ),
                        ] as [string, string],
                      ]
                    : []),
                ]}
              />
              <Act
                label={
                  planned
                    ? t('Change it', 'غيّرها')
                    : t('Set it for the next renewal', 'حددها للتجديد الجاي')
                }
                busyLabel={t('Saving', 'بنحفظ')}
                disabled={
                  !!planned &&
                  !planned.on &&
                  planned.offer === p.id &&
                  planned.state === 'ready'
                }
                close={close}
                go={() => act(() => less.plan(p), agreed(p.id, null))}
              />
            </>
          ) : stop ? (
            <>
              <p className="cd-note" role="status">
                {blockLine(stop, t)}{' '}
                {t(
                  'It can still start at the next renewal.',
                  'لسه ممكن تبدأ مع التجديد الجاي.',
                )}
              </p>
              <Act
                label={t('Not possible now', 'مش ممكن دلوقتي')}
                busyLabel=""
                disabled
                close={close}
                go={async () => ({ ok: false, why: 'refused' })}
              />
            </>
          ) : (
            <Money
              key={`${p.id}:${p.suggested}:${when}`}
              c={c}
              off={stale || (when === 'date' && !good)}
              rows={[
                [t('It starts', 'بتبدأ'), date(day ?? c.today, 'long')],
                [
                  t('Usable days left then', 'الأيام اللي فاضلة وقتها'),
                  t(
                    `${n(p.left)} of ${n(found.from.days)}, frozen days not counted`,
                    `${n(p.left)} من ${n(found.from.days)}، من غير أيام التجميد`,
                  ),
                ],
                [
                  t('Last day', 'آخر يوم'),
                  t(
                    `${date(lastDay, 'long')}, as now`,
                    `${date(lastDay, 'long')}، زي دلوقتي`,
                  ),
                ],
                [
                  t('Price', 'السعر'),
                  t(
                    `${money(found.from.minor, p.cur)} to ${money(p.minor, p.cur)}`,
                    `من ${money(found.from.minor, p.cur)} لـ ${money(p.minor, p.cur)}`,
                  ),
                ],
                [
                  t('App and plans', 'التطبيق والخطط'),
                  ice
                    ? t(
                        'Closed by the freeze, as now',
                        'مقفولين بالتجميد، زي دلوقتي',
                      )
                    : t('Stay open', 'هيفضلوا مفتوحين'),
                ],
              ]}
              cur={p.cur}
              suggested={p.suggested!}
              paid={found.paid}
              share={found.share}
              start={
                when === 'date' &&
                planned?.on === on &&
                planned.offer === p.id &&
                planned.give !== null
                  ? { minor: planned.give, reason: planned.reason ?? '' }
                  : null
              }
              later={when === 'date' ? on : null}
              label={
                when === 'date'
                  ? t(`Agree on ${date(on)}`, `اتفق على ${date(on)}`)
                  : t('Move them now', 'انقله دلوقتي')
              }
              close={close}
              go={(give, returned) =>
                act(
                  () =>
                    when === 'date'
                      ? less.plan(p, { ...give, on })
                      : less.move(p, {
                          ...give,
                          on: found.today,
                          plan: null,
                          returned,
                        }),
                  when === 'date' ? agreed(p.id, on) : movedTo(p.id),
                )
              }
            />
          )}
        </>
      )}
    </>
  );
}

/** The day they agreed on has come. Nothing has changed yet: this is where it does. */
function Due({
  c,
  p,
  close,
  other,
}: {
  c: Client;
  p: Planned & { on: string };
  close: () => void;
  other: () => void;
}) {
  const { t, n, date, money } = useSay(),
    { port, act } = useFile(),
    less = port.less!,
    now = currentTerm(c)!,
    offer = { id: p.offer, minor: p.minor, cur: p.cur };
  return (
    <>
      <Agreed p={p} close={close} />
      <Money
        key={`${p.suggested}`}
        c={c}
        rows={[
          [
            t('It starts', 'بتبدأ'),
            p.on === c.today
              ? t(
                  `Today, ${date(p.on, 'long')}`,
                  `النهارده، ${date(p.on, 'long')}`,
                )
              : date(p.on, 'long'),
          ],
          [
            t('Usable days left then', 'الأيام اللي فاضلة وقتها'),
            t(
              `${n(p.left)} of ${n(p.days)}, frozen days not counted`,
              `${n(p.left)} من ${n(p.days)}، من غير أيام التجميد`,
            ),
          ],
          [
            t('Last day', 'آخر يوم'),
            t(
              `${date(add(now.end!, -1), 'long')}, as now`,
              `${date(add(now.end!, -1), 'long')}، زي دلوقتي`,
            ),
          ],
          [
            t('Price', 'السعر'),
            t(
              `${money(now.minor!, p.cur)} to ${money(p.minor, p.cur)}`,
              `من ${money(now.minor!, p.cur)} لـ ${money(p.minor, p.cur)}`,
            ),
          ],
        ]}
        cur={p.cur}
        suggested={p.suggested!}
        was={p.agreed}
        paid={p.paid}
        share={p.share}
        start={
          p.give !== null ? { minor: p.give, reason: p.reason ?? '' } : null
        }
        later={null}
        label={t('Confirm the move', 'أكّد النقل')}
        close={close}
        go={(give, returned) =>
          act(
            () =>
              less.move(offer, {
                ...give,
                on: p.on,
                plan: p.id,
                returned,
              }),
            movedTo(offer.id),
          )
        }
      />
      <button type="button" className="cd-plain dg-other" onClick={other}>
        {t('Choose something else', 'اختار حاجة تانية')}
      </button>
    </>
  );
}

function What({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="dg-what" aria-live="polite">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>
            <bdi>{v}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What goes back. The rule's number can be changed, zero included, and then somebody has to say why. */
function Money({
  c,
  rows,
  cur,
  suggested,
  was,
  paid,
  share,
  start,
  later,
  label,
  off,
  close,
  go,
}: {
  c: Client;
  rows: [string, string][];
  cur: string;
  suggested: number;
  /** What the rule gave when it was agreed. */ was?: number | null;
  paid: number;
  share: number;
  start: { minor: number; reason: string } | null;
  /** An agreement for that day: no money has moved. */ later: string | null;
  label: string;
  off?: boolean;
  close: () => void;
  go: (
    give: { suggested: number; minor: number; reason: string },
    returned: boolean,
  ) => ReturnType<Parameters<typeof Act>[0]['go']>;
}) {
  const { t, money, date } = useSay(),
    id = useId(),
    [typed, setTyped] = useState(String((start?.minor ?? suggested) / 100)),
    [reason, setReason] = useState(start?.reason ?? ''),
    [got, setGot] = useState(false),
    [asked, setAsked] = useState(false),
    amount = useRef<HTMLInputElement>(null),
    why = useRef<HTMLInputElement>(null),
    tick = useRef<HTMLInputElement>(null);
  const minor = amountOf(typed),
    bad = minor === null || minor >= paid,
    other = minor !== suggested,
    said = reason.trim(),
    noWhy = other && said.length < 3,
    needsTick = !later && !!minor;
  return (
    <>
      <What rows={rows} />
      <section className="dg-back" aria-labelledby={`${id}h`}>
        <h3 id={`${id}h`}>{t('What goes back to them', 'اللي هيرجعله')}</h3>
        <p>
          {t(
            `${money(suggested, cur)} for the usable days left.`,
            `${money(suggested, cur)} عن الأيام اللي فاضلة.`,
          )}
          {was != null && was !== suggested
            ? ` ${t(`It was ${money(was, cur)} when you agreed on it.`, `كانوا ${money(was, cur)} لما اتفقتوا.`)}`
            : ''}
        </p>
        <label className="dg-field">
          <span>
            {t(
              `Amount in ${cur}. Zero is possible`,
              `المبلغ بالـ ${cur}، وممكن صفر`,
            )}
          </span>
          <input
            ref={amount}
            dir="ltr"
            inputMode="decimal"
            autoComplete="off"
            value={typed}
            aria-invalid={bad || undefined}
            aria-describedby={`${id}o`}
            onChange={(e) => {
              setTyped(e.target.value.slice(0, 13));
              setGot(false);
            }}
          />
          <small id={`${id}o`} role={bad ? 'alert' : undefined}>
            {bad
              ? t(
                  `Less than the ${money(paid, cur)} they paid. All of it is a refund, in Payments.`,
                  `أقل من ${money(paid, cur)} اللي دفعهم. لو كله هيرجع يبقى استرداد من المدفوعات.`,
                )
              : minor
                ? t(
                    `LIFTER’s share goes down with it, by ${money(shareOf(minor, paid, share), cur)}. Nobody loses points.`,
                    `نصيب LIFTER هينزل معاه بـ ${money(shareOf(minor, paid, share), cur)}. ومحدش هيخسر نقط.`,
                  )
                : t(
                    'Nothing goes back, and LIFTER’s share stays.',
                    'مفيش حاجة هترجع، ونصيب LIFTER زي ما هو.',
                  )}
          </small>
        </label>
        {other && !bad && (
          <label className="dg-field">
            <span>{t('Why another amount?', 'ليه مبلغ تاني؟')}</span>
            <input
              ref={why}
              dir="auto"
              autoComplete="off"
              maxLength={500}
              value={reason}
              required
              aria-invalid={(asked && noWhy) || undefined}
              aria-describedby={`${id}w`}
              onChange={(e) => setReason(e.target.value)}
            />
            <small id={`${id}w`} role={asked && noWhy ? 'alert' : undefined}>
              {t(
                'Needed when it is not the amount above. It stays in the record.',
                'مطلوب لما المبلغ يختلف عن اللي فوق، وبيتحفظ في السجل.',
              )}
            </small>
          </label>
        )}
      </section>
      {later ? (
        <p className="cd-note">
          {t(
            `Nothing changes and nothing goes back until ${date(later, 'long')}. Then it waits for you in Priorities, and is checked again.`,
            `مفيش حاجة هتتغير ولا هترجع لحد ${date(later, 'long')}. وقتها هتستناك في الأولويات وتتراجع تاني.`,
          )}
        </p>
      ) : needsTick && !bad ? (
        <label className="rn-got">
          <input
            ref={tick}
            type="checkbox"
            checked={got}
            aria-invalid={(asked && !got) || undefined}
            aria-describedby={`${id}t`}
            onChange={(e) => setGot(e.target.checked)}
          />
          <span>
            {t(
              `${money(minor, cur)} went back to ${c.name}`,
              `${money(minor, cur)} رجعوا لـ ${c.name}`,
            )}
            <small id={`${id}t`} role={asked && !got ? 'alert' : undefined}>
              {asked && !got
                ? t(
                    'Tick this first: it is recorded only after the money went back.',
                    'علّم هنا الأول: بيتسجل بعد ما الفلوس ترجع بس.',
                  )
                : t(
                    'LIFTER only records it. It sends no money.',
                    'LIFTER بيسجّل بس، ومش بيبعت فلوس.',
                  )}
            </small>
          </span>
        </label>
      ) : null}
      <Act
        label={label}
        busyLabel={t('Saving', 'بنحفظ')}
        disabled={off}
        ready={() => {
          setAsked(true);
          if (bad) amount.current?.focus();
          else if (noWhy) why.current?.focus();
          else if (needsTick && !got) tick.current?.focus();
          else return true;
          return false;
        }}
        close={close}
        go={() =>
          go({ suggested, minor: minor ?? 0, reason: other ? said : '' }, got)
        }
      />
    </>
  );
}

/** What it is and when, in one line. */
export const agreedLine = (
  p: Said,
  { t, date }: Pick<ReturnType<typeof useSay>, 't' | 'date'>,
) =>
  p.on
    ? t(
        `Agreed for ${date(p.on, 'long')}: ${p.name}.`,
        `المتفق عليه ليوم ${date(p.on, 'long')}: ${p.name}.`,
      )
    : t(
        `Agreed for the next renewal: ${p.name}.`,
        `المتفق عليه للتجديد الجاي: ${p.name}.`,
      );
/** How the agreed package stands today. */
export const stateLine = (
  p: Said,
  t: T,
  money: (minor: number, cur: string) => string,
): string => {
  switch (p.state) {
    case 'due':
      return t(
        'The day has come. Nothing has changed yet: confirm it below.',
        'اليوم جه، ولسه مفيش حاجة اتغيرت: أكّد من تحت.',
      );
    case 'blocked':
      return `${p.why ? blockLine(p.why, t) : ''} ${t('So it can’t happen on that day. Cancel it, or leave it for the renewal.', 'فمش هينفع في اليوم ده. الغيه أو سيبه للتجديد.')}`;
    case 'ready':
      return p.on
        ? t(
            `${money(p.give ?? p.suggested ?? 0, p.cur)} goes back then, after you confirm it.`,
            `${money(p.give ?? p.suggested ?? 0, p.cur)} هيرجعوا وقتها، بعد ما تأكّد.`,
          )
        : t(
            `${money(p.minor, p.cur)}, at the price of the day it is recorded.`,
            `${money(p.minor, p.cur)}، وبسعر يوم التسجيل.`,
          );
    case 'price':
      if (p.seen === undefined)
        return t(
          `It costs ${money(p.minor, p.cur)} now, not what it did when it was agreed.`,
          `بقت بـ ${money(p.minor, p.cur)}، مش زي يوم الاتفاق.`,
        );
      return t(
        `It costs ${money(p.minor, p.cur)} now. It was ${money(p.seen, p.cur)} when you chose it.`,
        `بقت بـ ${money(p.minor, p.cur)}، وكانت بـ ${money(p.seen, p.cur)} لما اخترتها.`,
      );
    case 'higher':
      return t(
        'It is not the smaller one any more, so the renewal will not start from it.',
        'مابقتش الأصغر، فالتجديد مش هيبدأ منها.',
      );
    default:
      return t(
        'It is not on sale any more, so the renewal will not start from it.',
        'مابقتش معروضة، فالتجديد مش هيبدأ منها.',
      );
  }
};
