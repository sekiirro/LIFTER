'use client';

/* eslint react-hooks/set-state-in-effect: off --
   Measured layout, drags and movement read and write the page itself, before it is painted. The rules are about code
   the React compiler may rewrite, and it leaves these components as they are. */

/* How this coach works: their keys, the numbers they usually write, the sets of numbers they gave a name, and what they
   think of an exercise. Everything the lab has noticed is listed here, says where it comes from, and can be taken away. */
import { Dialog } from 'radix-ui';
import { Heart, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  judge,
  give,
  isSingle,
  keyFor,
  keyParts,
  pressOf,
  type Verdict,
} from '../../lib/workout-lab/shortcuts';
import { askAbout, type Preset } from '../../lib/workout-lab/taste';
import { newId } from '../../lib/workout-lab/ops';
import type { Range } from '../../lib/workout-lab/types';
import { HABIT, notFor, presets, say } from './actions';
import { EXERCISES } from './data/library';
import { commands, FIXED, GROUPS, RESERVED, type Do } from './keys';
import { readCell } from './Num';
import { exercise, useLab, useLabStore, type WindowTab } from './store';
import { look } from './suggest';
import { cx, Tip, useKey } from './ui';
import { numbersText, rangeText, restText, rirText } from './words';
import { Suggestions } from './Write';

const Kbd = ({ keys }: { keys: string }) => (
  <span className="ec-kbd" dir="ltr">
    {keyParts(keys).map((k, i) => (
      <kbd key={i}>{k}</kbd>
    ))}
  </span>
);
function Switch({
  on,
  onValue,
  label,
  children,
}: {
  on: boolean;
  onValue: (on: boolean) => void;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <label className="ec-switch">
      <span>
        <b>{label}</b>
        {children && <small>{children}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => onValue(e.target.checked)}
      />
      <i aria-hidden />
    </label>
  );
}

/* ================= keys ================= */
function Keys({
  asking,
  onAsk,
}: {
  asking: string | null;
  onAsk: (id: string | null) => void;
}) {
  const lab = useLabStore();
  const { locale } = lab.get();
  const t = lab.t;
  const mine = useLab((s) => s.mine);
  const list = commands(locale, lab.get().template);
  const [no, setNo] = useState<{
    id: string;
    key: string;
    verdict: Exclude<Verdict<Do>, { ok: true }>;
  } | null>(null);
  const put = (id: string, key: string | null) => {
    lab.mine({ keys: give(id, key, list, lab.get().mine.keys) });
    setNo(null);
    onAsk(null);
  };
  const heard = (e: React.KeyboardEvent, id: string) => {
    if (asking !== id) return;
    e.stopPropagation();
    if (e.key === 'Tab') return onAsk(null);
    e.preventDefault();
    if (e.key === 'Escape') {
      setNo(null);
      return onAsk(null);
    }
    const key = pressOf(e.nativeEvent);
    if (!key) return;
    const verdict = judge(id, key, list, mine.keys, RESERVED);
    if (verdict.ok) put(id, key);
    else setNo({ id, key, verdict });
  };
  return (
    <>
      <Switch
        label={t('حروف لوحدها', 'Letters on their own')}
        on={mine.singles}
        onValue={(singles) => lab.mine({ singles })}
      >
        {t(
          'زي R للتبديل. لو بتدوس عليها بالغلط اقفلها، والباقي يفضل شغال.',
          'Like R for replace. If you press them by mistake turn them off; the rest keep working.',
        )}
      </Switch>
      <div className="ec-keys-cols">
        {GROUPS.map((g) => (
          <section key={g.id}>
            <h3>{g[locale]}</h3>
            <ul>
              {list
                .filter((c) => c.group === g.id)
                .map((c) => {
                  const key = keyFor(c, mine.keys),
                    rests = key && isSingle(key) && !mine.singles,
                    on = asking === c.id,
                    bad = no?.id === c.id ? no : null,
                    changed = c.id in mine.keys;
                  return (
                    <li key={c.id} data-asking={on ? '' : undefined}>
                      <p>
                        <span>{c[locale]}</span>
                        {changed && !on && (
                          <button
                            type="button"
                            className="ec-icon ec-key-back"
                            aria-label={t(
                              `رجّع اختصار ${c.ar} زي ما كان`,
                              `Put back the usual key for ${c.en}`,
                            )}
                            title={
                              c.key
                                ? keyParts(c.key).join(' ')
                                : t('من غير', 'none')
                            }
                            onClick={() => put(c.id, c.key || null)}
                          >
                            <RotateCcw size={13} aria-hidden />
                          </button>
                        )}
                        {on && key && (
                          <button
                            type="button"
                            className="ec-icon ec-key-back"
                            aria-label={t(
                              `شيل اختصار ${c.ar}`,
                              `Remove the key for ${c.en}`,
                            )}
                            onPointerDown={(e) => e.preventDefault()}
                            onClick={() => put(c.id, null)}
                          >
                            <X size={13} aria-hidden />
                          </button>
                        )}
                        <button
                          type="button"
                          className="ec-key"
                          data-none={key ? undefined : ''}
                          data-rests={rests ? '' : undefined}
                          onClick={(e) => {
                            setNo(null);
                            e.currentTarget.focus();
                            onAsk(on ? null : c.id);
                          }}
                          onKeyDown={(e) => heard(e, c.id)}
                          onBlur={(e) => {
                            if (
                              on &&
                              !e.currentTarget
                                .closest('li')
                                ?.contains(e.relatedTarget)
                            ) {
                              onAsk(null);
                              setNo(null);
                            }
                          }}
                        >
                          <span className="sr-only">{c[locale]}: </span>
                          {on ? (
                            <em>
                              {bad ? (
                                <Kbd keys={bad.key} />
                              ) : (
                                t('اضغط المفتاح', 'Press a key')
                              )}
                            </em>
                          ) : key ? (
                            <Kbd keys={key} />
                          ) : (
                            <em>{t('من غير', 'none')}</em>
                          )}
                          {!on && (
                            <span className="sr-only">
                              . {t('دوس وغيّره', 'Press to change it')}
                            </span>
                          )}
                        </button>
                      </p>
                      {bad && (
                        <p className="ec-key-no" role="alert">
                          {bad.verdict.why === 'reserved' ? (
                            t(
                              `المفتاح ده بتاع ${bad.verdict.by.ar}. جرّب غيره`,
                              `That one belongs to ${bad.verdict.by.en}. Try another`,
                            )
                          ) : (
                            <>
                              {t(
                                `ده بتاع «${bad.verdict.by.ar}»`,
                                `“${bad.verdict.by.en}” has that one`,
                              )}{' '}
                              <button
                                type="button"
                                onClick={() => put(c.id, bad.key)}
                              >
                                {t('خده منها', 'Take it')}
                              </button>
                            </>
                          )}
                        </p>
                      )}
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
        <section>
          <h3>{t('الكتابة، ومبتتغيرش', 'Writing, and these stay')}</h3>
          <ul>
            {FIXED.map((f) => (
              <li key={f.en}>
                <p>
                  <span>{f[locale]}</span>
                  <Kbd keys={f.keys} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <footer>
        <p>
          {t(
            'اضغط Shift ثانية وهتشوف الاختصارات على الأزرار.',
            'Hold Shift for a moment and the keys appear on the controls.',
          )}
        </p>
        {Object.keys(mine.keys).length > 0 && (
          <button
            type="button"
            className="ec-text"
            onClick={() => lab.mine({ keys: {} })}
          >
            {t('رجّع كل المفاتيح', 'Put all keys back')}
          </button>
        )}
      </footer>
    </>
  );
}

/* ================= usual numbers ================= */
function Usuals() {
  const lab = useLabStore();
  const { locale } = lab.get();
  const t = lab.t;
  const mine = useLab((s) => s.mine);
  useLab((s) => s.versions);
  const list = mine.learn
    ? EXERCISES.flatMap((e) => {
        const u = lab.usual(e.id);
        return u && u.times >= HABIT ? [{ e, u }] : [];
      }).sort(
        (a, b) =>
          b.u.times / b.u.of - a.u.times / a.u.of || b.u.times - a.u.times,
      )
    : [];
  return (
    <>
      <Switch
        label={t('قدّملي أرقامي المعتادة', 'Offer my usual numbers')}
        on={mine.learn}
        onValue={(learn) => lab.mine({ learn })}
      >
        {t(
          'من خططك المنشورة بس. بتظهر باهتة بعد اسم التمرين، وTab ياخدها. مفيش حاجة بتتكتب لوحدها.',
          'From your published plans only. They appear faintly after the name, and Tab takes them. Nothing is written by itself.',
        )}
      </Switch>
      {mine.learn &&
        (list.length ? (
          <ul className="ec-mine-list">
            {list.map(({ e, u }) => (
              <li key={e.id}>
                <span dir="auto">{e[locale]}</span>
                <b>
                  <bdi>{numbersText(u, locale)}</bdi>
                </b>
                <small>
                  {t(
                    `${u.times} من آخر ${u.of}`,
                    `${u.times} of the last ${u.of}`,
                  )}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ec-calc-say">
            {t(
              `لسه مفيش تمرين كتبته بنفس الأرقام ${HABIT} مرات.`,
              `No exercise has the same numbers ${HABIT} times yet.`,
            )}
          </p>
        ))}
    </>
  );
}

/* ================= named sets ================= */
function PresetRow({
  n,
  onChange,
  onRemove,
  fresh,
}: {
  n: Preset;
  onChange: (n: Preset) => void;
  onRemove: () => void;
  fresh: boolean;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const cell = (
    field: 'sets' | 'reps' | 'rir' | 'rest',
    value: string,
    hint: string,
  ) => (
    <label>
      <small>
        {field === 'sets'
          ? t('مجموعات', 'Sets')
          : field === 'reps'
            ? t('عدّات', 'Reps')
            : field === 'rir'
              ? 'RIR'
              : t('راحة', 'Rest')}
      </small>
      <input
        key={value}
        defaultValue={value}
        dir="ltr"
        autoComplete="off"
        placeholder={hint}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.currentTarget.value = value;
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          const text = e.target.value;
          if (text === value) return;
          const r = readCell(field, text, Boolean(n.seconds));
          if (!r) {
            e.target.value = value;
            return;
          }
          if (field === 'sets')
            return onChange({ ...n, sets: (r.value as number | null) || null });
          if (field === 'rir')
            return onChange({ ...n, rir: r.value as number | number[] | null });
          if (field === 'rest')
            return onChange({ ...n, rest: r.value as number | null });
          const timed = r.unit ? r.unit === 'seconds' : Boolean(n.seconds);
          onChange({
            ...n,
            reps: timed ? null : (r.value as Range | null),
            seconds: timed ? (r.value as Range | null) : null,
          });
        }}
      />
    </label>
  );
  return (
    <li className="ec-preset">
      <label>
        <small>{t('الاسم', 'Name')}</small>
        <input
          defaultValue={n.name}
          key={n.name}
          dir="auto"
          maxLength={24}
          autoFocus={fresh}
          placeholder={t('سمّيها', 'Name it')}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = n.name;
              e.currentTarget.blur();
            }
          }}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name !== n.name) onChange({ ...n, name });
          }}
        />
      </label>
      {cell('sets', n.sets ? String(n.sets) : '', '–')}
      {cell(
        'reps',
        `${rangeText(n.seconds ?? n.reps)}${n.seconds ? t('ث', 's') : ''}`,
        '–',
      )}
      {cell('rir', rirText(n.rir), '–')}
      {cell('rest', n.rest === null ? '' : restText(n.rest), '–')}
      <button
        type="button"
        className="ec-icon"
        aria-label={t(
          `شيل ${n.name || 'المجموعة دي'}`,
          `Remove ${n.name || 'this one'}`,
        )}
        onClick={onRemove}
      >
        <X size={15} aria-hidden />
      </button>
    </li>
  );
}
function Sets() {
  const lab = useLabStore();
  const t = lab.t;
  const kept = useLab((s) => s.mine.presets);
  const list = presets(lab);
  const put = (next: Preset[]) => lab.mine({ presets: next });
  return (
    <>
      <p className="ec-calc-say">
        {t(
          `اكتب الاسم بعد التمرين، مثلاً «بنش مايل ${list[0]?.name || 'قوة'}»، أو اديها لتمارين مختارة من القايمة. اللي تكتبه بإيدك بيكسب.`,
          `Write the name after an exercise, like “incline press ${(list[0]?.name || 'strength').toLowerCase()}”, or give it to chosen exercises from the menu. What you type yourself wins.`,
        )}
      </p>
      <ul className="ec-presets">
        {list.map((n, i) => (
          <PresetRow
            key={n.id}
            n={n}
            fresh={!n.name && i === list.length - 1}
            onChange={(next) =>
              put(list.map((x) => (x.id === n.id ? next : x)))
            }
            onRemove={() => put(list.filter((x) => x.id !== n.id))}
          />
        ))}
      </ul>
      <footer>
        <button
          type="button"
          className="ec-text"
          onClick={() =>
            put([
              ...list,
              {
                id: newId(),
                name: '',
                sets: 3,
                reps: { min: 8, max: 12 },
                rir: null,
                rest: null,
              },
            ])
          }
        >
          <Plus size={15} aria-hidden />
          {t('أرقام جديدة', 'New set of numbers')}
        </button>
        {kept && (
          <button
            type="button"
            className="ec-text"
            onClick={() => lab.mine({ presets: null })}
          >
            {t('رجّع التلاتة الأصليين', 'Put the first three back')}
          </button>
        )}
      </footer>
    </>
  );
}

/* ================= likes ================= */
function Likes() {
  const lab = useLabStore();
  const { locale, client, template } = lab.get();
  const t = lab.t;
  const mine = useLab((s) => s.mine);
  const [text, setText] = useState(''),
    [active, setActive] = useState(0);
  const found = useMemo(
    () => (text.trim() ? look(lab, text, 6).hits : []),
    [text, lab],
  );
  const { taste } = mine;
  const wait = askAbout(taste),
    no = mine.notFor[client.id] ?? [];
  const list = (
    title: string,
    ids: readonly string[],
    back: string,
    onBack: (id: string) => void,
    none: string,
  ) => (
    <section>
      <h3>{title}</h3>
      {ids.length ? (
        <ul>
          {ids.map((id) => (
            <li key={id}>
              <p>
                <span dir="auto">{exercise(id)[locale]}</span>
                <button
                  type="button"
                  className="ec-icon"
                  aria-label={`${back}: ${exercise(id)[locale]}`}
                  title={back}
                  onClick={() => onBack(id)}
                >
                  <X size={14} aria-hidden />
                </button>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ec-calc-say">{none}</p>
      )}
    </section>
  );
  return (
    <>
      {wait.map((id) => (
        <div key={id} className="ec-wait">
          <p>
            {t(
              `بدّلت «${exercise(id).ar}» ${taste.swapped[id]} مرات. نبطّل نقترحه؟`,
              `You swapped “${exercise(id).en}” ${taste.swapped[id]} times. Stop suggesting it?`,
            )}
          </p>
          <button
            type="button"
            className="ec-text"
            onClick={() => say(lab, id, 'hide', true)}
          >
            {t('أيوه', 'Yes')}
          </button>
          <button
            type="button"
            className="ec-text"
            onClick={() =>
              lab.mine({
                taste: { ...taste, dismissed: [...taste.dismissed, id] },
              })
            }
          >
            {t('لأ', 'No')}
          </button>
        </div>
      ))}
      <div className="ec-own-find">
        <input
          className="ec-side-find"
          value={text}
          dir="auto"
          autoComplete="off"
          placeholder={t(
            'دوّر على تمرين تقول رأيك فيه',
            'Find an exercise to say what you think of it',
          )}
          aria-label={t('دوّر على تمرين', 'Find an exercise')}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !text) return;
            e.stopPropagation();
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive(Math.min(found.length - 1, active + 1));
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive(Math.max(0, active - 1));
            }
            if (e.key === 'Enter' && found[active]) {
              say(lab, found[active].entry.id, 'like', true);
              setText('');
            }
            if (e.key === 'Escape') setText('');
          }}
        />
        {found.length > 0 && (
          <Suggestions
            id="ec-mine-found"
            lab={lab}
            found={found}
            active={active}
            onActive={setActive}
            onPick={(e) => {
              say(lab, e.id, 'like', true);
              setText('');
            }}
            extra={(e) => (
              <span className="ec-think">
                <button
                  type="button"
                  tabIndex={-1}
                  title={t('بحبه', 'I like it')}
                  aria-label={t(`بحب ${e.ar}`, `I like ${e.en}`)}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    say(lab, e.id, 'like', true);
                    setText('');
                  }}
                >
                  <Heart size={15} aria-hidden />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  title={t('متقترحوش', 'Do not suggest it')}
                  aria-label={t(`متقترحش ${e.ar}`, `Do not suggest ${e.en}`)}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    say(lab, e.id, 'hide', true);
                    setText('');
                  }}
                >
                  <X size={15} aria-hidden />
                </button>
              </span>
            )}
          />
        )}
      </div>
      <div className="ec-keys-cols">
        {list(
          t('بتحبهم، بيتقدّموا الأول', 'You like these; they come first'),
          taste.liked,
          t('شيله من هنا', 'Take it off the list'),
          (id) => say(lab, id, 'like', false),
          t(
            'لسه مفيش. من قايمة أي تمرين: «رأيك فيه».',
            'None yet. In any exercise’s menu: “What you think of it”.',
          ),
        )}
        {list(
          t('متقترحهمش', 'Not suggested'),
          taste.hidden,
          t('رجّعه للاقتراحات', 'Suggest it again'),
          (id) => say(lab, id, 'hide', false),
          t(
            'لسه مفيش. لو كتبت اسم التمرين هتلاقيه برضه.',
            'None yet. You still find them by writing the name.',
          ),
        )}
        {!template &&
          list(
            t(`مش مناسبين لـ ${client.first.ar}`, `Not for ${client.first.en}`),
            no,
            t('رجّعه للاقتراحات', 'Suggest it again'),
            (id) => notFor(lab, id, false),
            t('ده للعميل ده بس.', 'This is for this client only.'),
          )}
      </div>
    </>
  );
}

const TABS: { id: WindowTab; ar: string; en: string }[] = [
  { id: 'keys', ar: 'الاختصارات', en: 'Shortcuts' },
  { id: 'numbers', ar: 'أرقامك المعتادة', en: 'Usual numbers' },
  { id: 'sets', ar: 'أرقام جاهزة', en: 'Number sets' },
  { id: 'taste', ar: 'بتحب ومبتحبش', en: 'Likes and dislikes' },
];

export function MineButton() {
  const lab = useLabStore();
  const t = lab.t;
  const waits = useLab((s) => askAbout(s.mine.taste).length > 0);
  const key = useKey('mine');
  const label = t(
    'طريقتك: الاختصارات والأرقام واللي بتحبه',
    'Your way: shortcuts, numbers and likes',
  );
  return (
    <Tip text={label} cmd="mine">
      <button
        type="button"
        className="ec-icon ec-keys-open"
        data-key={key}
        data-waits={waits ? '' : undefined}
        aria-label={label}
        onClick={() => lab.set({ window: waits ? 'taste' : 'keys' })}
      >
        <SlidersHorizontal size={18} aria-hidden />
      </button>
    </Tip>
  );
}
export function MineWindow({ phone }: { phone?: boolean }) {
  const lab = useLabStore();
  const { locale } = lab.get();
  const t = lab.t;
  const at = useLab((s) => s.window);
  const [asking, setAsking] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const tabs = phone ? TABS.filter((x) => x.id !== 'keys') : TABS;
  const tab = at === 'keys' && phone ? 'sets' : at;
  useEffect(() => {
    setAsking(null);
    body.current?.scrollTo(0, 0);
  }, [tab]);
  return (
    <Dialog.Root
      open={at !== null}
      onOpenChange={(o) => {
        if (!o) lab.set({ window: null });
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="ec-veil" />
        <Dialog.Content
          className={cx('ec-keys', phone && 'ec-keys-phone')}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          lang={locale}
          aria-describedby={undefined}
          onEscapeKeyDown={(e) => {
            if (
              asking ||
              (document.activeElement as HTMLElement | null)?.matches(
                '.ec-preset input',
              )
            )
              e.preventDefault();
          }}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)
              ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
              ?.focus();
          }}
        >
          <header>
            <Dialog.Title>
              {t('طريقتك في الشغل', 'Your way of working')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="ec-icon"
                aria-label={t('اقفل', 'Close')}
              >
                <X size={18} aria-hidden />
              </button>
            </Dialog.Close>
          </header>
          <div
            className="ec-keys-tabs"
            role="tablist"
            aria-label={t('طريقتك في الشغل', 'Your way of working')}
          >
            {tabs.map((x, i) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={x.id === tab}
                tabIndex={x.id === tab ? 0 : -1}
                onClick={() => lab.set({ window: x.id })}
                onKeyDown={(e) => {
                  const by =
                    (e.key === 'ArrowRight'
                      ? 1
                      : e.key === 'ArrowLeft'
                        ? -1
                        : 0) * (locale === 'ar' ? -1 : 1);
                  if (!by) return;
                  e.preventDefault();
                  const next = tabs[(i + by + tabs.length) % tabs.length]!;
                  lab.set({ window: next.id });
                  (
                    e.currentTarget.parentElement?.children[
                      tabs.indexOf(next)
                    ] as HTMLElement | undefined
                  )?.focus();
                }}
              >
                {x[locale]}
              </button>
            ))}
          </div>
          <div ref={body} className="ec-keys-in" role="tabpanel" data-tab={tab}>
            {tab === 'keys' ? (
              <Keys asking={asking} onAsk={setAsking} />
            ) : tab === 'numbers' ? (
              <Usuals />
            ) : tab === 'sets' ? (
              <Sets />
            ) : tab === 'taste' ? (
              <Likes />
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
