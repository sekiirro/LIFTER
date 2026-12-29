'use client';

/* The page before it reaches the client: only what changed, old beside new, each one can be put back. */
import { ArrowLeft, ArrowRight, TriangleAlert, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  countChanges,
  putBack,
  type DayChange,
  type ItemChange,
  type What,
} from '../../lib/workout-lab/diff';
import {
  rirOf,
  warmups,
  working,
  type Item,
} from '../../lib/workout-lab/types';
import { dayName } from './actions';
import { changesOf, wholeChanges } from './changed';
import { GateList, gates } from './Header';
import { Marks } from './Marks';
import { capture } from './motion';
import { exercise, useLab, useLabStore, type Lab } from './store';
import {
  changes,
  days as daysText,
  exercises,
  newDays,
  rangeText,
  restText,
  rirText,
  sets,
} from './words';

const NAME: Record<What, [string, string]> = {
  ex: ['', ''],
  sets: ['مجموعات', 'sets'],
  warm: ['إحماء', 'warm-up'],
  reps: ['عدّات', 'reps'],
  rir: ['RIR', 'RIR'],
  rest: ['راحة', 'rest'],
  note: ['ملحوظة', 'note'],
  alts: ['بدايل', 'alternatives'],
  load: ['أوزان', 'weights'],
  tempo: ['تمبو', 'tempo'],
  technique: ['طريقة آخر مجموعة', 'last-set technique'],
  side: ['الجنبين', 'sides'],
  group: ['سوبرسيت', 'superset'],
  day: ['', ''],
};
function value(lab: Lab, i: Item, w: What): string {
  const none = lab.t('من غير', 'none');
  if (w === 'sets') return String(working(i));
  if (w === 'warm') return String(warmups(i));
  if (w === 'reps')
    return i.seconds
      ? `${rangeText(i.seconds)} ${lab.t('ث', 's')}`
      : rangeText(i.reps) || none;
  if (w === 'side')
    return (i.perSide ?? exercise(i.ex).perSide)
      ? lab.t('كل جنب لوحده', 'each side')
      : lab.t('الاتنين مع بعض', 'both together');
  if (w === 'rir') return rirText(rirOf(i)) || none;
  if (w === 'rest') return i.rest === null ? none : restText(i.rest);
  if (w === 'tempo') return i.tempo?.join('-') ?? none;
  if (w === 'alts')
    return i.alts.map((a) => lab.nameOf(a)).join(lab.t('، ', ', ')) || none;
  if (w === 'load') {
    const l = i.sets.filter((s) => s.kind === 'working').at(-1)?.load;
    return !l || l.mode === 'bodyweight' ? none : `${l.value} ${l.unit}`;
  }
  if (w === 'technique')
    return i.technique
      ? i.technique.kind === 'drop'
        ? lab.t('دروب سيت', 'drop set')
        : lab.t('ريست بوز', 'rest-pause')
      : none;
  if (w === 'group')
    return i.group
      ? lab.t('مع اللي جنبه', 'with its neighbour')
      : lab.t('لوحده', 'on its own');
  return '';
}
function Line({
  c,
  day,
  beside,
}: {
  c: ItemChange;
  day: DayChange;
  /** Two versions beside each other, neither of them older: said by whose it is, and nothing to put back. */
  beside?: boolean;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const item = c.kind === 'removed' ? c.was : c.now;
  const what =
    c.kind === 'changed'
      ? c.what.filter((w) => w !== 'ex' && w !== 'day' && w !== 'note')
      : [];
  const back = () => {
    capture();
    const base = lab.get().versions[0]?.program;
    if (base)
      lab.edit((p) => putBack(base, p, c, day.id), { label: 'put-back' });
  };
  const from =
    c.kind === 'changed' && c.fromDay && !beside
      ? lab.get().versions[0]?.program.days.find((d) => d.id === c.fromDay)
      : null;
  return (
    <li data-kind={c.kind} data-fly={`r:${c.id}`} data-fly-new="">
      <div>
        <p>
          {c.kind === 'changed' && c.what.includes('ex') && (
            <>
              <del dir="auto">{exercise(c.was.ex)[locale]}</del> <Arrow />{' '}
            </>
          )}
          <b dir="auto">{exercise(item.ex)[locale]}</b>
          {c.kind === 'added' && (
            <small>
              {beside
                ? t('في الأحدث بس', 'only in the newest')
                : t('جديد', 'new')}
            </small>
          )}
          {c.kind === 'removed' && (
            <small>
              {beside ? t('عندك بس', 'only in yours') : t('اتشال', 'removed')}
            </small>
          )}
          {beside && c.kind === 'changed' && c.fromDay && (
            <small>{t('في يوم تاني', 'on another day')}</small>
          )}
          {from && (
            <small>
              {t(
                `جه من ${dayName(lab, from)}`,
                `came from ${from.title || t('يوم تاني', 'another day')}`,
              )}
            </small>
          )}
        </p>
        {c.kind !== 'changed' && (
          <p className="ec-rev-n">
            <Marks work={working(item)} size="line" />
            <span>
              {sets(working(item), locale)}
              {item.reps || item.seconds
                ? t(
                    ` × ${rangeText(item.seconds ?? item.reps)}`,
                    ` × ${rangeText(item.seconds ?? item.reps)}`,
                  )
                : ''}
              {item.rest !== null
                ? t(
                    `، راحة ${restText(item.rest)}`,
                    `, rest ${restText(item.rest)}`,
                  )
                : ''}
            </span>
          </p>
        )}
        {what.map((w) => (
          <p key={w} className="ec-rev-n">
            <small>{NAME[w][locale === 'ar' ? 0 : 1]}</small>
            {w === 'sets' && c.kind === 'changed' ? (
              <Marks work={working(c.now)} was={working(c.was)} size="line" />
            ) : null}
            <del dir="auto">{value(lab, (c as { was: Item }).was, w)}</del>
            <Arrow />
            <ins dir="auto">{value(lab, item, w)}</ins>
          </p>
        ))}
        {c.kind === 'changed' && c.what.includes('note') && (
          <p className="ec-rev-note">
            {c.was.note && <del dir="auto">{c.was.note}</del>}
            <ins dir="auto">
              {c.now.note ||
                (beside
                  ? t('من غير ملحوظة في الأحدث', 'No note in the newest')
                  : t('الملحوظة اتشالت', 'Note removed'))}
            </ins>
          </p>
        )}
      </div>
      {!beside && lab.get().versions.length > 0 && (
        <button type="button" onClick={back}>
          <Undo2 size={15} className="ec-turn" aria-hidden />
          {t('رجّعه', 'Put back')}
          <span className="sr-only">: {exercise(item.ex)[locale]}</span>
        </button>
      )}
    </li>
  );
}
/** What differs, day by day. */
export function Days({
  list,
  beside,
}: {
  list: readonly DayChange[];
  beside?: boolean;
}) {
  const lab = useLabStore();
  const t = lab.t;
  return (
    <>
      {list.map((d) => (
        <li key={d.id} data-kind={d.kind}>
          <h3>
            <span dir="auto">
              {d.now ? dayName(lab, d.now) : d.was!.title || t('يوم', 'Day')}
            </span>
            {d.kind === 'added' && (
              <small>
                {beside
                  ? t('في الأحدث بس', 'only in the newest')
                  : t('يوم جديد', 'new day')}
              </small>
            )}
            {d.kind === 'removed' && (
              <small>
                {beside
                  ? t('عندك بس', 'only in yours')
                  : t('اليوم اتشال', 'day removed')}
              </small>
            )}
            {d.own.includes('title') && d.was && (
              <small>
                {beside ? t('عندك', 'yours is') : t('كان', 'was')}{' '}
                <del dir="auto">
                  {d.was.title || t('من غير اسم', 'untitled')}
                </del>
              </small>
            )}
            {d.own.includes('kind') && (
              <small>
                {d.now?.kind === 'rest'
                  ? beside
                    ? t('راحة في الأحدث', 'rest in the newest')
                    : t('بقى راحة', 'now rest')
                  : beside
                    ? t('تمرين في الأحدث', 'training in the newest')
                    : t('بقى يوم تمرين', 'now a training day')}
              </small>
            )}
            {(d.reordered || d.own.includes('order')) && (
              <small>
                {d.reordered
                  ? beside
                    ? t('ترتيب تاني', 'another order')
                    : t('الترتيب اتغيّر', 'new order')
                  : beside
                    ? t('مكان تاني', 'another place')
                    : t('اليوم اتنقل', 'day moved')}
              </small>
            )}
          </h3>
          {d.items.length > 0 && (
            <ul>
              {d.items.map((c) => (
                <Line key={`${c.kind}${c.id}`} c={c} day={d} beside={beside} />
              ))}
            </ul>
          )}
        </li>
      ))}
    </>
  );
}
function Arrow() {
  const { locale } = useLabStore().get();
  return locale === 'ar' ? (
    <ArrowLeft size={13} aria-hidden />
  ) : (
    <ArrowRight size={13} aria-hidden />
  );
}

export function Review() {
  const lab = useLabStore();
  const t = lab.t;
  const { locale, client } = lab.get();
  const program = useLab((s) => s.program),
    versions = useLab((s) => s.versions),
    publishing = useLab((s) => s.publishing);
  const list = useMemo(() => changesOf(program, versions), [program, versions]);
  const name = useLab((s) => s.name),
    whole = wholeChanges(name, program, versions);
  const n = countChanges(list) + whole.length;
  const fresh = list.filter((d) => d.kind === 'added').length;
  const live = versions[0]?.v ?? 0;
  const all = gates(lab),
    hard = all.filter((g) => g.hard);
  const close = () => {
    capture();
    lab.set({ review: false, publishing: 'no' });
  };
  const go = () => {
    if (hard.length || publishing === 'busy') return;
    setWhy(null);
    lab.set({ publishing: 'busy' });
    void lab
      .publish()
      .catch(() => ({ why: 'failed' as const }))
      .then((r) => {
        if ('why' in r) {
          lab.set({ publishing: 'no' });
          return setWhy(r.why);
        }
        capture();
        lab.set({ review: false });
        lab.say(
          t(
            `النسخة ${r.v} بقت عند ${client.first.ar}`,
            `${client.first.en} has version ${r.v}`,
          ),
        );
      });
  };
  /* The server has the last word. Why it said no is told here, and the page can be sent again. */
  const [why, setWhy] = useState<keyof typeof NO | null>(null);
  const NO = {
    intake: t(
      `${client.first.ar} لسه مبعتش استمارته، ومن غيرها الخطة مبتتنشرش`,
      `${client.first.en} has not sent the intake form yet. The plan waits for it`,
    ),
    subscription: t(
      `مفيش اشتراك شغال لـ ${client.first.ar}`,
      `${client.first.en} has no running subscription`,
    ),
    seats: t(
      'مفيش مكان فاضي لعميل شغال في الباقة. الخطة لسه مسودة',
      'No free client seat is left in the package. The plan stays a draft',
    ),
    permission: t(
      'النشر مش متاح للعميل ده دلوقتي. راجع اشتراكه وصلاحيتك',
      'Publishing is not possible for this client now. Check their subscription and your permission',
    ),
    no_days: t(
      'الخطة لسه من غير أيام تمرين، فما اتنشرتش',
      'The plan has no training days yet, so it was not published',
    ),
    empty_day: t(
      'فيه يوم تمرين من غير تمارين، فالخطة ما اتنشرتش. ضيفله تمرين أو خليه يوم راحة',
      'A training day has no exercises, so the plan was not published. Add one or make it a rest day',
    ),
    stale: t(
      'الخطة اتعدلت من مكان تاني، فما اتنشرتش',
      'The plan was changed somewhere else, so it was not published',
    ),
    lost: t(
      'الرد ما وصلش، فمش معروف الخطة اتنشرت ولا لأ. دوس تاني، ومش هتتنشر مرتين',
      'No answer came back, so it is not known whether the plan went out. Press again. It will not go out twice',
    ),
    failed: t(
      'الخطة ما اتنشرتش. اللي كتبته محفوظ هنا، جرّب تاني',
      'The plan was not published. What you wrote is still here. Try again',
    ),
  };
  const sessions = program.days.filter((d) => d.kind === 'session');
  return (
    <section
      className="ec-page ec-review"
      aria-label={t('مراجعة قبل النشر', 'Review before publishing')}
      data-busy={publishing === 'busy' ? '' : undefined}
    >
      <header className="ec-head">
        <h2>
          {live
            ? t(
                `اللي هيتغيّر عند ${client.first.ar}`,
                `What changes for ${client.first.en}`,
              )
            : t(
                `أول خطة لـ ${client.first.ar}`,
                `${client.first.en}'s first plan`,
              )}
        </h2>
        <p>
          {live
            ? /* A new day counts once, however much is in it, so it is named as what it is. */
              [
                fresh && newDays(fresh, locale),
                n - fresh && changes(n - fresh, locale),
              ]
                .filter(Boolean)
                .join(t(' و', ', '))
            : `${daysText(sessions.length, locale)}${t('، ', ', ')}${exercises(
                sessions.reduce((a, d) => a + d.items.length, 0),
                locale,
              )}`}
        </p>
      </header>
      <div className="ec-scroll" data-scroll="">
        {live ? (
          <ol className="ec-rev">
            {whole.length > 0 && (
              <li data-kind="whole">
                <h3>{t('الخطة كلها', 'The whole plan')}</h3>
                <ul>
                  {whole.map((w) => (
                    <li key={w.what}>
                      <div>
                        <p
                          className={
                            w.what === 'note' ? 'ec-rev-note' : undefined
                          }
                        >
                          <small>
                            {w.what === 'name'
                              ? t('الاسم', 'name')
                              : t('ملحوظة', 'note')}
                          </small>{' '}
                          {w.was && (
                            <>
                              <del dir="auto">{w.was}</del> <Arrow />{' '}
                            </>
                          )}
                          <ins dir="auto">
                            {w.now ||
                              (w.what === 'name'
                                ? t('من غير اسم', 'untitled')
                                : t('الملحوظة اتشالت', 'Note removed'))}
                          </ins>
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            )}
            <Days list={list} />
            {!n && (
              <li>
                <p className="ec-side-say">
                  {t('مفيش حاجة اتغيرت.', 'Nothing changed.')}
                </p>
              </li>
            )}
          </ol>
        ) : (
          <ol className="ec-rev ec-rev-first">
            {sessions.map((d) => (
              <li key={d.id}>
                <h3 dir="auto">{dayName(lab, d)}</h3>
                <ul>
                  {d.items.map((i) => (
                    <li key={i.id}>
                      <p>
                        <b dir="auto">{exercise(i.ex)[locale]}</b>
                      </p>
                      <p className="ec-rev-n">
                        <Marks work={working(i)} size="line" />
                        <span dir="ltr">
                          {working(i)} × {rangeText(i.seconds ?? i.reps) || '–'}
                        </span>
                      </p>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>
      <footer className="ec-rev-end">
        {why && (
          <p className="ec-refused" role="alert">
            <TriangleAlert size={17} aria-hidden />
            {NO[why]}
          </p>
        )}
        {all.length > 0 && (
          <div className="ec-gates">
            <GateList list={all} />
          </div>
        )}
        <p>
          {t(
            'النسخة الجديدة هي اللي هتبان عنده، والقديمة بتفضل محفوظة.',
            'This becomes the version the client sees. The earlier one stays saved.',
          )}
        </p>
        <button type="button" className="ec-text" onClick={close}>
          {t('ارجع للخطة', 'Back to the plan')}
        </button>
        <button
          type="button"
          className="ec-publish"
          disabled={hard.length > 0 || (!n && live > 0)}
          data-key="Ctrl ↵"
          data-busy={publishing === 'busy' ? '' : undefined}
          onClick={go}
        >
          {publishing === 'busy'
            ? t('بيتنشر', 'Publishing')
            : t(`انشر النسخة ${live + 1}`, `Publish version ${live + 1}`)}
        </button>
      </footer>
    </section>
  );
}
