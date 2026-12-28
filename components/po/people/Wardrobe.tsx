'use client';

/**
 * Choosing what somebody looks like. The person in front is the preview: point at a choice and they try it on, leave and they take
 * it off, press and they keep it. Every choice is drawn on this very person, close to the part that changes.
 */
import { Dices, Undo2 } from 'lucide-react';
import {
  memo,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { firstName, put } from './copy';
import { useTeam } from './store';
import { Segments } from './ui';
import {
  anyone,
  BEARDS,
  BODIES,
  cast,
  FACES,
  GLASSES,
  HAIRS,
  HEADS,
  HUES,
  INKY,
  SKINS,
  WEARS,
  type Figure,
  type Grounds,
  type Paint,
} from './figure';
import { Face, hueOf, partOf, Peep, Shapes, useParts } from './Peep';
import { moreFor } from './words';

export type Part = 'head' | 'face' | 'body' | 'beard' | 'glasses' | 'colours';
const LISTS = {
  head: HEADS,
  face: FACES,
  body: BODIES,
  beard: ['', ...BEARDS],
  glasses: ['', ...GLASSES],
} as const;
const CROP = {
  head: '275 130 640 640',
  face: '505 355 330 330',
  body: '170 600 810 810',
  beard: '465 365 400 400',
  glasses: '475 325 390 390',
} as const;
type Shape = keyof typeof LISTS;

/** One choice, drawn. The rest of the person is written once for the whole grid and pointed to. */
const Choice = memo(function Choice({
  part,
  name,
  base,
}: {
  part: Shape;
  name: string;
  base: string;
}) {
  const the = (x: string) => <use href={`#${base}-${x}`} />;
  return (
    <svg viewBox={CROP[part]} aria-hidden focusable="false">
      {part === 'body' ? (
        <>
          <Shapes cat="body" name={name} />
          <Shapes cat="head" name="No Hair 1" />
        </>
      ) : part === 'head' ? (
        <Shapes cat="head" name={name} />
      ) : (
        <>
          {the('body')}
          {the('head')}
        </>
      )}
      {part === 'face' ? (
        <Face name={name} />
      ) : part === 'body' ? null : (
        the('face')
      )}
      {part === 'beard' ? (
        <Shapes cat="facial-hair" name={name} />
      ) : part === 'face' || part === 'body' ? null : (
        the('beard')
      )}
      {part === 'glasses' ? (
        <Shapes cat="accessories" name={name} />
      ) : part === 'head' ? (
        the('glasses')
      ) : null}
    </svg>
  );
});

export function Wardrobe({
  name,
  f,
  part,
  grounds,
  paint,
  onPart,
  onTry,
  onChange,
  onDone,
}: {
  name: string;
  f: Figure;
  part: Part;
  grounds: Grounds;
  paint: Paint;
  onPart: (p: Part) => void;
  onTry: (f: Figure | null) => void;
  onChange: (f: Figure) => void;
  onDone: () => void;
}) {
  const { t, locale, rtl } = useTeam();
  const m = moreFor(locale),
    base = `pw${useId().replace(/[^\w]/g, '')}`;
  useParts();
  const [was] = useState(f);
  const grid = useRef<HTMLDivElement>(null);
  const changed = JSON.stringify(was) !== JSON.stringify(f);
  const list = part === 'colours' ? [] : (LISTS[part] as readonly string[]);
  const now = part === 'colours' ? '' : (f[part] ?? '');
  const wear = (name_: string): Figure => ({
    ...f,
    [part]: name_ || undefined,
  });
  /* The one they wear is in sight when a part is opened. */
  useLayoutEffect(() => {
    const box = grid.current,
      on = box?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!box || !on) return;
    const a = on.getBoundingClientRect(),
      b = box.getBoundingClientRect();
    box.scrollBy({
      top: a.top + a.height / 2 - b.top - b.height / 2,
      left: a.left + a.width / 2 - b.left - b.width / 2,
    });
  }, [part]);
  const keys = (e: React.KeyboardEvent) => {
    const all = [
        ...e.currentTarget.querySelectorAll<HTMLElement>('.ptr-pw-opt'),
      ],
      i = all.indexOf(document.activeElement as HTMLElement);
    const cols = all.filter((x) => x.offsetTop === all[0]!.offsetTop).length;
    const by = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
      ArrowDown: cols,
      ArrowUp: -cols,
    }[e.key];
    if (!by || i < 0) return;
    e.preventDefault();
    const next = all[i + by];
    if (next) {
      next.focus();
      next.click();
    }
  };
  /* A colour is shown on the person too, never as a bare square. */
  const swatch = (
    label: string,
    field: 'ground' | 'skin' | 'hair' | 'wear',
    paints: readonly string[],
  ) => (
    <fieldset className="ptr-pw-row">
      <legend>{label}</legend>
      <div role="radiogroup" aria-label={label} onKeyDown={keys}>
        {paints.map((c, i) => (
          <button
            key={i}
            type="button"
            role="radio"
            className="ptr-pw-opt ptr-pk-vars"
            data-worn
            data-of={field}
            aria-checked={f[field] === i}
            tabIndex={f[field] === i ? 0 : -1}
            aria-label={put(m.nth, { what: label, n: i + 1 })}
            style={
              {
                '--n': i,
                [field === 'ground' ? '--h' : `--c-${field}`]: c,
              } as Record<string, string | number> as CSSProperties
            }
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onTry({ ...f, [field]: i });
            }}
            onClick={() => onChange({ ...f, [field]: i })}
          >
            <svg
              viewBox={
                {
                  ground: '262 150 760 760',
                  skin: '470 330 400 400',
                  hair: CROP.head,
                  wear: CROP.body,
                }[field]
              }
              aria-hidden
              focusable="false"
            >
              {field === 'wear' ? (
                <>
                  <use href={`#${base}-body`} />
                  <Shapes cat="head" name="No Hair 1" />
                </>
              ) : (
                ['body', 'head', 'face', 'beard', 'glasses'].map((x) => (
                  <use key={x} href={`#${base}-${x}`} />
                ))
              )}
            </svg>
          </button>
        ))}
      </div>
    </fieldset>
  );
  const has = (k: 'hair' | 'wear') =>
    [
      ...partOf('head', f.head),
      ...(k === 'wear'
        ? partOf('body', f.body)
        : partOf('facial-hair', f.beard)),
    ].some((l) => l.k === k);
  return (
    <section className="ptr-pw" onPointerLeave={() => onTry(null)}>
      <header>
        <h2>
          {name.trim()
            ? put(m.lookTitle, { name: firstName(name) })
            : m.lookNew}
        </h2>
        <span>
          <button
            type="button"
            className="ptr-tm-btn ptr-pw-undo"
            data-quiet
            data-off={!changed || undefined}
            inert={!changed || undefined}
            onClick={() => onChange(was)}
          >
            <Undo2 size={16} className="ptr-pp-flip" aria-hidden />
            {t.undo}
          </button>
          <button
            type="button"
            className="ptr-tm-btn"
            data-main
            onClick={onDone}
          >
            {m.done}
          </button>
        </span>
      </header>
      <Segments
        plain
        label={m.look}
        value={part}
        items={(
          ['head', 'face', 'body', 'beard', 'glasses', 'colours'] as const
        ).map((id) => ({
          id,
          label: id === 'colours' && paint === 'mono' ? m.ground : m[id],
        }))}
        onChange={onPart}
      />
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
        <defs>
          <g id={`${base}-body`}>
            <Shapes cat="body" name={f.body} />
          </g>
          <g id={`${base}-head`}>
            <Shapes cat="head" name={f.head} />
          </g>
          <g id={`${base}-face`}>
            <Face name={f.face} />
          </g>
          <g id={`${base}-beard`}>
            <Shapes cat="facial-hair" name={f.beard} />
          </g>
          <g id={`${base}-glasses`}>
            <Shapes cat="accessories" name={f.glasses} />
          </g>
        </defs>
      </svg>
      {part === 'colours' ? (
        <div
          className="ptr-pw-paints ptr-pk-vars"
          key="colours"
          data-one={paint === 'mono' || undefined}
          onPointerLeave={() => onTry(null)}
          style={
            {
              '--h': hueOf(f, grounds),
              '--c-skin': SKINS[f.skin],
              '--c-hair': HAIRS[f.hair],
              '--c-wear': WEARS[f.wear],
            } as CSSProperties
          }
        >
          {swatch(
            m.ground,
            'ground',
            HUES.map((_, i) => String(hueOf({ ...f, ground: i }, grounds))),
          )}
          {paint === 'colour' ? (
            <>
              {swatch(m.skin, 'skin', SKINS)}
              {has('hair') ? swatch(m.hair, 'hair', HAIRS) : null}
              {has('wear') && !INKY.has(f.body)
                ? swatch(m.wear, 'wear', WEARS)
                : null}
            </>
          ) : null}
        </div>
      ) : (
        <div
          ref={grid}
          key={part}
          className="ptr-pw-grid ptr-pk-vars"
          data-part-list={part}
          role="radiogroup"
          aria-label={m[part]}
          onKeyDown={keys}
          onPointerLeave={() => onTry(null)}
          style={
            {
              '--h': hueOf(f, grounds),
              '--c-skin': SKINS[f.skin],
              '--c-hair': HAIRS[f.hair],
              '--c-wear': WEARS[f.wear],
            } as CSSProperties
          }
        >
          {list.map((x, i) => (
            <button
              key={x || 'none'}
              type="button"
              role="radio"
              className="ptr-pw-opt"
              aria-checked={x === now}
              tabIndex={x === now ? 0 : -1}
              aria-label={
                x
                  ? put(m.nth, { what: m[part], n: i + (list[0] ? 1 : 0) })
                  : m.none
              }
              style={{ '--n': Math.min(i, 20) } as CSSProperties}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') onTry(wear(x));
              }}
              onClick={() => onChange(wear(x))}
            >
              <Choice part={part} name={x} base={base} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

const turn = (e: React.MouseEvent) =>
  e.currentTarget
    .querySelector('svg')
    ?.animate([{ rotate: '0deg' }, { rotate: '180deg' }], {
      duration: 420,
      easing: 'cubic-bezier(0.23,1,0.32,1)',
    });
/** Under the person, so the eye never leaves them. */
export function Surprise({
  f,
  onChange,
}: {
  f: Figure;
  onChange: (f: Figure) => void;
}) {
  const { locale } = useTeam();
  return (
    <button
      type="button"
      className="ptr-tm-btn"
      onClick={(e) => {
        turn(e);
        onChange({ ...anyone(), ground: f.ground });
      }}
    >
      <Dices size={17} aria-hidden />
      {moreFor(locale).shuffle}
    </button>
  );
}

/** Ready-made people, for whoever only wants to choose one and go on. */
export function Cast({
  f,
  taken,
  grounds,
  onTry,
  onChange,
}: {
  f: Figure;
  taken: Figure[];
  grounds: Grounds;
  onTry: (f: Figure | null) => void;
  onChange: (f: Figure) => void;
}) {
  const { locale, rtl } = useTeam();
  const m = moreFor(locale);
  const [round, setRound] = useState(0);
  const [free] = useState(taken);
  const list = useMemo(() => cast(7, free, round), [free, round]);
  const same = (a: Figure, b: Figure) =>
    a.head === b.head && a.face === b.face && a.body === b.body;
  const on = list.findIndex((x) => same(x, f));
  return (
    <section className="ptr-pc">
      <header>
        <b>{m.pick}</b>
        <button
          type="button"
          className="ptr-tm-btn ptr-pc-more"
          data-quiet
          onClick={() => {
            onTry(null);
            setRound(round + 1);
          }}
        >
          {m.more}
        </button>
      </header>
      <div
        key={round}
        className="ptr-pc-row"
        role="radiogroup"
        aria-label={m.pick}
        onPointerLeave={() => onTry(null)}
        onKeyDown={(e) => {
          const by = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[
            e.key
          ];
          if (!by) return;
          e.preventDefault();
          const all = [
              ...e.currentTarget.querySelectorAll<HTMLElement>(
                '[role="radio"]',
              ),
            ],
            next =
              all[
                (all.indexOf(document.activeElement as HTMLElement) +
                  by +
                  all.length) %
                  all.length
              ];
          next?.focus();
          next?.click();
        }}
      >
        {list.map((x, i) => (
          <button
            key={i}
            type="button"
            role="radio"
            className="ptr-pc-one ptr-pk-meet"
            aria-checked={i === on}
            aria-label={put(m.nth, { what: m.pick, n: i + 1 })}
            tabIndex={i === Math.max(0, on) ? 0 : -1}
            style={{ '--n': i } as CSSProperties}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onTry(x);
            }}
            onClick={() => onChange(x)}
          >
            <Peep f={x} grounds={grounds} />
          </button>
        ))}
      </div>
    </section>
  );
}
