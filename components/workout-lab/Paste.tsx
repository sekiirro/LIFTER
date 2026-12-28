'use client';

/*
 * A program written somewhere else. It arrives as a draft inside the page: what was understood is ready, what was not
 * keeps the coach's own words and asks. Nothing enters the plan before it is accepted, and one undo takes it all back.
 */
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { search } from '../../lib/workout-lab/find';
import {
  addDay,
  addItems,
  blankDay,
  newId,
  patchDay,
} from '../../lib/workout-lab/ops';
import type { Prescription } from '../../lib/workout-lab/read';
import {
  rirOf,
  warmups,
  working,
  type Day,
  type Id,
  type Item,
  type Program,
} from '../../lib/workout-lab/types';
import { entryFor } from './actions';
import { recentUse } from './client';
import type { Exercise } from './data/library';
import { Marks } from './Marks';
import { capture, reduced } from './motion';
import { exercise, useLab, useLabStore } from './store';
import {
  count,
  exercises,
  MUSCLE,
  rangeText,
  restText,
  rirText,
} from './words';

type Line = {
  key: string;
  text: string;
  /** What the text itself said. The rest comes from the library. */ said: ReadonlySet<string>;
  rx: Prescription;
  day: number;
  item: Item;
  choices: Exercise[];
  ex: Id | null;
  sure: boolean;
  skip: boolean;
  group?: string;
};

export function PasteDraft({
  day,
}: {
  /** null: the plan has no days yet. */ day: Day | null;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const paste = useLab((s) => s.paste)!;
  const { locale, client } = lab.get();
  const start = useMemo((): Line[] => {
    const prefer = client.equipment ? new Set(client.equipment) : undefined;
    return paste.days.flatMap((d, i) =>
      d.lines.map((l, k): Line => {
        const found = search(lab.index, l.read.name, {
          prefer,
          recent: recentUse(),
          limit: 5,
        });
        const choices = found.hits.map((h) => h.entry);
        const sure =
          found.confidence === 'exact' || found.confidence === 'clear';
        return {
          key: `${i}-${k}`,
          text: l.text,
          said: new Set(Object.keys(l.read.rx)),
          rx: l.read.rx,
          day: i,
          choices,
          sure,
          ex: sure ? choices[0]!.id : null,
          skip: false,
          item: entryFor(choices[0] ?? exercise(''), l.read.rx),
          ...(l.group ? { group: `${i}${l.group}` } : {}),
        };
      }),
    );
  }, [paste, lab, client]);
  const [lines, setLines] = useState(start);
  const [asking, setAsking] = useState<string | null>(
    () => start.find((l) => !l.ex)?.key ?? null,
  );
  const ready = lines.filter((l) => l.ex && !l.skip);
  const open = lines.filter((l) => !l.ex && !l.skip);
  const many = paste.days.length > 1;

  const build = useMemo(
    () =>
      (p: Program): Program => {
        const groups = new Map<string, Id>();
        const counts = new Map<string, number>();
        for (const l of ready)
          if (l.group) counts.set(l.group, (counts.get(l.group) ?? 0) + 1);
        const items = (i: number) =>
          ready
            .filter((l) => l.day === i)
            .map((l): Item => {
              const item: Item = { ...l.item };
              if (l.group && (counts.get(l.group) ?? 0) > 1) {
                if (!groups.has(l.group)) groups.set(l.group, newId());
                item.group = groups.get(l.group)!;
              }
              return item;
            });
        if (!day)
          return paste.days.reduce(
            (out, d, i) =>
              addDay(out, {
                ...blankDay(d.rest ? 'rest' : 'session', d.rest ? '' : d.title),
                items: d.rest ? [] : items(i),
              }),
            p,
          );
        if (!many) {
          const title =
            !day.items.length && !day.title ? paste.days[0]!.title : '';
          return addItems(
            title ? patchDay(p, day.id, { title }) : p,
            day.id,
            items(0),
          );
        }
        /* Several days: the first fills this one when it is empty, the rest follow it. */
        let out = p,
          at = p.days.findIndex((d) => d.id === day.id) + 1;
        paste.days.forEach((d, i) => {
          const list = items(i);
          if (i === 0 && !day.items.length) {
            out = {
              ...out,
              days: out.days.map((x) =>
                x.id === day.id
                  ? { ...x, title: x.title || d.title, items: list }
                  : x,
              ),
            };
            return;
          }
          out = addDay(
            out,
            {
              ...blankDay(d.rest ? 'rest' : 'session', d.rest ? '' : d.title),
              items: d.rest ? [] : list,
            },
            at++,
          );
        });
        return out;
      },
    [ready, many, paste, day],
  );
  useEffect(() => {
    lab.preview(null);
  }, [lab]);
  /* It lands under the day's exercises, which may be below the fold. */
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    requestAnimationFrame(() =>
      box.current?.scrollIntoView({
        block: 'start',
        behavior: reduced() ? 'auto' : 'smooth',
      }),
    );
  }, []);
  const close = () => {
    lab.preview(null, 'paste');
    lab.set({ paste: null });
  };
  const accept = () => {
    if (!ready.length) return;
    capture();
    lab.set({ paste: null });
    lab.edit(build, {
      label: 'paste',
      say: t(
        `دخل ${exercises(ready.length, 'ar')}`,
        `${exercises(ready.length, 'en')} added`,
      ),
    });
  };
  const put = (key: string, patch: Partial<Line>) => {
    /* Another exercise brings its own usual numbers for whatever the text did not say. */
    const next = lines.map((l) =>
      l.key === key
        ? {
            ...l,
            ...patch,
            ...(patch.ex && patch.ex !== l.ex
              ? { item: entryFor(exercise(patch.ex), l.rx) }
              : {}),
          }
        : l,
    );
    setLines(next);
    setAsking(
      patch.ex || patch.skip
        ? (next.find((l) => !l.ex && !l.skip)?.key ?? null)
        : asking,
    );
  };
  if (!lines.length)
    return (
      <div className="ec-paste">
        <p>
          {t(
            'ملقتش تمارين في النص ده.',
            'No exercises were found in that text.',
          )}
        </p>
        <footer>
          <button type="button" className="ec-text" onClick={close}>
            {t('ارجع', 'Back')}
          </button>
        </footer>
      </div>
    );
  return (
    <div
      className="ec-paste"
      ref={box}
      role="group"
      aria-label={t('اللي لصقته', 'What you pasted')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
    >
      <ol>
        {paste.days.map((d, i) => (
          <li key={i}>
            {(many || d.title) && (
              <h3 dir="auto">
                {d.title || t(`يوم ${i + 1}`, `Day ${i + 1}`)}
                {d.rest && !/راح|rest/i.test(d.title) && (
                  <small>{t('راحة', 'Rest')}</small>
                )}
              </h3>
            )}
            <ul>
              {lines
                .filter((l) => l.day === i)
                .map((l) => {
                  const e = l.ex ? exercise(l.ex) : null;
                  /* Before an exercise is chosen there is only what the text said. */
                  const range =
                    e || l.said.has('reps') || l.said.has('seconds')
                      ? (l.item.seconds ?? l.item.reps)
                      : null;
                  return (
                    <li
                      key={l.key}
                      data-state={l.skip ? 'skip' : e ? 'ok' : 'ask'}
                    >
                      <button
                        type="button"
                        className="ec-paste-name"
                        aria-expanded={asking === l.key}
                        onClick={() =>
                          setAsking(asking === l.key ? null : l.key)
                        }
                      >
                        {e ? (
                          <b dir="auto">{e[locale]}</b>
                        ) : (
                          <q dir="auto">{l.text}</q>
                        )}
                        <span>
                          {l.skip
                            ? t('مش هيدخل', 'Left out')
                            : e
                              ? l.sure
                                ? MUSCLE[e.primary]![locale]
                                : t('اختيارك', 'Your choice')
                              : l.choices.length
                                ? t('تقصد أنهي؟', 'Which one?')
                                : t('مش في المكتبة', 'Not in the library')}{' '}
                          <ChevronDown size={14} aria-hidden />
                        </span>
                      </button>
                      <span className="ec-paste-n">
                        <Marks warm={warmups(l.item)} work={working(l.item)} />
                        {working(l.item) || '–'}
                        {warmups(l.item) > 0 && (
                          <small>
                            {t(
                              `+${warmups(l.item)} إحماء`,
                              `+${warmups(l.item)} warm-up`,
                            )}
                          </small>
                        )}
                      </span>
                      <span
                        className="ec-paste-n"
                        data-known={
                          l.said.has('reps') || l.said.has('seconds')
                            ? undefined
                            : ''
                        }
                      >
                        <bdi dir="ltr">{rangeText(range) || '–'}</bdi>
                        {range && l.item.seconds && (
                          <small>{t('ث', 's')}</small>
                        )}
                      </span>
                      <span
                        className="ec-paste-n"
                        data-known={l.said.has('rir') ? undefined : ''}
                      >
                        <bdi dir="ltr">
                          {(e || l.said.has('rir')
                            ? rirText(rirOf(l.item))
                            : '') || '–'}
                        </bdi>
                      </span>
                      <span className="ec-paste-n">
                        <bdi dir="ltr">
                          {l.item.rest === null ? '–' : restText(l.item.rest)}
                        </bdi>
                      </span>
                      {asking === l.key && (
                        <div className="ec-paste-pick">
                          {l.sure && <q dir="auto">{l.text}</q>}
                          {l.choices.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              data-on={c.id === l.ex ? '' : undefined}
                              dir="auto"
                              onClick={() =>
                                put(l.key, { ex: c.id, skip: false })
                              }
                            >
                              {c.id === l.ex && <Check size={13} aria-hidden />}
                              {c[locale]}
                            </button>
                          ))}
                          <PasteSearch
                            onPick={(id) => put(l.key, { ex: id, skip: false })}
                          />
                          <button
                            type="button"
                            className="ec-quiet"
                            onClick={() => put(l.key, { skip: !l.skip })}
                          >
                            {l.skip
                              ? t('رجّعه', 'Bring back')
                              : t('سيبه', 'Leave out')}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
            </ul>
          </li>
        ))}
      </ol>
      <footer>
        <p>
          {open.length
            ? t(
                `${count(open.length, 'ar', ['سطر واحد مستني', 'سطرين مستنيين', 'سطور مستنية', 'سطر مستني'], ['', ''])} تختار`,
                `${count(open.length, 'en', ['', '', '', ''], ['line needs', 'lines need'])} your choice`,
              )
            : t('كله اتفهم', 'Everything was understood')}
        </p>
        <button type="button" className="ec-text" onClick={close}>
          {t('الغي', 'Cancel')}
        </button>
        <button
          type="button"
          className="ec-go"
          disabled={!ready.length}
          onClick={accept}
        >
          {t(
            `ضيف ${exercises(ready.length, 'ar')}`,
            `Add ${exercises(ready.length, 'en')}`,
          )}
        </button>
      </footer>
    </div>
  );
}
function PasteSearch({ onPick }: { onPick: (id: Id) => void }) {
  const lab = useLabStore();
  const [text, setText] = useState('');
  const hits = text.trim()
    ? search(lab.index, text, { limit: 4, recent: recentUse() }).hits
    : [];
  return (
    <span className="ec-paste-find">
      <input
        value={text}
        dir="auto"
        placeholder={lab.t('دوّر على غيره', 'Search for another')}
        aria-label={lab.t('دوّر في المكتبة', 'Search the library')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation();
          if (e.key === 'Enter' && hits[0]) onPick(hits[0].entry.id);
        }}
      />
      {hits.map((h) => (
        <button
          key={h.entry.id}
          type="button"
          dir="auto"
          onClick={() => onPick(h.entry.id)}
        >
          {h.entry[lab.get().locale]}
        </button>
      ))}
    </span>
  );
}
