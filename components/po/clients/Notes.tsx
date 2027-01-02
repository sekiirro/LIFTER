'use client';
/** What the team knows about a client. Every note is held by the person who wrote it, drawn as they are in Team. */
import {
  ArrowUp,
  Lock,
  Pencil,
  Pin,
  PinOff,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Dialog } from 'radix-ui';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { hueOf } from '../people/Peep';
import { coachOf, faceOf, type Client, type Note, type Person } from './model';
import type { Done } from './port';
import { edited, gone, pinned, wrote } from './proof';
import { firstName, useFile, useSay } from './kit';
import type { Proof } from './proof';
import { useReach } from './reach';
import { Face, isImeKey, SPRING, useKeys, useWide } from './vis';

const MAX = 5000;
/** A note has the colour of its writer's portrait. Without a portrait it is the gym's own, and LIFTER's blue where no gym has one. */
const hue = (p: Pick<Person, 'look'> | null) =>
  ({
    '--hc': p?.look
      ? `oklch(0.7 0.14 ${hueOf(p.look, 'hues')})`
      : 'var(--gym-mid, oklch(0.7 0.14 250))',
  }) as CSSProperties;
export function Notes({ c }: { c: Client }) {
  const { t, n, date, why } = useSay(),
    { port, act, drafts, draft } = useFile(),
    id = useId(),
    key = `${c.id}:note`,
    me = faceOf(c, c.me);
  const text = drafts[key] ?? '',
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState<Extract<Done, { ok: false }> | null>(null),
    [older, setOlder] = useState<{ notes: Note[]; more: boolean } | null>(null),
    [found, setFound] = useState<{ word: string; notes: Note[] | null } | null>(
      null,
    ),
    [fetching, setFetching] = useState(false),
    [find, setFind] = useState(''),
    [by, setBy] = useState<string | null>(null),
    [open, setOpen] = useState<string | null>(null),
    [many, setMany] = useState(12),
    [pin, setPin] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null),
    look = useRef<HTMLInputElement>(null),
    sheet = useRef<HTMLDivElement>(null),
    [wall, W] = useWide<HTMLDivElement>(900);
  useReach(sheet, !!text || !!failed);
  useKeys({
    KeyN: () => area.current?.focus(),
    KeyS: () => look.current?.focus(),
  });
  /* What was read further back stays under the newest ones, unless it has changed since. */
  const every = useMemo(() => {
      const seen = new Set(c.notes.map((x) => x.id));
      return [
        ...c.notes,
        ...(older?.notes ?? []).filter((x) => !seen.has(x.id)),
      ];
    }, [c.notes, older]),
    more = older ? older.more : c.moreNotes;
  const people = useMemo(() => {
    const m = new Map<string, { count: number; last: string }>();
    for (const x of every) {
      const o = m.get(x.by);
      m.set(x.by, {
        count: (o?.count ?? 0) + 1,
        last: o && o.last > x.on ? o.last : x.on,
      });
    }
    return [...m].sort((a, b) => b[1].count - a[1].count);
  }, [every]);
  const word = find.trim().toLowerCase();
  /* With notes that are not here, the search goes to all of them. */
  useEffect(() => {
    if (!word || !more) return;
    let live = true;
    const x = setTimeout(
      () =>
        void port
          .searchNotes(word)
          .then((l) => live && setFound({ word, notes: l })),
      250,
    );
    return () => {
      live = false;
      clearTimeout(x);
    };
  }, [word, more, port]);
  const asking = !!word && more && found?.word !== word,
    lost = !!word && more && found?.word === word && !found.notes;
  const list = useMemo(() => {
    const base =
      word && found?.word === word && found.notes
        ? found.notes.map((x) => every.find((y) => y.id === x.id) ?? x)
        : every.filter((x) => !word || x.text.toLowerCase().includes(word));
    return base
      .filter((x) => !by || x.by === by)
      .sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) || b.on.localeCompare(a.on),
      );
  }, [every, by, word, found]);
  const role = (who: string) => {
    const p = c.people[who],
      r = p?.role;
    /* Known by name only: what they are here isn't said, and isn't guessed. */
    if (p && !r) return null;
    return r === 'platform_owner'
      ? t('Platform Owner', 'مالك المنصة')
      : r === 'workspace_owner'
        ? t('Workspace Owner', 'صاحب المساحة')
        : r === 'sales'
          ? t('Sales', 'مبيعات')
          : t('Coach', 'مدرب');
  };
  const call = (who: string) =>
    who === c.me
      ? t('You', 'إنت')
      : (c.people[who]?.name ??
        every.find((x) => x.by === who)?.name ??
        t('Someone who left', 'حد ساب الفريق'));
  const further = async () => {
    const last = every[every.length - 1];
    if (!last || fetching) return;
    setFetching(true);
    const got = await port.olderNotes({ on: last.on, id: last.id });
    setFetching(false);
    if (got) {
      setOlder({
        notes: [...(older?.notes ?? []), ...got.notes],
        more: got.more,
      });
      setMany(many + 12);
    }
  };
  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    let nid = '';
    const done = await (failed?.again?.() ??
      act(async () => {
        const r = await port.addNote(text, pin);
        if (r.ok) nid = r.id ?? '';
        return r;
      }, wrote(text)));
    setBusy(false);
    if (done.ok) {
      setFailed(null);
      draft(key, '');
      setPin(false);
      setBy(null);
      setFind('');
      setTimeout(
        () =>
          document
            .querySelector<HTMLElement>(
              nid ? `[data-id="${nid}"] .nw-note` : '.nw-cols .nw-note',
            )
            ?.focus({ preventScroll: true }),
        80,
      );
    } else setFailed(done);
  };
  const cols = W > 900 ? 3 : W > 540 ? 2 : 1,
    shown = list.slice(0, many);
  /* Shortest column first, so the wall fills evenly and the newest stay on top. */
  const walls = useMemo(() => {
    const h = Array.from({ length: cols }, () => 0),
      out: Note[][] = h.map(() => []);
    for (const x of shown) {
      const i = h.indexOf(Math.min(...h));
      out[i]!.push(x);
      h[i]! +=
        130 +
        Math.min(x.text.length, x.pinned ? 330 : 220) *
          (W > 900 ? 0.62 : 0.5) *
          (x.pinned ? 2 : 1) +
        (x.pinned ? 120 : 0);
    }
    return out;
  }, [shown, cols, W]);
  const now =
    every.find((x) => x.id === open) ?? list.find((x) => x.id === open) ?? null;
  const mark = (s: string) => {
    if (!word) return s;
    const i = s.toLowerCase().indexOf(word);
    return i < 0 ? (
      s
    ) : (
      <>
        {s.slice(0, i)}
        <mark>{s.slice(i, i + word.length)}</mark>
        {s.slice(i + word.length)}
      </>
    );
  };
  return (
    <div className="nw">
      <h2 className="sr-only">{t('Notes', 'الملاحظات')}</h2>
      <section
        className="nw-desk"
        style={hue(me)}
        data-has={!!text || undefined}
      >
        <Face who={me} />
        <div className="nw-sheet" ref={sheet}>
          <label htmlFor={id}>
            {t(
              `What should the team know about ${firstName(c)}?`,
              `الفريق محتاج يعرف إيه عن ${firstName(c)}؟`,
            )}
          </label>
          <textarea
            ref={area}
            id={id}
            dir="auto"
            placeholder={t('Add a note for the team', 'اكتب ملاحظة للفريق')}
            maxLength={MAX}
            value={text}
            readOnly={!!failed?.again}
            onChange={(e) => draft(key, e.target.value)}
            aria-describedby={`${id}p`}
            onKeyDown={(e) => {
              if (
                e.defaultPrevented ||
                e.repeat ||
                isImeKey(e.nativeEvent) ||
                e.altKey ||
                e.shiftKey
              )
                return;
              if (
                (e.metaKey || e.ctrlKey) &&
                (e.key === 'Enter' || e.code === 'Enter')
              ) {
                e.preventDefault();
                void add();
              }
            }}
          />
          {failed && (
            <p role="alert" className="cd-bad">
              {why(
                failed.why,
                t('Your text is still here.', 'كلامك لسه موجود.'),
              )}
            </p>
          )}
          <div>
            <button
              type="button"
              className="nw-pin"
              aria-pressed={pin}
              onClick={() => setPin(!pin)}
            >
              <Pin size={16} aria-hidden />
              {t('Pin', 'ثبّتها')}
            </button>
            {text.length > MAX - 200 && <small>{n(MAX - text.length)}</small>}
            <button
              type="button"
              className="nw-send"
              disabled={!text.trim() || busy}
              onClick={() => void add()}
            >
              <ArrowUp size={18} aria-hidden />
              {failed?.again
                ? busy
                  ? t('Checking', 'بنتأكد')
                  : t('Check if it was saved', 'اتأكد اتحفظت ولا لأ')
                : busy
                  ? t('Saving', 'بنحفظ')
                  : t('Save note', 'احفظ الملاحظة')}
            </button>
          </div>
        </div>
        <p id={`${id}p`}>
          <Lock size={14} aria-hidden />
          {t(
            'Only staff see notes. The client never does.',
            'الملاحظات للفريق بس. العميل عمره ما بيشوفها.',
          )}
        </p>
      </section>
      <section className="nw-wall" ref={wall}>
        {every.length > 0 && (
          <header>
            <ul
              className="nw-people"
              data-some={!!by || undefined}
              aria-label={t('Written by', 'كتبها')}
            >
              {people.map(([name, p]) => (
                <li key={name} style={hue(c.people[name] ?? null)}>
                  <button
                    type="button"
                    aria-pressed={by === name}
                    onClick={() => setBy(by === name ? null : name)}
                  >
                    <Face
                      who={c.people[name] ?? { name: call(name), look: null }}
                    />
                    <span>
                      <b>
                        <bdi>{call(name)}</bdi>
                      </b>
                      <small>
                        {t(
                          `${n(p.count)} ${p.count === 1 ? 'note' : 'notes'}`,
                          p.count === 1
                            ? 'ملاحظة'
                            : p.count === 2
                              ? 'ملاحظتين'
                              : `${n(p.count)} ${p.count % 100 >= 3 && p.count % 100 <= 10 ? 'ملاحظات' : 'ملاحظة'}`,
                        )}
                      </small>
                    </span>
                    <span className="nw-card" aria-hidden>
                      {role(name) && <b>{role(name)}</b>}
                      {t(
                        `Last wrote ${date(p.last, 'long')}`,
                        `آخر كتابة ${date(p.last, 'long')}`,
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <label className="nw-find">
              <Search size={16} aria-hidden />
              <span className="sr-only">
                {t('Search notes', 'دوّر في الملاحظات')}
              </span>
              <input
                ref={look}
                type="search"
                placeholder={t('Search notes', 'دوّر في الملاحظات')}
                value={find}
                onChange={(e) => setFind(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.defaultPrevented ||
                    e.repeat ||
                    isImeKey(e.nativeEvent) ||
                    e.metaKey ||
                    e.ctrlKey ||
                    e.altKey ||
                    e.shiftKey
                  )
                    return;
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setFind('');
                    e.currentTarget.blur();
                  }
                }}
              />
            </label>
          </header>
        )}
        {c.notesFailed ? (
          <p className="cx-none" role="alert">
            {t(
              'The notes could not be read. Reload the page to try again.',
              'مقدرناش نقرا الملاحظات. حدّث الصفحة وجرّب تاني.',
            )}
          </p>
        ) : every.length === 0 ? (
          <div className="nw-none">
            <span aria-hidden>
              {/* A coach's own client: the coach and the reader are one person. */}
              {[coachOf(c), me]
                .filter((x) => x !== null)
                .filter(
                  (x, i, all) => all.findIndex((y) => y.id === x.id) === i,
                )
                .map((x) => (
                  <Face key={x.id} who={x} />
                ))}
            </span>
            <h3>{t('Nobody has written anything yet', 'لسه محدش كتب حاجة')}</h3>
            <p>
              {t(
                'The first note is what the next coach will be glad to know.',
                'أول ملاحظة هي اللي المدرب اللي بعدك هيفرح إنه عرفها.',
              )}
            </p>
          </div>
        ) : lost ? (
          <p className="cx-none" role="alert">
            {t(
              'The older notes could not be searched. Try again.',
              'مقدرناش ندوّر في الملاحظات الأقدم. جرّب تاني.',
            )}
          </p>
        ) : !list.length ? (
          <p className="cx-none" role="status">
            {asking
              ? t('Searching', 'بندوّر')
              : t('No note matches.', 'مفيش ملاحظة مطابقة.')}
          </p>
        ) : null}
        <LayoutGroup id="notes">
          <div
            className="nw-cols"
            data-one={by ? '' : undefined}
            data-lead={cols > 1 && shown[0]?.pinned ? cols : undefined}
            style={{ '--cols': cols } as CSSProperties}
          >
            {walls.map((col, i) => (
              <ul key={i}>
                <AnimatePresence initial={false} mode="popLayout">
                  {col.map((x) => (
                    <motion.li
                      key={x.id}
                      layout="position"
                      layoutId={`nw-${x.id}`}
                      style={hue(c.people[x.by] ?? null)}
                      data-pin={x.pinned ? '' : undefined}
                      data-id={x.id}
                      initial={{ opacity: 0, y: 26, scale: 0.96 }}
                      animate={{
                        opacity: open === x.id ? 0 : 1,
                        y: 0,
                        scale: 1,
                      }}
                      exit={{
                        opacity: 0,
                        scale: 0.92,
                        transition: { duration: 0.16 },
                      }}
                      transition={SPRING}
                    >
                      <Face
                        who={c.people[x.by] ?? { name: call(x.by), look: null }}
                      />
                      <button
                        type="button"
                        className="nw-note"
                        onClick={() => setOpen(x.id)}
                      >
                        <span className="nw-who">
                          <b>
                            <bdi>{call(x.by)}</bdi>
                          </b>
                          <small>
                            {date(x.on, 'long')}
                            {x.edited ? ` · ${t('edited', 'اتعدلت')}` : ''}
                          </small>
                        </span>
                        <span className="nw-text" dir="auto">
                          {mark(x.text)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="nw-pinned"
                        aria-pressed={!!x.pinned}
                        aria-label={
                          x.pinned ? t('Unpin', 'فك التثبيت') : t('Pin', 'ثبّت')
                        }
                        onClick={() =>
                          void act(
                            () => port.pinNote(x.id, !x.pinned),
                            pinned(x.id, !x.pinned),
                          ).then((r) =>
                            /* A pin can be pressed twice without harm, so there is nothing to check first. */
                            setFailed(r.ok ? null : { ok: false, why: r.why }),
                          )
                        }
                      >
                        {x.pinned ? (
                          <Pin size={16} aria-hidden fill="currentColor" />
                        ) : (
                          <Pin size={16} aria-hidden />
                        )}
                      </button>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            ))}
          </div>
          <Reader
            x={now}
            c={c}
            close={() => setOpen(null)}
            {...{ call, role }}
          />
        </LayoutGroup>
        {list.length > many ? (
          <button
            type="button"
            className="cx-soft"
            onClick={() => setMany(many + 12)}
          >
            {t(
              `Show older notes (${n(list.length - many)})`,
              `اعرض الأقدم (${n(list.length - many)})`,
            )}
          </button>
        ) : (
          more &&
          !word && (
            <button
              type="button"
              className="cx-soft"
              disabled={fetching}
              onClick={() => void further()}
            >
              {fetching
                ? t('Reading older notes', 'بنقرا الأقدم')
                : t('Show older notes', 'اعرض الأقدم')}
            </button>
          )
        )}
      </section>
    </div>
  );
}
/** The note itself, come closer. It is read, corrected, pinned and deleted here. */
function Reader({
  x,
  c,
  close,
  call,
  role,
}: {
  x: Note | null;
  c: Client;
  close: () => void;
  call: (n: string) => string;
  role: (n: string) => string | null;
}) {
  const { t, date, time, ar, lang, why } = useSay(),
    { port, act, look } = useFile(),
    /* What the note said when the pencil was taken. */
    [base, setBase] = useState(''),
    [theirs, setTheirs] = useState<string | null>(null),
    [v, setV] = useState<string | null>(null),
    [sure, setSure] = useState<null | 'drop' | 'leave'>(null),
    [busy, setBusy] = useState(false),
    [bad, setBad] = useState<Extract<Done, { ok: false }> | null>(null),
    id = useId(),
    key = x?.id,
    mine = !!x && (port.mayEdit?.(x) ?? true),
    drop = port.dropNote;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- another note, a fresh sheet
    setV(null);
    setSure(null);
    setBad(null);
    setBusy(false);
    setTheirs(null);
  }, [key]);
  const out = () =>
    v !== null && x && v !== x.text && sure !== 'leave'
      ? setSure('leave')
      : close();
  const run = async (f: () => Promise<Done>, did: Proof, then?: () => void) => {
    if (busy) return;
    setBusy(true);
    const done = await (bad?.again?.() ?? act(f, did));
    setBusy(false);
    if (done.ok) {
      setBad(null);
      then?.();
    } else setBad(done);
  };
  /* The server keeps the last text it is given. So before ours goes, one look: did somebody else rewrite it since? */
  const save = async () => {
    if (!x || v === null || busy) return;
    if (!bad?.again) {
      setBusy(true);
      const now = (await look())?.notes.find((n) => n.id === x.id);
      setBusy(false);
      if (now && now.text !== (theirs ?? base)) return setTheirs(now.text);
    }
    await run(
      () => port.editNote(x.id, v),
      edited(x.id, v),
      () => {
        setV(null);
        setTheirs(null);
      },
    );
  };
  return (
    <Dialog.Root open={!!x} onOpenChange={(o) => !o && out()}>
      <AnimatePresence>
        {x && (
          <Dialog.Portal forceMount key="r">
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="nw-veil"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              forceMount
              aria-describedby={undefined}
              onOpenAutoFocus={(e) => {
                e.preventDefault();
                (e.currentTarget as HTMLElement | null)?.focus();
              }}
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                const f = x.id;
                requestAnimationFrame(() =>
                  (
                    document.querySelector<HTMLElement>(
                      `[data-id="${f}"] .nw-note`,
                    ) ??
                    document.querySelector<HTMLElement>('.nw-sheet textarea')
                  )?.focus({ preventScroll: true }),
                );
              }}
            >
              <motion.article
                className="nw-open"
                tabIndex={-1}
                layoutId={`nw-${x.id}`}
                style={hue(c.people[x.by] ?? null)}
                dir={ar ? 'rtl' : 'ltr'}
                lang={lang}
                transition={SPRING}
                exit={{ opacity: 0, transition: { duration: 0.14 } }}
              >
                <Face
                  who={c.people[x.by] ?? { name: call(x.by), look: null }}
                />
                <motion.div layout="position" className="nw-in">
                  <header>
                    <div>
                      <Dialog.Title>
                        <bdi>{call(x.by)}</bdi>
                      </Dialog.Title>
                      <p>
                        {role(x.by) && <>{role(x.by)} · </>}
                        <time dateTime={x.on}>
                          {date(x.on, 'long')}
                          {t(', ', '، ')}
                          {time(x.on)}
                        </time>
                        {x.edited && (
                          <>
                            {' '}
                            ·{' '}
                            {t(
                              `edited ${date(x.edited)}`,
                              `اتعدلت ${date(x.edited)}`,
                            )}
                          </>
                        )}
                      </p>
                    </div>
                    <Dialog.Close
                      className="cd-x"
                      aria-label={t('Close', 'اقفل')}
                    >
                      <X size={18} aria-hidden />
                    </Dialog.Close>
                  </header>
                  {v === null ? (
                    <p className="nw-full" dir="auto">
                      {x.text}
                    </p>
                  ) : (
                    <>
                      <label className="sr-only" htmlFor={id}>
                        {t('Edit note', 'عدّل الملاحظة')}
                      </label>
                      <textarea
                        id={id}
                        dir="auto"
                        autoFocus
                        maxLength={MAX}
                        value={v}
                        onChange={(e) => {
                          setV(e.target.value);
                          setSure(null);
                        }}
                        onKeyDown={(e) => {
                          if (
                            e.defaultPrevented ||
                            e.repeat ||
                            isImeKey(e.nativeEvent) ||
                            e.altKey ||
                            e.shiftKey
                          )
                            return;
                          if (
                            (e.metaKey || e.ctrlKey) &&
                            (e.key === 'Enter' || e.code === 'Enter') &&
                            v.trim() &&
                            v !== x.text
                          ) {
                            e.preventDefault();
                            void save();
                          }
                        }}
                      />
                    </>
                  )}
                  {bad && (
                    <p role="alert" className="cd-bad">
                      {why(
                        bad.why,
                        v === null
                          ? ''
                          : t('Your text is still here.', 'كلامك لسه موجود.'),
                      )}
                    </p>
                  )}
                  {theirs !== null && v !== null && !bad && (
                    <div role="alert" className="nw-theirs">
                      <b>
                        {t(
                          'Somebody rewrote this note while you were typing:',
                          'حد عدّل الملاحظة دي وإنت بتكتب:',
                        )}
                      </b>
                      <q dir="auto">{theirs}</q>
                      <button
                        type="button"
                        className="cx-text"
                        onClick={() => {
                          setV(null);
                          setTheirs(null);
                        }}
                      >
                        {t('Take theirs', 'خد بتاعته')}
                      </button>
                    </div>
                  )}
                  {sure && (
                    <p role="alert" className="nw-sure">
                      {sure === 'leave'
                        ? t(
                            'Leave without saving the change?',
                            'تخرج من غير ما تحفظ التعديل؟',
                          )
                        : x.by === c.me
                          ? t(
                              'Delete this note for everyone?',
                              'تمسح الملاحظة دي عند الكل؟',
                            )
                          : t(
                              `${call(x.by)} wrote it. Delete it for everyone?`,
                              `كاتبها ${call(x.by)}. تمسحها عند الكل؟`,
                            )}
                    </p>
                  )}
                  <footer>
                    {sure === 'drop' ? (
                      <>
                        <button type="button" onClick={() => setSure(null)}>
                          {t('Keep it', 'سيبها')}
                        </button>
                        <button
                          type="button"
                          data-bad
                          disabled={busy}
                          onClick={() =>
                            void run(() => drop!(x.id), gone(x.id), close)
                          }
                        >
                          {bad?.again
                            ? t('Check if it is gone', 'اتأكد اتمسحت ولا لأ')
                            : busy
                              ? t('Deleting', 'بنمسح')
                              : t('Delete note', 'امسح الملاحظة')}
                        </button>
                      </>
                    ) : sure === 'leave' ? (
                      <>
                        <button type="button" onClick={() => setSure(null)}>
                          {t('Keep editing', 'كمّل تعديل')}
                        </button>
                        <button type="button" data-bad onClick={close}>
                          {t('Leave', 'اخرج')}
                        </button>
                      </>
                    ) : v !== null ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            v === x.text ? setV(null) : setSure('leave')
                          }
                        >
                          {t('Cancel', 'إلغاء')}
                        </button>
                        <button
                          type="button"
                          data-go
                          disabled={busy || !v.trim() || v === x.text}
                          onClick={() => void save()}
                        >
                          {bad?.again
                            ? t('Check if it was saved', 'اتأكد اتحفظت ولا لأ')
                            : busy
                              ? t('Saving', 'بنحفظ')
                              : theirs !== null
                                ? t('Save mine instead', 'احفظ بتاعتي بدالها')
                                : t('Save', 'احفظ')}
                        </button>
                      </>
                    ) : (
                      <>
                        {mine && (
                          <button
                            type="button"
                            onClick={() => {
                              setBase(x.text);
                              setV(x.text);
                            }}
                          >
                            <Pencil size={16} aria-hidden />
                            {t('Edit', 'عدّل')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void run(
                              () => port.pinNote(x.id, !x.pinned),
                              pinned(x.id, !x.pinned),
                            )
                          }
                        >
                          {x.pinned ? (
                            <PinOff size={16} aria-hidden />
                          ) : (
                            <Pin size={16} aria-hidden />
                          )}
                          {x.pinned
                            ? t('Unpin', 'فك التثبيت')
                            : t('Pin', 'ثبّت')}
                        </button>
                        {drop && (
                          <button
                            type="button"
                            data-bad
                            onClick={() => setSure('drop')}
                          >
                            <Trash2 size={16} aria-hidden />
                            {t('Delete', 'امسح')}
                          </button>
                        )}
                      </>
                    )}
                  </footer>
                </motion.div>
              </motion.article>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
