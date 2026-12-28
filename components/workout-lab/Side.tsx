'use client';

/* Where another plan is read while this one stays in sight. Every plan is drawn as the week it is; a press brings one
   exercise, one day, or all of it. It takes the third panel's place and gives it back. */
import { ArrowLeft, ArrowRight, Check, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { countChanges, diffPrograms } from '../../lib/workout-lab/diff';
import { addDay, addItems, copyDay, copyItem } from '../../lib/workout-lab/ops';
import {
  working,
  type Day,
  type Id,
  type Program,
} from '../../lib/workout-lab/types';
import { dayName } from './actions';
import { sourcesOf, type Source } from './client';
import { DayMarks, Marks } from './Marks';
import { capture } from './motion';
import { earlier } from './Session';
import { exercise, useLab, useLabStore } from './store';
import { Icon } from './ui';
import { whose } from './whose';
import { changes, rangeText } from './words';

/** A plan as its week: one column a day, one short line of marks for each exercise. */
export function Shape({ program }: { program: Program }) {
  return (
    <span className="ec-shape" aria-hidden>
      {program.days.slice(0, 7).map((d) => (
        <i key={d.id} data-rest={d.kind === 'rest' ? '' : undefined}>
          <DayMarks
            sets={d.items.reduce((a, x) => a + working(x), 0)}
            per={4}
            w={1.5}
            h={5}
            gap={1.25}
            lines={6}
          />
        </i>
      ))}
    </span>
  );
}

function Days({
  program,
  onItem,
  onDay,
  came,
}: {
  program: Program;
  onItem?: (id: Id) => void;
  onDay?: (day: Day) => void;
  came: ReadonlySet<Id>;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  return (
    <ol className="ec-from-days">
      {program.days.map((d, i) => {
        const before = earlier(d.items);
        return (
          <li key={d.id} data-kind={d.kind}>
            <h4>
              <i dir="ltr">{i + 1}</i>
              <span dir="auto">
                {d.title ||
                  (d.kind === 'rest'
                    ? t('راحة', 'Rest')
                    : t(`يوم ${i + 1}`, `Day ${i + 1}`))}
              </span>
              {onDay && d.items.length > 0 && (
                <button type="button" onClick={() => onDay(d)}>
                  {came.has(d.id) ? (
                    <Check size={14} aria-hidden />
                  ) : (
                    <Plus size={14} aria-hidden />
                  )}
                  {t('اليوم كله', 'Whole day')}
                </button>
              )}
            </h4>
            {d.items.length > 0 && (
              <ul>
                {d.items.map((x, k) => {
                  const inner = (
                    <>
                      <span dir="auto">{exercise(x.ex)[locale]}</span>
                      <Marks
                        work={working(x)}
                        before={before[k]!}
                        size="line"
                      />
                      <small dir="ltr">{rangeText(x.seconds ?? x.reps)}</small>
                      {onItem && (
                        <i>
                          {came.has(x.id) ? (
                            <Check size={14} aria-hidden />
                          ) : (
                            <Plus size={14} aria-hidden />
                          )}
                        </i>
                      )}
                    </>
                  );
                  return (
                    <li key={x.id}>
                      {onItem ? (
                        <button
                          type="button"
                          data-came={came.has(x.id) ? '' : undefined}
                          onClick={() => onItem(x.id)}
                        >
                          <span className="sr-only">{t('ضيف ', 'Add ')}</span>
                          {inner}
                        </button>
                      ) : (
                        <p>{inner}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function Bring({ onClose }: { onClose: () => void }) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale, client, template } = lab.get();
  const own = whose(lab);
  const from = useLab((s) =>
    s.side?.kind === 'bring' ? s.side.from : undefined,
  );
  const day = useLab(
    (s) => s.program.days.find((d) => d.id === s.dayId) ?? null,
  );
  const empty = useLab((s) => !s.program.days.length);
  const shelf = useLab((s) => s.shelf),
    more = useLab((s) => s.more);
  /* They come from outside the store, so what says that they arrived is read with them. */
  const outside = useMemo(
    () => (more === 'coming' ? [] : sourcesOf(locale)),
    [locale, more],
  );
  const list = useMemo(
    () => [
      ...shelf.map((p): Source => ({
        id: p.id,
        kind: template ? 'template' : 'mine',
        name: {
          ar: p.name || 'خطة من غير اسم',
          en: p.name || 'Untitled plan',
        },
        whose: template
          ? { ar: 'قالب المساحة', en: 'Workspace template' }
          : {
              ar: `خطة ${client.first.ar}`,
              en: `${client.first.en}'s plan`,
            },
        when: p.when,
        program: p.program,
        named: Boolean(p.name),
      })),
      /* The workspace's templates are on the shelf already when one of them is open. */
      ...outside.filter(
        (s) => s.kind !== 'mine' && !(template && s.kind === 'template'),
      ),
    ],
    [shelf, client, outside, template],
  );
  useEffect(() => {
    lab.live()?.more();
  }, [lab]);
  const [came, setCame] = useState<ReadonlySet<Id>>(new Set());
  const [text, setText] = useState('');
  const source = list.find((s) => s.id === from);
  const Back = locale === 'ar' ? ArrowRight : ArrowLeft;
  const into = day?.kind === 'session' ? day : null;
  const mark = (id: Id) => setCame((c) => new Set([...c, id]));
  const item = (id: Id) => {
    const x = source!.program.days
      .flatMap((d) => d.items)
      .find((i) => i.id === id)!;
    if (!into)
      return lab.say(t('افتح يوم تمرين الأول', 'Open a training day first'));
    capture();
    const copy = copyItem(x);
    delete copy.group;
    lab.edit((p) => addItems(p, into.id, [copy]), { label: 'bring' });
    mark(id);
  };
  const whole = (d: Day) => {
    capture();
    const copy = copyDay(d);
    const here = into && !into.items.length ? into : null;
    lab.edit(
      (p) =>
        here
          ? {
              ...p,
              days: p.days.map((x) =>
                x.id === here.id
                  ? { ...copy, id: here.id, title: here.title || copy.title }
                  : x,
              ),
            }
          : addDay(p, copy),
      {
        label: 'bring',
        ...(here ? {} : { dayId: copy.id }),
        say: t(`جه ${d.title || 'اليوم'}`, `Brought ${d.title || 'the day'}`),
      },
    );
    mark(d.id);
  };
  const all = (s: Source) => {
    capture();
    const days = s.program.days.map((d) => copyDay(d));
    lab.edit((p) => ({ ...p, days }), {
      label: 'bring',
      dayId: days.find((d) => d.kind === 'session')?.id ?? days[0]!.id,
      say: own.became(s.name.ar, s.name.en),
    });
    /* The name is on the cover the client gets: "Salma's plan" is how the list says it here, not a name to hand on. */
    if (
      !lab.get().name &&
      s.named !== false &&
      s.kind !== 'other' &&
      !(template && s.kind === 'template')
    )
      lab.rename(s.name[locale]);
    lab.set({ side: null });
  };
  const q = text.trim().toLowerCase();
  const shown = q
    ? list.filter((s) =>
        `${s.name.ar} ${s.name.en} ${s.whose.ar} ${s.whose.en}`
          .toLowerCase()
          .includes(q),
      )
    : list;
  const groups: [Source['kind'], string][] = [
    ['mine', t(`خطط ${client.first.ar}`, `${client.first.en}'s plans`)],
    ['template', t('قوالب', 'Templates')],
    ['other', t('عملاء تانيين', 'Other clients')],
  ];
  return (
    <section
      className="ec-side"
      aria-label={t('هات من خطة تانية', 'Bring from another plan')}
    >
      <header className="ec-pane-head">
        {source && (
          <Icon
            label={t('كل الخطط', 'All plans')}
            onClick={() => {
              setCame(new Set());
              lab.set({ side: { kind: 'bring' } });
            }}
          >
            <Back size={17} aria-hidden />
          </Icon>
        )}
        <h2 dir="auto">
          {source ? source.name[locale] : t('هات من', 'Bring from')}
        </h2>
        <Icon label={t('اقفل', 'Close')} keys="Esc" onClick={onClose}>
          <X size={17} aria-hidden />
        </Icon>
      </header>
      <div className="ec-side-in" data-scroll="">
        {source ? (
          <>
            <p className="ec-side-say">
              {source.whose[locale]}
              {t('، ', ', ')}
              {source.when[locale]}.{' '}
              {into
                ? t(
                    `دوس على تمرين وهيدخل ${dayName(lab, into)}.`,
                    `Press an exercise and it goes into ${dayName(lab, into)}.`,
                  )
                : ''}
            </p>
            <Days
              program={source.program}
              onItem={item}
              onDay={whole}
              came={came}
            />
            <footer>
              <button
                type="button"
                className={empty ? 'ec-go' : 'ec-text'}
                onClick={() => all(source)}
              >
                {empty
                  ? t('ابدأ بالخطة دي', 'Start with this plan')
                  : own.replace}
              </button>
            </footer>
          </>
        ) : (
          <>
            <input
              className="ec-side-find"
              value={text}
              dir="auto"
              placeholder={t(
                'دوّر باسم الخطة أو العميل',
                'Search by plan or client',
              )}
              aria-label={t('دوّر في الخطط', 'Search plans')}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') e.stopPropagation();
              }}
            />
            {groups.map(([kind, name]) => {
              const some = shown.filter((s) => s.kind === kind);
              return some.length ? (
                <div key={kind} className="ec-side-group">
                  <h3>{name}</h3>
                  <ul>
                    {some.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() =>
                            lab.set({ side: { kind: 'bring', from: s.id } })
                          }
                        >
                          <Shape program={s.program} />
                          <span>
                            <b dir="auto">{s.name[locale]}</b>
                            <small>
                              {s.whose[locale]}
                              {t('، ', ', ')}
                              {s.when[locale]}
                            </small>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null;
            })}
            {!shown.length && (
              <p className="ec-side-say" role="status">
                {more === 'coming'
                  ? t('بنجيب الخطط', 'Getting the plans')
                  : more === 'failed'
                    ? t(
                        'الخطط التانية مجتش. اقفل وافتح تاني.',
                        'The other plans did not come. Close this and open it again.',
                      )
                    : q
                      ? t(
                          `مفيش خطة باسم «${text}»`,
                          `No plan matches “${text}”`,
                        )
                      : t(
                          'لسه مفيش خطط تانية تجيب منها.',
                          'There are no other plans to bring from yet.',
                        )}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export function Versions({ onClose }: { onClose: () => void }) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const own = whose(lab);
  const name = useLab((s) => s.name);
  const versions = useLab((s) => s.versions);
  const program = useLab((s) => s.program);
  const at = useLab((s) =>
    s.side?.kind === 'versions' ? s.side.v : undefined,
  );
  const one = versions.find((v) => v.v === at);
  const Back = locale === 'ar' ? ArrowRight : ArrowLeft;
  const restore = () => {
    capture();
    lab.edit((p) => (one ? structuredClone(one.program) : p), {
      label: 'restore',
      say: own.restored(one!.v),
    });
    lab.set({ side: null });
  };
  return (
    <section className="ec-side" aria-label={own.versions}>
      <header className="ec-pane-head">
        {one && (
          <Icon
            label={t('كل النسخ', 'All versions')}
            onClick={() => lab.set({ side: { kind: 'versions' } })}
          >
            <Back size={17} aria-hidden />
          </Icon>
        )}
        <h2>{one ? t(`النسخة ${one.v}`, `Version ${one.v}`) : own.versions}</h2>
        <Icon label={t('اقفل', 'Close')} keys="Esc" onClick={onClose}>
          <X size={17} aria-hidden />
        </Icon>
      </header>
      <div className="ec-side-in" data-scroll="">
        {one ? (
          <>
            <p className="ec-side-say">{own.saved(one.when.ar, one.when.en)}</p>
            <Days program={one.program} came={new Set()} />
            <footer>
              <button type="button" className="ec-text" onClick={restore}>
                {t('كمّل من النسخة دي', 'Carry on from this one')}
              </button>
            </footer>
          </>
        ) : (
          <ul className="ec-side-versions">
            {versions.map((v, i) => {
              const n = countChanges(diffPrograms(v.program, program));
              return (
                <li key={v.v}>
                  <button
                    type="button"
                    onClick={() =>
                      lab.set({ side: { kind: 'versions', v: v.v } })
                    }
                  >
                    <Shape program={v.program} />
                    <span>
                      <b>{t(`النسخة ${v.v}`, `Version ${v.v}`)}</b>
                      <small>
                        {v.when[locale]}
                        {i === 0 ? own.newest : ''}
                      </small>
                      {v.name && v.name !== name && (
                        <small dir="auto">
                          {t(`كان اسمها «${v.name}»`, `Called “${v.name}”`)}
                        </small>
                      )}
                      <small>
                        {n
                          ? own.differs(changes(n, 'ar'), changes(n, 'en'))
                          : own.same}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
