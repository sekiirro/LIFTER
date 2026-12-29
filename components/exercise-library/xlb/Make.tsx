'use client';

/** A new exercise in five steps. The first is its name; the name answers as many of the others as it can. One step is open at a time. */
import { ArrowLeft, Check, LoaderCircle } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  EQUIPMENT,
  type Equipment,
  type Exercise,
  type Muscle,
  type Prescription,
} from '../../../lib/exercise-catalog/types';
import { EQUIPMENT_NAMES } from '../../../lib/exercise-catalog/vocabulary';
import { fold } from '../../../lib/exercise-catalog/search';
import { Glyph } from './glyphs';
import {
  NUMBER_FIELDS,
  arabicName,
  factsOf,
  parseNumber,
  withNumber,
  writeNumber,
  type NumberField,
} from './model';
import { MuscleChooser, MusclesSentence, Row, Say, useBody } from './parts';
import { useLibrary } from './store';

/** The movement of an exercise nobody has written before. */
const NEW = 'new';

/** Which movement it is: the likely ones, any other by typing, or a new one. */
function MovementPicker({
  likely,
  now,
  fresh,
  onPick,
  onClose,
}: {
  likely: readonly string[];
  now: string | null;
  fresh: string;
  onPick: (code: string) => void;
  onClose: (() => void) | null;
}) {
  const { t, locale, catalogue, open } = useLibrary();
  const [q, setQ] = useState('');
  const all = useMemo(() => {
    const count = new Map<string, number>();
    for (const e of open)
      count.set(e.movement, (count.get(e.movement) ?? 0) + 1);
    return Object.keys(catalogue?.movements ?? {}).sort(
      (a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0),
    );
  }, [catalogue, open]);
  const f = fold(q);
  const shown = f
    ? all
        .filter((m) => {
          const n = catalogue?.movements[m];
          return !!n && (fold(n.en).includes(f) || fold(n.ar).includes(f));
        })
        .slice(0, 12)
    : [...new Set([...likely, ...all])].slice(0, 8);
  return (
    <div
      className="xlb-which"
      onKeyDown={(k) => {
        if (k.key !== 'Escape' || !onClose) return;
        k.preventDefault();
        k.stopPropagation();
        onClose();
      }}
    >
      <div className="xlb-options-row">
        {shown.map((m) => (
          <button
            key={m}
            type="button"
            className="xlb-option"
            aria-pressed={m === now}
            onClick={() => onPick(m)}
          >
            {catalogue?.movements[m]?.[locale]}
          </button>
        ))}
      </div>
      <div className="xlb-which-else">
        <input
          className="xlb-input"
          value={q}
          onChange={(c) => setQ(c.target.value)}
          onKeyDown={(k) => {
            if (k.key !== 'Enter') return;
            k.preventDefault();
            if (f && shown[0]) onPick(shown[0]);
          }}
          placeholder={t.findMovement}
          aria-label={t.findMovement}
          autoComplete="off"
        />
        {fresh && (
          <button
            type="button"
            className="xlb-second"
            onClick={() => onPick(NEW)}
          >
            {t.newMovement(fresh)}
          </button>
        )}
      </div>
    </div>
  );
}

type StepName = 'name' | 'movement' | 'tool' | 'muscles' | 'numbers';
/** guess: read from the name, not yet looked at by a person. */
type State = 'open' | 'done' | 'guess' | 'empty' | 'wait';

/** One step: its number, what it asks, and either the choices or the answer. */
function Step({
  n,
  id,
  title,
  ask,
  state,
  answer,
  note,
  action,
  onAction,
  children,
}: {
  n: number;
  id: StepName;
  title: string;
  ask?: string;
  state: State;
  answer?: ReactNode;
  note?: ReactNode;
  action?: string;
  onAction?: () => void;
  children?: ReactNode;
}) {
  return (
    <li
      className="xlb-step"
      data-step={id}
      data-state={state}
      aria-current={state === 'open' ? 'step' : undefined}
    >
      <span className="xlb-step-mark" aria-hidden="true">
        {state === 'done' ? <Check size={16} strokeWidth={2.4} /> : n}
      </span>
      <div className="xlb-step-in">
        <div className="xlb-step-head">
          <h2>{title}</h2>
          {state !== 'open' && answer && (
            <div className="xlb-step-answer">{answer}</div>
          )}
          {state !== 'open' && note && <p className="xlb-step-note">{note}</p>}
          {state === 'open' && ask && <p className="xlb-step-ask">{ask}</p>}
          {state !== 'open' && action && (
            <button type="button" className="xlb-second" onClick={onAction}>
              {action}
              <span className="xlb-sr"> {title}</span>
            </button>
          )}
        </div>
        {children && state === 'open' && (
          <div className="xlb-step-body">{children}</div>
        )}
      </div>
    </li>
  );
}

const NONE: Prescription = {
  sets: null,
  reps: null,
  seconds: null,
  rir: [],
  rest: null,
};

export function Make({
  start,
  onBack,
  onMade,
}: {
  start: string;
  onBack: () => void;
  onMade: (e: Exercise) => void;
}) {
  const {
    t,
    locale,
    everything,
    open,
    catalogue,
    create,
    workspace,
    port,
    draft,
    setDraft,
  } = useLibrary();
  const body = useBody();
  /* What was searched for and not found becomes the name. Otherwise it goes on from where it was left. */
  const arabic = /[\u0600-\u06ff]/.test(start);
  const from = start ? null : draft;
  const [en, setEn] = useState(from?.en ?? (arabic ? '' : start));
  const [ar, setAr] = useState(from?.ar ?? (arabic ? start : ''));
  const [movement, setMovement] = useState<string | null>(
    from?.movement ?? null,
  );
  const [equipment, setEquipment] = useState<Equipment | null>(
    from?.equipment ?? null,
  );
  const [muscles, setMuscles] = useState<{
    primary: Muscle | null;
    secondary: Muscle[];
  } | null>(from?.muscles ?? null);
  /** The step a person opened. Otherwise the first one the name did not answer. */
  const [asking, setAsking] = useState<Exclude<StepName, 'name'> | null>(null);
  /** The name is being written. Once the person moves on it is one line, like every answered step. */
  const [writing, setWriting] = useState(true);
  const [different, setDifferent] = useState<string | null>(null);
  const [numbers, setNumbers] = useState<Record<NumberField, string>>(
    from?.numbers ?? { sets: '', reps: '', rir: '', rest: '' },
  );
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const input = useRef<HTMLTextAreaElement>(null);
  /* A long name wraps inside its field. */
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.blockSize = '0';
    el.style.blockSize = `${el.scrollHeight}px`;
  }, [en]);
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  const written = !!(
    en.trim() ||
    ar.trim() ||
    movement ||
    equipment ||
    muscles ||
    Object.values(numbers).some(Boolean)
  );
  useEffect(() => {
    setDraft(
      written && state !== 'busy'
        ? { en, ar, movement, equipment, muscles, numbers }
        : null,
    );
  }, [written, state, en, ar, movement, equipment, muscles, numbers, setDraft]);
  const over = () => {
    setEn('');
    setAr('');
    setMovement(null);
    setEquipment(null);
    setMuscles(null);
    setAsking(null);
    setWriting(true);
    setShown(false);
    setNumbers({ sets: '', reps: '', rir: '', rest: '' });
    setTried(false);
    setState('idle');
    input.current?.focus();
  };

  const d = useMemo(() => everything.describe(en || ar), [everything, en, ar]);
  const is = movement ?? d.movement;
  /* Half a word can be anything. The page asks, and lights a guess, only once the typing rests. */
  const named = (en.trim() || ar.trim()).length > 2;
  const [rested, setRested] = useState(true);
  const [shown, setShown] = useState(named);
  useEffect(() => {
    const id = setTimeout(() => (setRested(true), setShown(named)), 650);
    return () => clearTimeout(id);
  }, [en, ar, named]);
  const family = useMemo(
    () => open.filter((e) => e.movement === is),
    [open, is],
  );
  const tool = equipment ?? d.equipment[0] ?? null;
  const lead = family.find((e) => e.equipment[0] === tool) ?? family[0];
  const trained = muscles ?? {
    primary: lead?.primary ?? d.primary,
    secondary: lead?.secondary ?? d.secondary,
  };
  /* What is left of the name without its tool and its differing words. */
  const fresh = useMemo(
    () =>
      en
        .trim()
        .split(/\s+/)
        .filter(
          (w) =>
            w &&
            !fold(w)
              .split(' ')
              .every((x) => d.aside.includes(x)),
        )
        .join(' ') || en.trim(),
    [en, d.aside],
  );
  /* A nickname that is taken may still be meant for another exercise. A name that is taken may not. */
  const same =
    d.same[0] && (d.taken || different !== d.same[0].key) ? d.same[0] : null;
  /* The Arabic name is read by itself: a new English one must not hide that it is there already. */
  const inArabic = useMemo(
    () => (en.trim() && ar.trim() ? everything.describe(ar).same[0] : null),
    [everything, en, ar],
  );
  const alike = inArabic ?? d.repeats[0];
  const twin = !same && alike && different !== alike.key ? alike : null;
  const missing = [
    !en.trim() && t.needs.name,
    !is && t.needs.movement,
    !tool && t.needs.equipment,
    !trained.primary && t.needs.muscle,
  ].filter((x): x is string => !!x);
  const parsed = NUMBER_FIELDS.map(
    (f) => [f, parseNumber(f, numbers[f])] as const,
  );
  const bad = parsed.find(([, r]) => !r.ok);

  const it: Exercise = useMemo(
    () => ({
      key: 'new',
      id: 'new',
      version: 1,
      en: en.trim(),
      ar: ar.trim() || null,
      aliases: [],
      movement: is ?? 'new',
      primary: trained.primary,
      secondary: trained.secondary,
      region: muscles ? null : (lead?.region ?? null),
      equipment: tool ? [tool] : [],
      traits: d.traits,
      perSide: d.traits.includes('single_arm'),
      kind: 'strength',
      defaults: NONE,
      alternatives: [],
      notes: null,
      video: null,
      state: 'active',
      ask: [],
      workspace:
        workspace && !port.owns ? workspace.id : (workspace?.id ?? null),
    }),
    [
      en,
      ar,
      is,
      trained.primary,
      trained.secondary,
      muscles,
      lead,
      tool,
      d.traits,
      workspace,
      port.owns,
    ],
  );
  /* ---------------------------------------------------------------- the steps */
  const next = rested
    ? (!is && 'movement') ||
      (!tool && 'tool') ||
      (!trained.primary && 'muscles') ||
      null
    : null;
  const current = same || twin ? null : (asking ?? next);
  const choosing = current === 'muscles';
  const stateOf = (
    id: 'movement' | 'tool' | 'muscles',
    has: boolean,
    mine: boolean,
  ): State =>
    current === id ? 'open' : !has ? 'empty' : mine ? 'done' : 'guess';
  const facts = factsOf(d.traits, catalogue?.traits ?? {}, locale);
  const near =
    same || twin || !is || is === NEW || !tool
      ? []
      : family.filter((e) => e.equipment[0] === tool).slice(0, 3);
  const offered =
    catalogue && !ar.trim() && is && is !== NEW
      ? arabicName(is, tool, d.traits, catalogue)
      : null;
  const ready = !missing.length && !bad;
  /* An answer moves the person on: to the next question, or to the button when none is left. */
  const form = useRef<HTMLFormElement>(null);
  const moved = useRef(false);
  const onward = () => {
    moved.current = true;
    setAsking(null);
    if (en.trim()) setWriting(false);
  };
  const open_ = (id: Exclude<StepName, 'name'>) => {
    moved.current = true;
    setAsking(id);
    if (en.trim()) setWriting(false);
  };
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const at = form.current?.querySelector<HTMLElement>(
      writing
        ? '.xlb-make-name'
        : current
          ? `[data-step="${current}"] .xlb-step-body :is([aria-checked=true], [aria-pressed=true], button, input)`
          : '[type=submit]',
    );
    at?.focus({ preventScroll: true });
    if (current && !writing)
      form.current?.querySelector(`[data-step="${current}"]`)?.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
  }, [current, writing, movement, equipment, muscles]);
  useEffect(() => {
    if (!choosing) body.point((en || ar) && (is || rested) ? it : null);
  }, [it, body, choosing, en, ar, is, rested]);
  useEffect(() => () => body.point(null), [body]);

  const save = async () => {
    setTried(true);
    if (same || twin || state === 'busy') return;
    if (missing[0] === t.needs.name)
      return void (setWriting(true),
      requestAnimationFrame(() => input.current?.focus()));
    if (missing.length) return onward();
    if (bad) return open_('numbers');
    let defaults = NONE;
    for (const [, r] of parsed)
      if (r.ok) defaults = withNumber(defaults, r.value);
    const id = crypto.randomUUID();
    const code = `m-${id.slice(0, 8)}`;
    const made = {
      ...it,
      key: id,
      id,
      defaults,
      ...(is === NEW ? { movement: code } : {}),
    };
    setState('busy');
    const saved = await create(
      made,
      is === NEW ? { code, en: fresh, ar: ar.trim() || fresh } : undefined,
    );
    if (saved && saved !== 'taken') onMade(saved);
    else setState(saved ? 'idle' : 'failed');
  };
  const steps = named && shown && !same && !twin;
  /* Enter walks on. It never adds something nobody has looked at. */
  const enter = () => {
    if (!named) return;
    setRested(true);
    setShown(true);
    onward();
  };
  const value =
    NUMBER_FIELDS.some((f) => numbers[f].trim()) && !bad
      ? parsed.reduce((p, [, r]) => (r.ok ? withNumber(p, r.value) : p), NONE)
      : null;
  const dup = same ?? twin;
  return (
    <form
      ref={form}
      className="xlb-make"
      onSubmit={(f) => (f.preventDefault(), void save())}
      aria-labelledby="xlb-make-t"
      onKeyDown={(k) =>
        k.key === 'Escape' &&
        !k.defaultPrevented &&
        (k.preventDefault(), asking ? setAsking(null) : onBack())
      }
    >
      <div className="xlb-record-top">
        <button
          type="button"
          className="xlb-round"
          aria-label={t.back}
          onClick={onBack}
          data-back=""
        >
          <ArrowLeft aria-hidden size={18} className="xlb-flip" />
        </button>
        <div>
          <h1 id="xlb-make-t" className="xlb-title">
            {t.makeTitle}
          </h1>
        </div>
        {written && (
          <button type="button" className="xlb-quiet xlb-over" onClick={over}>
            {t.startOver}
          </button>
        )}
      </div>

      <ol className="xlb-steps">
        {steps && !writing ? (
          <Step
            n={1}
            id="name"
            title={t.step.name}
            state="done"
            action={t.change}
            onAction={() => {
              moved.current = true;
              setAsking(null);
              setWriting(true);
            }}
            answer={
              <>
                <bdi lang="en">{en.trim()}</bdi>
                {ar.trim() && (
                  <small>
                    <bdi lang="ar">{ar.trim()}</bdi>
                  </small>
                )}
              </>
            }
            note={
              !ar.trim() ? (
                offered ? (
                  <button
                    type="button"
                    className="xlb-link"
                    onClick={() => setAr(offered)}
                  >
                    {t.arabicIs(offered)}
                  </button>
                ) : undefined
              ) : undefined
            }
          />
        ) : (
          <li
            className="xlb-step"
            data-step="name"
            data-state={steps && en.trim() ? 'done' : 'open'}
          >
            <span className="xlb-step-mark" aria-hidden="true">
              {steps && en.trim() ? <Check size={16} strokeWidth={2.4} /> : 1}
            </span>
            <div className="xlb-step-in">
              <div className="xlb-step-head">
                <h2>{t.step.name}</h2>
              </div>
              <div className="xlb-names">
                <label className="xlb-named">
                  <span>{t.inEnglish}</span>
                  <textarea
                    ref={input}
                    rows={1}
                    className="xlb-make-name"
                    lang="en"
                    dir="ltr"
                    value={en}
                    maxLength={120}
                    onKeyDown={(k) =>
                      k.key === 'Enter' && (k.preventDefault(), enter())
                    }
                    onChange={(c) => {
                      const v = c.target.value.replace(/\n/g, ' ');
                      setRested(false);
                      setEn(v);
                      if (!v.trim()) {
                        setMovement(null);
                        setEquipment(null);
                        setMuscles(null);
                        setAsking(null);
                      }
                    }}
                    placeholder={t.englishHint}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <label className="xlb-named">
                  <span>
                    {t.inArabic} <small>{t.optional}</small>
                  </span>
                  <input
                    className="xlb-make-ar"
                    lang="ar"
                    dir="rtl"
                    value={ar}
                    maxLength={120}
                    onKeyDown={(k) =>
                      k.key === 'Enter' && (k.preventDefault(), enter())
                    }
                    onChange={(c) => (setRested(false), setAr(c.target.value))}
                    autoComplete="off"
                  />
                </label>
                {offered && steps && (
                  <button
                    type="button"
                    className="xlb-link xlb-offer"
                    onClick={() => setAr(offered)}
                  >
                    {t.useName(offered)}
                  </button>
                )}
              </div>
              {!named && <p className="xlb-step-note">{t.writeName}</p>}
              <div aria-live="polite">
                {dup && (
                  <div className="xlb-already">
                    <p>{same ? t.already : t.looksLike}</p>
                    <ul className="xlb-run">
                      <Row
                        e={dup}
                        onOpen={(e) => (same && setDraft(null), onMade(e))}
                      />
                    </ul>
                    {same && d.taken ? (
                      <p className="xlb-soft">{t.otherName}</p>
                    ) : (
                      <button
                        type="button"
                        className="xlb-second"
                        onClick={() => setDifferent(dup.key)}
                      >
                        {same ? t.separate : t.different}
                      </button>
                    )}
                  </div>
                )}
                {steps && near.length > 0 && (
                  <div className="xlb-near">
                    <p>{t.near}</p>
                    <ul className="xlb-run">
                      {near.map((e) => (
                        <Row key={e.key} e={e} onOpen={onMade} />
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </li>
        )}

        {!steps &&
          !dup &&
          (['movement', 'tool', 'muscles', 'numbers'] as const).map((id, i) => (
            <Step
              key={id}
              n={i + 2}
              id={id}
              title={t.step[id]}
              state="wait"
              note={id === 'numbers' ? t.optional : undefined}
            />
          ))}
        {steps && (
          <>
            <Step
              n={2}
              id="movement"
              title={t.step.movement}
              ask={t.which}
              state={stateOf('movement', !!is, !!movement)}
              action={is ? t.change : undefined}
              onAction={() => open_('movement')}
              answer={
                is && (
                  <>
                    {is === NEW ? (
                      <bdi>{fresh}</bdi>
                    ) : (
                      catalogue?.movements[is]?.[locale]
                    )}
                    {facts.length > 0 && (
                      <small>
                        {facts
                          .map((f) => `${t.axis[f.axis]}: ${f.text}`)
                          .join(locale === 'ar' ? '، ' : ', ')}
                      </small>
                    )}
                  </>
                )
              }
              note={
                is &&
                [
                  is === NEW
                    ? t.isNewMovement
                    : family.length
                      ? t.beside(family.length)
                      : t.isFirst,
                  !movement &&
                    (locale === 'ar' ? t.fromName : t.fromName.toLowerCase()),
                ]
                  .filter(Boolean)
                  .join(locale === 'ar' ? '، ' : ', ')
              }
            >
              <MovementPicker
                likely={is && is !== NEW ? [is, ...d.choices] : d.choices}
                now={is}
                fresh={fresh}
                onPick={(m) => (setMovement(m), onward())}
                onClose={is ? () => onward() : null}
              />
            </Step>
            <Step
              n={3}
              id="tool"
              title={t.step.tool}
              ask={t.whichTool}
              state={stateOf('tool', !!tool, !!equipment)}
              action={tool ? t.change : undefined}
              onAction={() => open_('tool')}
              answer={
                tool && (
                  <span className="xlb-tool">
                    <Glyph of={tool} />
                    <span>{EQUIPMENT_NAMES[tool][locale]}</span>
                  </span>
                )
              }
              note={
                tool && !equipment
                  ? d.equipment[0]
                    ? t.fromName
                    : undefined
                  : undefined
              }
            >
              <div className="xlb-tiles" role="group" aria-label={t.whichTool}>
                {EQUIPMENT.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="xlb-tile"
                    aria-pressed={q === tool}
                    onClick={() => (setEquipment(q), onward())}
                  >
                    <Glyph of={q} size={24} />
                    <span>{EQUIPMENT_NAMES[q][locale]}</span>
                  </button>
                ))}
              </div>
            </Step>
            <Step
              n={4}
              id="muscles"
              title={t.step.muscles}
              state={stateOf('muscles', !!trained.primary, !!muscles)}
              action={trained.primary ? t.change : undefined}
              onAction={() => open_('muscles')}
              answer={
                trained.primary && (
                  <MusclesSentence
                    primary={trained.primary}
                    secondary={trained.secondary}
                  />
                )
              }
              note={
                trained.primary && !muscles
                  ? lead
                    ? t.sameAs(
                        catalogue?.movements[lead.movement]?.[locale] ?? '',
                      )
                    : t.fromName
                  : undefined
              }
            >
              <MuscleChooser
                primary={trained.primary}
                secondary={trained.secondary}
                onChange={(primary, secondary) => (
                  setMuscles({ primary, secondary }),
                  setAsking('muscles')
                )}
                onDone={trained.primary ? onward : undefined}
              />
            </Step>
            <Step
              n={5}
              id="numbers"
              title={t.step.numbers}
              ask={t.numbersWhy}
              state={current === 'numbers' ? 'open' : value ? 'done' : 'empty'}
              action={value ? t.change : t.addNumbers}
              onAction={() => open_('numbers')}
              answer={value ? <Say p={value} /> : undefined}
              note={value ? undefined : t.optional}
            >
              <div className="xlb-make-numbers">
                {NUMBER_FIELDS.map((f) => {
                  const r = parseNumber(f, numbers[f]);
                  return (
                    <label
                      key={f}
                      className="xlb-make-number"
                      data-bad={!r.ok ? '' : undefined}
                    >
                      <span>{t[f]}</span>
                      <input
                        dir="ltr"
                        value={numbers[f]}
                        placeholder={t.eg[f]}
                        title={t.hint[f]}
                        onKeyDown={(k) =>
                          k.key === 'Enter' && (k.preventDefault(), onward())
                        }
                        onChange={(c) =>
                          setNumbers((n) => ({ ...n, [f]: c.target.value }))
                        }
                        onBlur={() =>
                          r.ok &&
                          setNumbers((n) => ({
                            ...n,
                            [f]: writeNumber(f, withNumber(NONE, r.value)),
                          }))
                        }
                      />
                      {!r.ok && (
                        <span
                          className="xlb-problem"
                          role={tried ? 'alert' : undefined}
                        >
                          {t.problem[r.problem]}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
              <div className="xlb-chooser-end">
                <span />
                <button type="button" className="xlb-second" onClick={onward}>
                  {t.doneMuscles}
                </button>
              </div>
            </Step>
          </>
        )}
      </ol>

      {steps && (
        <div className="xlb-make-end">
          <button
            type="submit"
            className="xlb-go"
            data-wait={ready ? undefined : ''}
            data-busy={state === 'busy' || undefined}
          >
            {state === 'busy' ? (
              <>
                <LoaderCircle aria-hidden size={16} className="xlb-spin" />
                {t.saving}
              </>
            ) : workspace ? (
              t.addOnly(workspace.name)
            ) : (
              t.addEveryone
            )}
          </button>
          <p className="xlb-soft">
            {missing.length > 0
              ? t.left(missing)
              : workspace
                ? t.reachOnly(workspace.name)
                : t.reach}
          </p>
          {state === 'failed' && (
            <p className="xlb-problem" role="alert">
              {t.failed}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
