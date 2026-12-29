'use client';

/*
 * Before anything reaches the client: what could go wrong first, then what is different for them, with the plan itself
 * beside it. Sending it is one steady press, and the answer comes in the same window.
 */
import {
  ArrowRightLeft,
  Ban,
  CircleDashed,
  CircleHelp,
  CircleAlert,
  Target,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onTarget } from '../../../../lib/nutrition-lab/balance';
import { foodKey, foodsFromEntries } from '../../../../lib/nutrition-lab/foods';
import { days, type Doc } from '../../../../lib/nutrition-lab/ops';
import { compareDocs } from '../../../../lib/nutrition-lab/review';
import { showKcal } from '../../../../lib/nutrition-lab/totals';
import type { Guard } from '../../../../lib/nutrition-lab/energy';
import type { PublishBlocker } from '../../../../lib/nutrition-lab/types';
import { loadPublishReadiness, loadRevision } from './actions';
import { Changes } from './Changes';
import { guardText, useSolved } from './Calculator';
import { checkedFacts } from './calc';
import { ago, no } from './client-words';
import { count, toArabic } from './commands';
import { Inside, insideOf } from './Inside';
import {
  planSafety,
  publishGate,
  type Safety,
  type SafetyNote,
} from './safety';
import { nameOf, newId, useLab, useLabStore, useT } from './store';
import { alternativeGap, STALE } from './Swap';
import { useArrival, Window } from './ui';

export const HOLD_MS = 900;

/**
 * One button that needs a steady press. By keyboard a held Enter or Space fills it the same way; a screen
 * reader's single click asks once more in the same place, so nobody needs a second button.
 */
export function HoldButton({
  children,
  asking,
  disabled,
  busy,
  about,
  onDone,
}: {
  children: React.ReactNode;
  asking: string;
  /** What should be heard with it: the id of a part of the page. */
  about?: string;
  disabled?: boolean;
  busy?: boolean;
  onDone: () => void;
}) {
  const node = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>(0);
  const [held, setHeld] = useState(false);
  const [armed, setArmed] = useState(false);
  const pressed = useRef(0);
  const stop = () => {
    window.clearTimeout(timer.current);
    setHeld(false);
  };
  const start = () => {
    if (disabled || busy || held) return;
    pressed.current = performance.now();
    setHeld(true);
    timer.current = window.setTimeout(() => {
      setHeld(false);
      setArmed(false);
      onDone();
    }, HOLD_MS);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!armed) return;
    const off = window.setTimeout(() => setArmed(false), 6000);
    return () => window.clearTimeout(off);
  }, [armed]);
  return (
    <button
      ref={node}
      type="button"
      className="nx-btn nx-hold"
      data-kind="primary"
      data-held={held || undefined}
      data-armed={armed || undefined}
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-describedby={about}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start();
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat) start();
      }}
      onKeyUp={(event) => {
        if (event.key === 'Enter' || event.key === ' ') stop();
      }}
      onBlur={stop}
      onClick={(event) => {
        // Assistive technology sends a click with no press before it.
        if (event.detail !== 0 || busy) return;
        if (performance.now() - pressed.current < 2000) return;
        if (armed) {
          setArmed(false);
          onDone();
        } else setArmed(true);
      }}
    >
      <i aria-hidden />
      <span aria-live="polite">{armed ? asking : children}</span>
    </button>
  );
}

const BLOCK: Record<PublishBlocker, [string, string]> = {
  no_subscription: [
    'العميل مالوش اشتراك شغال، فالخطة مش هتوصله. جدد الاشتراك الأول.',
    'The client has no running subscription, so the plan cannot be delivered. Renew it first.',
  ],
  intake_required: [
    'العميل لسه ما سلّمش استمارة البداية.',
    'The client has not submitted the starting form yet.',
  ],
  empty_plan: ['الخطة فاضية.', 'The plan is empty.'],
  client_inactive: ['حساب العميل موقوف.', 'The client account is inactive.'],
  not_permitted: [
    'مش مسموحلك تنشر للعميل ده.',
    'You are not allowed to publish for this client.',
  ],
};

/** Why the client cannot get it, and where that is settled. */
function Why({ blocker }: { blocker: PublishBlocker }) {
  const t = useT();
  const { clientId, workspaceId } = useLabStore().get().init;
  return (
    <span>
      {t(...BLOCK[blocker])}
      {blocker === 'no_subscription' && (
        <>
          {' '}
          <a
            className="nx-link"
            href={`/clients/${clientId}?tab=subscription&workspace=${encodeURIComponent(workspaceId)}`}
          >
            {t('افتح الاشتراك', 'Open the subscription')}
          </a>
        </>
      )}
    </span>
  );
}

type Words = (ar: string, en: string) => string;
const UNCHECKED: Record<Safety['unchecked'][number], [string, string]> = {
  age: ['السن', 'age'],
  size: ['الوزن والطول', 'weight and height'],
  need: ['احتياج اليوم', 'daily need'],
};
/** The calculator's own sentence, and the days it is about when it is not all of them. */
function safetyText({ code, days: at }: SafetyNote, t: Words): string {
  const said =
    code === 'large-deficit'
      ? t(
          'العجز كبير بالنسبة لاحتياج العميل. راجع الهدف.',
          'A large deficit for this client’s daily need. Check the target.',
        )
      : guardText({ code } as Guard, t);
  return at
    ? t(
        `${at.length === 1 ? 'يوم' : 'أيام'} ${at.join('، ')}: ${said}`,
        `Day${at.length === 1 ? '' : 's'} ${at.join(', ')}: ${said}`,
      )
    : said;
}

/** The one thing left to do. It has the keyboard as soon as it is there. */
function Onward({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  const node = useArrival<HTMLButtonElement>();
  return (
    <button
      ref={node}
      type="button"
      className="nx-btn"
      data-kind="primary"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function PublishWindow({ sheet }: { sheet?: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const doc = useLab((s) => s.history.present);
  const day = useLab((s) => s.day);
  const totals = useLab((s) => s.totals);
  const index = useLab((s) => s.index);
  const profile = useLab((s) => s.profile);
  const disliked = useLab((s) => s.context.disliked);
  const revisions = useLab((s) => s.revisions);
  const save = useLab((s) => s.save);
  const calc = useLab((s) => s.calc);
  const solved = useSolved();
  const { clientName } = lab.get().init;
  const close = () => lab.set({ dialog: null });
  const [blockers, setBlockers] = useState<PublishBlocker[] | null | undefined>(
    undefined,
  );
  const [before, setBefore] = useState<Doc | null | undefined>(undefined);
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>(
    'idle',
  );
  const [problem, setProblem] = useState('');
  const key = useRef('');

  useEffect(() => {
    let live = true;
    void (async () => {
      await lab.flush();
      const { planId, init, revisions: rows } = lab.get();
      if (!planId) return live && setBlockers(['empty_plan']);
      const [ready, last] = await Promise.all([
        loadPublishReadiness(planId).catch(() => null),
        rows[0]?.id
          ? loadRevision(init.workspaceId, planId, rows[0].id).catch(() => null)
          : Promise.resolve(null),
        /* What the client answered decides what is said below, so it is waited for, but not for ever. */
        Promise.race([
          lab.readProfile(),
          new Promise<void>((done) => window.setTimeout(done, 4000)),
        ]),
      ]);
      if (!live) return;
      setBlockers(ready?.status === 'ok' ? ready.blockers : null);
      if (last) lab.learn(foodsFromEntries(last.entries));
      setBefore(last?.doc ?? null);
    })();
    return () => {
      live = false;
    };
  }, [lab]);

  const changes = useMemo(
    () => (before ? compareDocs(before, doc) : []),
    [before, doc],
  );
  const plan = useMemo(() => insideOf(doc, index), [doc, index]);
  /* What it is worth stopping at, the most serious first. */
  const { look, foods } = useMemo(() => {
    const list = days(doc);
    const foods = list.flatMap((entry) =>
      entry.meals.flatMap((meal) => meal.items),
    );
    const look: { icon: LucideIcon; grave?: boolean; text: string }[] = [];
    const allergy = profile?.allergies?.value;
    if (!no(allergy)) {
      const said = /^(yes|نعم|اه|آه)$/i.test(allergy!) ? '' : `: ${allergy}`;
      look.push({
        icon: TriangleAlert,
        grave: true,
        text: t(
          `عنده حساسية${said}. راجع المكونات بنفسك.`,
          `Has an allergy${said}. Check the ingredients yourself.`,
        ),
      });
    }
    if (totals.missing.size)
      look.push({
        icon: CircleHelp,
        grave: true,
        text: t(
          'فيه أكل مش متاح ومش محسوب في الإجمالي.',
          'Some foods are unavailable and not counted.',
        ),
      });
    const unwanted = [
      ...new Set(
        foods
          .filter((item) => disliked?.has(item.foodId))
          .map((item) =>
            nameOf(
              index.byKey.get(foodKey(item.foodId, item.foodVersion))?.names,
              locale,
            ),
          ),
      ),
    ];
    if (unwanted.length)
      look.push({
        icon: Ban,
        text: t(
          `أكل مابيحبوش: ${unwanted.join('، ')}`,
          `Foods they dislike: ${unwanted.join(', ')}`,
        ),
      });
    const vacant = list.flatMap((entry) =>
      entry.meals.filter((meal) => !meal.items.length),
    );
    if (vacant.length)
      look.push({
        icon: CircleDashed,
        text: t(
          `وجبات لسه فاضية: ${vacant.map((meal) => nameOf(meal.name, locale)).join('، ')}`,
          `Empty meals: ${vacant.map((meal) => nameOf(meal.name, locale)).join(', ')}`,
        ),
      });
    const off: { at: number; text: string }[] = [];
    for (const [at, entry] of list.entries()) {
      const target = Number(entry.targets?.kcal ?? 0);
      const now = totals.days[entry.index]?.all.kcal ?? 0;
      if (target > 0 && now > 0 && !onTarget('kcal', now, target)) {
        const name = entry.name ? `${nameOf(entry.name, locale)}: ` : '';
        off.push({
          at: at + 1,
          text: t(
            `${name}${showKcal(now)} سعرة والهدف ${showKcal(target)}`,
            `${name}${showKcal(now)} kcal, and the target is ${showKcal(target)}`,
          ),
        });
      }
    }
    /* Two are said in full. More would bury everything else, so they are said as one. */
    if (off.length > 2)
      look.push({
        icon: Target,
        text:
          off.length === list.length
            ? t('كل الأيام بعيدة عن هدفها', 'Every day is away from its target')
            : t(
                `أيام ${off.map((day) => day.at).join('، ')} بعيدة عن هدفها`,
                `Days ${off.map((day) => day.at).join(', ')} are away from their target`,
              ),
      });
    else for (const { text } of off) look.push({ icon: Target, text });
    const stale = foods.filter((item) =>
      item.alternatives.some((alt) => {
        const gap = alternativeGap(item, alt, index.byKey);
        return gap !== null && Math.abs(gap.off) > STALE;
      }),
    ).length;
    if (stale)
      look.push({
        icon: ArrowRightLeft,
        text: t(
          stale === 1
            ? 'أكلة بديلها مابقاش يساويها'
            : `${count(stale)} بدايلها مابقتش تساويها`,
          `${stale} food${stale > 1 ? 's have' : ' has'} an alternative that no longer matches`,
        ),
      });
    return { look, foods };
  }, [doc, totals, index, profile, disliked, locale, t]);

  const safety = useMemo(
    () => planSafety(days(doc), totals, solved),
    [doc, totals, solved],
  );
  const { notes, unchecked } = safety;
  const gate = publishGate(safety, profile ?? null, totals.missing.size > 0);
  /* The yes is for exactly what was read. Something new asks again. */
  const asks = gate.asks.join();
  const [agreedTo, setAgreedTo] = useState('');
  const agreed = agreedTo === asks;
  /* Before the answers are here nothing is known to be missing. Without a form there is nothing to compare with, and that
     is said as what stands in the way. */
  const gaps =
    blockers === undefined || blockers?.includes('intake_required')
      ? []
      : unchecked;
  const safe = !notes.length && !gaps.length;

  const published = before !== undefined && lab.isPublished();
  const barred = Boolean(blockers?.length) || !foods.length;
  const stopped = gate.stops.length > 0;
  const blocked = barred || stopped;
  /* The answers decide what there is to agree to, so nothing is asked before they are here. */
  const asking =
    blockers !== undefined && !blocked && !published && gate.asks.length > 0;
  const live = revisions[0];
  const alone = !live && !look.length && safe;
  const publish = async () => {
    if (state === 'busy' || state === 'done') return;
    if (!key.current) key.current = newId();
    setState('busy');
    const result = await lab.publish(key.current, {
      facts: checkedFacts(calc, solved),
      agreed: gate.asks,
    });
    if (result === 'ok') {
      setState('done');
      return;
    }
    if (result !== 'unavailable') key.current = '';
    setProblem(
      result === 'publish_blocked'
        ? t(
            'العميل مالوش اشتراك يستلم عليه الخطة.',
            'The client has no subscription to receive the plan.',
          )
        : result === 'unsaved'
          ? t(
              'آخر تعديل لسه ما اتحفظش. جرّب تاني بعد ثواني.',
              'Your last edit is not saved yet. Try again in a few seconds.',
            )
          : result === 'stale_version'
            ? t(
                'الخطة اتعدلت من مكان تاني. اقفل وافتح المراجعة تاني.',
                'The plan changed elsewhere. Close and review again.',
              )
            : result === 'safety_blocked' ||
                result === 'safety_not_acknowledged'
              ? t(
                  'تنبيهات السلامة اتغيرت. اقفل وافتح المراجعة تاني.',
                  'The safety warnings changed. Close and review again.',
                )
              : result === 'unavailable'
                ? t(
                    'الرد ما وصلش، فمش معروف الخطة اتنشرت ولا لأ. جرّب تاني، ومش هتتنشر مرتين.',
                    'No answer came back, so it is not known whether the plan went out. Try again. It will not go out twice.',
                  )
                : t(
                    'النشر ما كملش. جرّب تاني.',
                    'Publishing did not finish. Try again.',
                  ),
    );
    setState('failed');
  };
  const done = state === 'done';
  return (
    <Window
      sheet={sheet}
      wide={!alone}
      stage={done ? 'done' : 'review'}
      fits={`${before === undefined}:${blockers === undefined}`}
      title={
        done
          ? t('وصلت للعميل', 'Delivered')
          : t(
              `راجع قبل ما تبعت ${toArabic(clientName)}`,
              `Review for ${clientName}`,
            )
      }
      description={
        done
          ? undefined
          : live
            ? t(
                `عند العميل نسخة ${live.number}، ${ago(live.at, t, locale)}`,
                `The client has version ${live.number}, ${ago(live.at, t, locale)}`,
              )
            : t('أول خطة توصل للعميل', 'The first plan this client gets')
      }
      onClose={close}
      footer={
        done ? undefined : (
          <>
            <span
              className="nx-quiet"
              data-refused={state === 'failed' || undefined}
              role="status"
            >
              {state === 'failed' && (
                <TriangleAlert size={16} strokeWidth={2.2} aria-hidden />
              )}
              {state === 'failed'
                ? problem
                : published
                  ? t(
                      'العميل عنده نفس النسخة دي بالظبط.',
                      'The client already has exactly this version.',
                    )
                  : stopped && !barred
                    ? t(
                        'فيه تنبيه خطير موقف النشر.',
                        'A critical warning stops publishing.',
                      )
                    : blocked
                      ? ''
                      : asking && !agreed
                        ? t(
                            'علّم إنك راجعت التنبيهات الأول.',
                            'First confirm that you reviewed the warnings.',
                          )
                        : t(
                            'اضغط مطوّل لحد ما يكمل.',
                            'Press and hold until it fills.',
                          )}
            </span>
            <HoldButton
              asking={t('اضغط تاني لتأكيد النشر', 'Press again to confirm')}
              about={safe ? undefined : 'nx-safety'}
              busy={state === 'busy'}
              disabled={
                blocked ||
                (asking && !agreed) ||
                published ||
                blockers === undefined ||
                save === 'conflict'
              }
              onDone={() => void publish()}
            >
              {state === 'busy'
                ? t('بتتنشر…', 'Publishing…')
                : revisions.length
                  ? t('انشر التعديلات', 'Publish changes')
                  : t('انشر الخطة', 'Publish plan')}
            </HoldButton>
          </>
        )
      }
    >
      {done ? (
        <div className="nx-done">
          <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden>
            <circle cx="32" cy="32" r="29" />
            <path d="M20 33l8.5 8.5L45 25" />
          </svg>
          <p role="status">
            <bdi>{clientName}</bdi>{' '}
            {t(
              `معاه دلوقتي نسخة ${live?.number ?? ''}.`,
              `now has version ${live?.number ?? ''}.`,
            )}
          </p>
          <Onward onClick={close}>{t('كمّل', 'Continue')}</Onward>
        </div>
      ) : (
        <div className="nx-review" data-alone={alone || undefined}>
          {!alone && (
            <div>
              {blockers?.map((blocker) => (
                <p
                  key={blocker}
                  className="nx-guard"
                  data-level="stop"
                  role="alert"
                >
                  <TriangleAlert size={16} aria-hidden />
                  <Why blocker={blocker} />
                </p>
              ))}
              {blockers === null && (
                <p className="nx-guard" data-level="info">
                  <CircleHelp size={16} aria-hidden />
                  <span>
                    {t(
                      'معرفناش نتأكد إن العميل جاهز يستلم. لو فيه مانع هنقولك وقت النشر.',
                      'Could not check if the client can receive it. You will be told when publishing.',
                    )}
                  </span>
                </p>
              )}
              {!safe && (
                <section id="nx-safety">
                  <h3>{t('سلامة العميل', 'Client safety')}</h3>
                  <p className="nx-quiet">
                    {t(
                      'ده حساب تلقائي، مش رأي دكتور.',
                      'Worked out automatically. It is not medical advice.',
                    )}
                  </p>
                  <ul className="nx-diff" data-of="safety">
                    {notes.map((note) => (
                      <li
                        key={note.code}
                        data-code={note.code}
                        data-tone={note.level === 'stop' ? 'less' : 'care'}
                      >
                        {note.level === 'stop' ? (
                          <TriangleAlert
                            size={14}
                            strokeWidth={2.4}
                            aria-hidden
                          />
                        ) : (
                          <CircleAlert
                            size={14}
                            strokeWidth={2.4}
                            aria-hidden
                          />
                        )}
                        <span>
                          {note.level === 'stop' && (
                            <span className="sr-only">
                              {t('بيوقف النشر: ', 'Stops publishing: ')}
                            </span>
                          )}
                          {safetyText(note, t)}
                        </span>
                      </li>
                    ))}
                    {gaps.length > 0 && (
                      <li data-code="unchecked">
                        <CircleHelp size={14} strokeWidth={2.4} aria-hidden />
                        <span>
                          {t(
                            `بيانات ناقصة، فمش كل حاجة اتراجعت: ${gaps.map((gap) => UNCHECKED[gap][0]).join('، ')}.`,
                            `Not everything could be checked. Missing: ${gaps.map((gap) => UNCHECKED[gap][1]).join(', ')}.`,
                          )}
                        </span>
                      </li>
                    )}
                  </ul>
                </section>
              )}
              {look.length > 0 && (
                <section>
                  <h3>{t('خد بالك من', 'Worth a look')}</h3>
                  <ul className="nx-diff" data-of="look">
                    {look.map(({ icon: Icon, grave, text }) => (
                      <li key={text} data-tone={grave ? 'less' : 'care'}>
                        <Icon size={14} strokeWidth={2.4} aria-hidden />
                        <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {stopped && (
                <p className="nx-guard" data-level="stop">
                  <TriangleAlert size={16} aria-hidden />
                  <span>
                    {gate.stops.every((code) => code === 'below-800')
                      ? t(
                          'الخطة مش هتتبعت طول ما فيه يوم تحت 800 سعرة. زوّد أكل اليوم ده.',
                          'The plan cannot be sent while a day is under 800 kcal. Add food to that day.',
                        )
                      : t(
                          'الخطة مش هتتبعت طول ما فيه تنبيه خطير. عدّل الخطة، أو صحّح بيانات العميل في الحاسبة لو غلط.',
                          'The plan cannot be sent while a critical warning is there. Change the plan, or correct the client’s details in the calculator if they are wrong.',
                        )}
                  </span>
                </p>
              )}
              {asking && (
                <label className="nx-agree">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(event) =>
                      setAgreedTo(event.target.checked ? asks : '')
                    }
                  />
                  <span>
                    {t(
                      'راجعت التنبيهات اللي فوق، وعايز أنشر الخطة.',
                      'I reviewed the warnings above and want to publish.',
                    )}
                  </span>
                </label>
              )}
              {live && (
                <section>
                  <h3>
                    {t('اللي هيتغير عند العميل', 'What changes for them')}
                  </h3>
                  {before === undefined ? (
                    <div className="nx-wait" data-lines="" aria-busy="true">
                      <i /> <i /> <i />
                    </div>
                  ) : before === null ? (
                    <p className="nx-quiet">
                      {t(
                        'معرفناش نقارن بآخر نسخة.',
                        'Could not compare with the last version.',
                      )}
                    </p>
                  ) : changes.length ? (
                    <Changes changes={changes} take={9} />
                  ) : (
                    <p className="nx-quiet">
                      {t('ولا حاجة، نفس النسخة.', 'Nothing. It is the same.')}
                    </p>
                  )}
                </section>
              )}
            </div>
          )}
          <aside>
            <Inside id="publish" list={plan} start={day} />
            {alone &&
              blockers?.map((blocker) => (
                <p
                  key={blocker}
                  className="nx-guard"
                  data-level="stop"
                  role="alert"
                >
                  <TriangleAlert size={16} aria-hidden />
                  <Why blocker={blocker} />
                </p>
              ))}
          </aside>
        </div>
      )}
    </Window>
  );
}
