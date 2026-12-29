'use client';

/* eslint react-hooks/preserve-manual-memoization: off, react-hooks/set-state-in-effect: off --
   Measured layout, drags and movement read and write the page itself, before it is painted. The rules are about code
   the React compiler may rewrite, and it leaves these components as they are. */

/*
 * The line you write in. The words it understood light up where they stand and land in their columns as you type; the
 * week already shows what the chosen exercise would do. Enter adds it and the line is ready again. It never picks an
 * exercise for the coach when several could be meant: the first Enter points, the second one adds.
 */
import { Heart, Plus } from 'lucide-react';
import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Found } from '../../lib/workout-lab/find';
import {
  addItems,
  setField,
  setSides,
  setTempo,
  setTechnique,
  setLoad,
} from '../../lib/workout-lab/ops';
import {
  hasNumbers,
  looksLikeProgram,
  readLine,
  readProgram,
  type Prescription,
  type Read,
} from '../../lib/workout-lab/read';
import { presetIn } from '../../lib/workout-lab/taste';
import { plain } from '../../lib/workout-lab/text';
import {
  rirOf,
  SETS_MAX,
  working,
  type Day,
  type Id,
  type Program,
} from '../../lib/workout-lab/types';
import {
  entryFor,
  giveReps,
  habitOf,
  numbersLine,
  presets,
  usualRx,
} from './actions';
import type { Exercise } from './data/library';
import { Marks } from './Marks';
import { byKey, nod } from './motion';
import { exercise, useLab, useLabStore, type Lab } from './store';
import { look, opinion } from './suggest';
import {
  EQUIP,
  exercises,
  MUSCLE,
  numbersText,
  rangeText,
  REGION,
  restText,
  rirText,
} from './words';

/** "3", "8-12", "3x10" said on their own. */
export function bareNumbers(text: string, read: Read): Prescription | null {
  const s = plain(text).trim();
  if (/^\d{1,2}$/.test(s)) return { sets: Math.min(Number(s), SETS_MAX) };
  if (!read.name && hasNumbers(read.rx)) return read.rx;
  return null;
}
export function applyRx(
  p: Program,
  ids: ReadonlySet<Id>,
  rx: Prescription,
): Program {
  let out = p;
  if (rx.sets) out = setField(out, ids, 'sets', rx.sets);
  if (rx.warm) out = setField(out, ids, 'warm', rx.warm);
  /* 4x10 is ten reps, whatever the library counts the exercise in. */
  if (rx.reps) out = giveReps(out, ids, rx.reps, 'reps');
  if (rx.seconds) out = giveReps(out, ids, rx.seconds, 'seconds');
  if (rx.perSide) out = setSides(out, ids, true);
  if (rx.rest !== undefined) out = setField(out, ids, 'rest', rx.rest);
  if (rx.rir !== undefined) out = setField(out, ids, 'rir', rx.rir);
  if (rx.tempo) out = setTempo(out, ids, rx.tempo);
  if (rx.technique) out = setTechnique(out, ids, rx.technique);
  if (rx.load) for (const id of ids) out = setLoad(out, id, null, rx.load);
  return out;
}

/** The same text, drawn over the field, with the understood parts lit. */
export function Lit({
  text,
  read,
  offer,
}: {
  text: string;
  read: Read;
  /** What Tab would write after it. */ offer?: string;
}) {
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const p of read.pieces) {
    if (p.from > at) out.push(text.slice(at, p.from));
    out.push(<mark key={p.from}>{text.slice(p.from, p.to)}</mark>);
    at = p.to;
  }
  out.push(text.slice(at));
  if (offer)
    out.push(<i key="offer">{`${/\s$/.test(text) ? '' : ' '}${offer}`}</i>);
  return (
    <span className="ec-lit" aria-hidden dir="auto">
      {out}
    </span>
  );
}

export function Suggestions({
  found,
  active,
  onActive,
  onPick,
  id,
  lab,
  reasonOf,
  extra,
}: {
  found: { entry: Exercise }[];
  active: number;
  onActive: (i: number) => void;
  onPick: (e: Exercise) => void;
  id: string;
  lab: Lab;
  reasonOf?: (e: Exercise) => string | null;
  extra?: (e: Exercise) => React.ReactNode;
}) {
  const { locale, client } = lab.get();
  return (
    <ul className="ec-found" id={id} role="listbox">
      {found.map(({ entry }, i) => {
        const said = opinion(lab, entry.id);
        const missing =
          client.equipment &&
          !entry.equipment.some((q) => client.equipment!.includes(q));
        return (
          <li
            key={entry.id}
            role="option"
            id={`${id}-${i}`}
            aria-selected={i === active}
            data-on={i === active ? '' : undefined}
            onPointerMove={() => {
              if (i !== active) onActive(i);
            }}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onPick(entry)}
          >
            <b>
              {entry[locale]}
              {said === 'liked' && (
                <Heart size={12} aria-label={lab.t('بتحبه', 'you like it')} />
              )}
            </b>
            <span>
              {said === 'hidden'
                ? lab.t('قلت متقترحوش', 'you said not to suggest it')
                : said === 'notFor'
                  ? lab.t(
                      `مش مناسب لـ ${client.first.ar}`,
                      `not for ${client.first.en}`,
                    )
                  : (reasonOf?.(entry) ??
                    `${(entry.region ? REGION[entry.region]! : MUSCLE[entry.primary]!)[locale]}، ${missing ? lab.t(`محتاج ${EQUIP[entry.equip]!.ar}`, `needs ${EQUIP[entry.equip]!.en.toLowerCase()}`) : EQUIP[entry.equip]![locale]}`.replace(
                      '،',
                      locale === 'ar' ? '،' : ',',
                    ))}
            </span>
            {extra?.(entry)}
          </li>
        );
      })}
    </ul>
  );
}

const NOTHING: Found<Exercise> = {
  hits: [],
  confidence: 'none',
  near: null,
  guess: null,
};
/** Between two numbers × and * turn round in an Arabic line; the letter x does not. Same length, so the cursor stays. */
const upright = (s: string) =>
  s.replace(/(?<=[\d\u0660-\u0669]\s?)[×*✕](?=\s?[\d\u0660-\u0669])/g, 'x');

/** An asking is answered once: a line that appears later, on another day, is not meant by it. */
let heard = 0;

export function WritingLine({ day, phone }: { day: Day; phone?: boolean }) {
  const lab = useLabStore();
  const t = lab.t;
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [refused, setRefused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const ask = useLab((s) => s.ask);
  const picked = useLab((s) => s.picked);
  const last = useLab((s) => s.last);
  const client = lab.get().client;
  const mine = useLab((s) => s.mine);
  /* A set of numbers with a name: "incline press strength". It only counts when no exercise is called that, and after
     something it can speak of. */
  const named = useMemo(() => {
    const hit = presetIn(text, presets(lab));
    if (!hit || (!text.slice(0, hit.from).trim() && !picked.size)) return null;
    return look(lab, readLine(text).name, 1).hits.length ? null : hit;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the names live in `mine`
  }, [text, lab, mine, picked.size]);
  const read = useMemo((): Read => {
    if (!named) return readLine(text);
    const r = readLine(
      text.slice(0, named.from) +
        ' '.repeat(named.to - named.from) +
        text.slice(named.to),
    );
    /* What was typed wins over what the name stands for. */
    return {
      ...r,
      rx: { ...usualRx(named.preset), ...r.rx },
      pieces: [
        ...r.pieces,
        { kind: 'sets' as const, from: named.from, to: named.to },
      ].sort((a, b) => a.from - b.from),
    };
  }, [text, named]);
  const numbers = useMemo(() => bareNumbers(text, read), [text, read]);
  const name = numbers ? '' : read.name;
  const slow = useDeferredValue(name);
  const found = useMemo(
    () => (slow ? look(lab, slow, phone ? 5 : 7) : NOTHING),
    [slow, lab, phone],
  );
  const sure = found.confidence === 'exact' || found.confidence === 'clear';
  const at = active >= 0 ? active : sure ? 0 : -1;
  const near = found.hits.length ? [] : (found.near?.hits.slice(0, 4) ?? []);
  const options = found.hits.length ? found.hits : near;
  const chosen = options[at]?.entry ?? null;
  const targets = useMemo((): ReadonlySet<Id> => {
    if (picked.size) return picked;
    const id = day.items.some((i) => i.id === last)
      ? last
      : day.items.at(-1)?.id;
    return new Set(id ? [id] : []);
  }, [picked, last, day]);

  useEffect(() => setActive(-1), [slow]);
  /* Seen in their other plans often enough: offered after the name, never put in for them. */
  const usual =
    chosen && !numbers && !hasNumbers(read.rx) ? habitOf(lab, chosen.id) : null;
  const offer =
    chosen && usual ? numbersLine(lab, entryFor(chosen, usualRx(usual))) : '';
  const take = () => {
    setText(`${text.trimEnd()} ${offer}`);
    requestAnimationFrame(() => {
      const n = input.current;
      n?.focus();
      n?.setSelectionRange(n.value.length, n.value.length);
    });
  };
  /* The consequence is on show before anything is added. */
  const entry = useMemo(
    () => (chosen ? entryFor(chosen, read.rx) : null),
    [chosen, read],
  );
  useEffect(() => {
    if (!open) return;
    const p = lab.get().program;
    if (numbers && targets.size)
      lab.preview(applyRx(p, targets, numbers), 'write');
    else if (entry) {
      /* Without a number of sets nothing would change yet, so only the muscle is pointed at. */
      lab.preview(
        entry.sets.length ? addItems(p, day.id, [entry]) : null,
        'write',
      );
      lab.light({ muscle: exercise(entry.ex).primary });
      return () => lab.light(null);
    } else lab.preview(null, 'write');
  }, [open, numbers, targets, entry, day, lab]);
  useEffect(() => () => lab.preview(null, 'write'), [lab]);

  useLayoutEffect(() => {
    if (!ask || ask.at === heard) return;
    heard = ask.at;
    setText(ask.text);
    setOpen(true);
    input.current?.focus();
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [ask]);
  useEffect(() => {
    if (open && found.hits.length)
      box.current?.scrollIntoView({ block: 'nearest' });
  }, [open, found.hits.length]);

  const clear = () => {
    setText('');
    setActive(-1);
    setRefused(false);
    lab.preview(null, 'write');
  };
  const add = (e: Exercise) => {
    const item = entryFor(e, read.rx);
    byKey();
    lab.edit((p) => addItems(p, day.id, [item]), { label: 'add' });
    lab.set({ last: item.id, picked: new Set() });
    clear();
    input.current?.focus();
  };
  const enter = () => {
    if (!text.trim()) return;
    if (numbers) {
      if (!targets.size) return nod(box.current);
      lab.edit((p) => applyRx(p, targets, numbers), {
        label: 'numbers',
        ...(targets.size > 1
          ? {
              say: t(
                `اتطبق على ${exercises(targets.size, 'ar')}`,
                `Applied to ${exercises(targets.size, 'en')}`,
              ),
            }
          : {}),
      });
      return clear();
    }
    if (slow !== name) return;
    if (chosen) return add(chosen);
    if (options.length) return setActive(0);
    setRefused(true);
    nod(box.current);
  };
  const who =
    targets.size > 1
      ? exercises(targets.size, lab.get().locale)
      : targets.size
        ? lab.nameOf(lab.item([...targets][0]!)?.item.ex ?? '')
        : null;
  const first = !day.items.length;
  const hint =
    phone && !picked.size
      ? t('اكتب تمرين وأرقامه', 'Write an exercise')
      : picked.size
        ? t(
            'اكتب رقم للي اخترتهم: راحة 90',
            'Write a number for the chosen ones: rest 90',
          )
        : first
          ? t(
              `${client.first.ar}: ${[client.days && `${client.days} أيام`, client.minutes && `${client.minutes} دقيقة`].filter(Boolean).join('، ')}. اكتب أول تمرين`,
              `${client.first.en}: ${[client.days && `${client.days} days`, client.minutes && `${client.minutes} minutes`].filter(Boolean).join(', ')}. Write the first exercise`,
            )
          : t(
              'اكتب تمرين، مثلاً: بنش مايل \u20663x8-12\u2069 راحة 90',
              'Write an exercise, like: incline press 3x8-12 rest 90',
            );
  const show = open && Boolean(text.trim());
  const rx = numbers ?? read.rx;
  const say = (typed: string | undefined, known: string | undefined) =>
    typed ? (
      <b dir="ltr">{typed}</b>
    ) : known ? (
      <span dir="ltr">{known}</span>
    ) : null;

  return (
    <div
      className="ec-write"
      ref={box}
      data-open={show ? '' : undefined}
      data-refused={refused ? '' : undefined}
    >
      <div className="ec-write-line">
        <span className="ec-write-plus" aria-hidden>
          <Plus size={16} strokeWidth={2.2} />
        </span>
        <div className="ec-write-field">
          <input
            ref={input}
            data-write=""
            value={text}
            dir={text ? 'auto' : lab.get().locale === 'ar' ? 'rtl' : 'ltr'}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            placeholder={hint}
            role="combobox"
            aria-expanded={show && found.hits.length > 0}
            aria-controls="ec-found"
            aria-activedescendant={at >= 0 ? `ec-found-${at}` : undefined}
            aria-label={t(
              'اكتب تمرين وأرقامه',
              'Write an exercise and its numbers',
            )}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              setOpen(false);
              lab.preview(null, 'write');
            }}
            onChange={(e) => {
              const said = upright(e.target.value);
              if (said !== e.target.value) {
                const at = e.target.selectionStart;
                e.target.value = said;
                e.target.setSelectionRange(at, at);
              }
              setText(said);
              setRefused(false);
              setOpen(true);
            }}
            onPaste={(e) => {
              const said = e.clipboardData.getData('text');
              if (!looksLikeProgram(said)) return;
              e.preventDefault();
              lab.set({ paste: { days: readProgram(said), at: Date.now() } });
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                enter();
              } else if (e.key === 'Tab' && !e.shiftKey && offer && show) {
                e.preventDefault();
                take();
              } else if (e.key === 'ArrowDown' && options.length) {
                e.preventDefault();
                setActive(Math.min(options.length - 1, at + 1));
              } else if (e.key === 'ArrowUp') {
                if (options.length && text) {
                  e.preventDefault();
                  setActive(Math.max(0, at - 1));
                } else if (!text) {
                  e.preventDefault();
                  /* The numbers of the exercise above, ready to be used again. */
                  const up = day.items.at(-1);
                  const r = up && (up.seconds ?? up.reps);
                  if (up && r) {
                    setText(
                      ` ${working(up) || 3}×${rangeText(r)}${up.rest !== null ? ` ${t('راحة', 'rest')} ${up.rest}` : ''}${up.rir !== null ? ` @${rirText(rirOf(up), ',')}` : ''}`,
                    );
                    requestAnimationFrame(() =>
                      input.current?.setSelectionRange(0, 0),
                    );
                  }
                }
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                if (text) clear();
                else input.current?.blur();
              } else if (e.key === 'Backspace' && !text && day.items.length) {
                e.preventDefault();
                const up = day.items.at(-1)!;
                document
                  .querySelector<HTMLElement>(`.ec [data-cell="${up.id}:rest"]`)
                  ?.focus();
              }
            }}
          />
          {text && (
            <Lit
              text={text}
              read={
                numbers && !read.pieces.length
                  ? {
                      ...read,
                      pieces: [{ kind: 'sets', from: 0, to: text.length }],
                    }
                  : read
              }
              offer={show ? offer : ''}
            />
          )}
        </div>
        {!phone && show && (chosen || numbers) && (
          <>
            <span className="ec-write-n">
              {rx.sets ? <Marks work={rx.sets} warm={rx.warm} /> : null}
              {say(rx.sets ? String(rx.sets) : undefined, undefined) ??
                (chosen ? <i>{t('كام؟', 'sets?')}</i> : null)}
            </span>
            <span className="ec-write-n">
              {say(
                rangeText(rx.seconds ?? rx.reps ?? null),
                chosen ? rangeText(chosen.seconds ?? chosen.reps) : undefined,
              )}
            </span>
            <span className="ec-write-n">
              {say(
                rx.rir !== undefined ? rirText(rx.rir) : undefined,
                chosen ? rirText(chosen.rir) : undefined,
              )}
            </span>
            <span className="ec-write-n">
              {say(
                rx.rest !== undefined ? restText(rx.rest) : undefined,
                chosen && chosen.rest !== null
                  ? restText(chosen.rest)
                  : undefined,
              )}
            </span>
            <kbd className="ec-write-key">↵</kbd>
          </>
        )}
      </div>
      {show && numbers && who && (
        <p className="ec-write-for">
          {t('لـ', 'For')} <b>{who}</b>
        </p>
      )}
      {show && !numbers && name && found.hits.length > 0 && (
        <>
          {chosen && !phone && (
            <p className="ec-write-for" data-ready="">
              {t('لسه ماتضافش. Enter يضيفه', 'Not added yet. Enter adds it')}
            </p>
          )}
          {usual && (
            <p className="ec-write-for ec-write-usual">
              <button
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => e.preventDefault()}
                onClick={take}
              >
                {!phone && <kbd>Tab</kbd>}
                <bdi>{numbersText(usual, lab.get().locale)}</bdi>{' '}
                {t(
                  `زي ما بتكتبه، ${usual.times} من ${usual.of}`,
                  `as you write it, ${usual.times} of ${usual.of}`,
                )}
              </button>
            </p>
          )}
          {!sure && active < 0 && (
            <p className="ec-write-for">
              {found.guess
                ? t(
                    `مفيش «${name}» بالكتابة دي. تقصد:`,
                    `Nothing is spelled “${name}”. Did you mean:`,
                  )
                : t('تقصد أنهي؟', 'Which one do you mean?')}
            </p>
          )}
          <Suggestions
            id="ec-found"
            lab={lab}
            found={found.hits}
            active={at}
            onActive={setActive}
            onPick={add}
          />
        </>
      )}
      {show && !numbers && name && slow === name && !found.hits.length && (
        <p className="ec-write-for" role="status">
          {found.near
            ? t(
                `مفيش حاجة فيها كل ده. الأقرب من غير «${found.near.without}»:`,
                `Nothing has all of that. Closest without “${found.near.without}”:`,
              )
            : t(
                `مش لاقي «${name}» في المكتبة`,
                `Nothing in the library matches “${name}”`,
              )}
        </p>
      )}
      {show && !numbers && name && !found.hits.length && near.length > 0 && (
        <Suggestions
          id="ec-found"
          lab={lab}
          found={near}
          active={at}
          onActive={setActive}
          onPick={add}
        />
      )}
      {show && read.notes.includes('rest_rounded') && (
        <p className="ec-write-for">
          {t('أقصى راحة 10 دقايق', 'Rest can be ten minutes at most')}
        </p>
      )}
      {show && read.notes.includes('rpe_converted') && (
        <p className="ec-write-for">
          {t(
            `RPE اتحوّل لـ RIR ${rirText(read.rx.rir ?? null)}`,
            `RPE was turned into RIR ${rirText(read.rx.rir ?? null)}`,
          )}
        </p>
      )}
      <span className="sr-only" role="status">
        {show && found.hits.length
          ? t(`${found.hits.length} نتايج`, `${found.hits.length} results`)
          : ''}
      </span>
    </div>
  );
}
