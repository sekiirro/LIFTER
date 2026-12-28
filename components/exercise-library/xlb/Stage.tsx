'use client';

/** The body: a sculpted surface that is the page itself, with one light on it. */
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  BACK_AT,
  H,
  ORIGIN,
  SHAPES,
  W,
  cameraFor,
  light,
  lights,
  sideOf,
  viewOf,
  type Code,
  type Focus,
  type Shape,
  type Tone,
} from './body';

export type Lit = {
  main: readonly Code[];
  help: readonly Code[];
  /** Pointed at, not chosen. */ faint?: boolean;
  /** Only the place in the list. */ reading?: boolean;
};

/** One muscle's light. Drawn the first time it is needed, then only faded. */
const Muscle = memo(function Muscle({
  shape,
  tone,
  faint,
  look,
}: {
  shape: Shape;
  tone: Tone | null;
  faint: string;
  look: string;
}) {
  const [used, setUsed] = useState<{ main?: string; help?: string }>({});
  const main = useRef<HTMLCanvasElement>(null);
  const help = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!tone || !look || used[tone] === look) return;
    const canvas = tone === 'main' ? main.current : help.current;
    if (!canvas) return;
    let live = true;
    const [tint, dark] = look.split('|');
    light(canvas, shape, tone, tint!, dark === 'dark').then(
      () => live && setUsed((u) => ({ ...u, [tone]: look })),
      () => {},
    );
    return () => void (live = false);
  }, [tone, look, used, shape, main, help]);
  const [x, y, w, h] = shape.box;
  const style = { left: x - 4, top: y - 4, width: w + 8, height: h + 8 };
  const on = (t: Tone) => (tone === t && used[t] === look ? faint : undefined);
  return (
    <>
      <canvas
        ref={help}
        className="xlb-light"
        data-on={on('help')}
        style={style}
        aria-hidden
      />
      <canvas
        ref={main}
        className="xlb-light"
        data-on={on('main')}
        style={style}
        aria-hidden
      />
    </>
  );
});

export type StageProps = {
  lit: Lit;
  focus: Focus;
  /** Dim while numbers are being typed. */
  quiet?: boolean;
  nameOf: (code: Code) => string;
  /** One figure that turns, where two would be too small to press. */
  turn?: { front: string; back: string } | null;
  still?: boolean;
  /** What the light is about, in words, under the body. */
  caption?: ReactNode;
  onPoint?: (code: Code | null) => void;
  onPick?: (code: Code) => void;
};

export function Stage({
  lit,
  focus,
  quiet,
  nameOf,
  turn,
  still,
  caption,
  onPoint,
  onPick,
}: StageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number, boolean] | null>(null);
  const [look, setLook] = useState('');
  const [tip, setTip] = useState<{ code: Code; x: number; y: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () =>
      setSize([
        el.clientWidth,
        el.clientHeight,
        getComputedStyle(el).direction === 'rtl',
      ]);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  /* The light is the brand's colour: read it, and read it again when the theme or the brand changes. */
  useEffect(() => {
    const read = () => {
      const s = getComputedStyle(root.current!);
      setLook(
        `${s.getPropertyValue('--xlb-light').trim()}|${s.getPropertyValue('--xlb-dark').trim() === '1' ? 'dark' : 'light'}`,
      );
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'style', 'class'],
    });
    const system = matchMedia('(prefers-color-scheme: dark)');
    system.addEventListener('change', read);
    return () => (
      watch.disconnect(),
      system.removeEventListener('change', read)
    );
  }, []);

  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const seen = lit.main[0] ?? lit.help[0];
  const single = !!turn && !!size && size[0] < 430;
  /* A muscle that shines is always on the side that is seen. */
  const [last, setLast] = useState(seen);
  if (seen !== last) {
    setLast(seen);
    if (
      seen &&
      single &&
      !SHAPES.some((s) => s.view === facing && lights(s, seen))
    )
      setFacing(viewOf(seen));
  }
  const camera = useMemo(
    () =>
      size
        ? cameraFor(
            focus,
            size[0],
            size[1],
            size[2],
            single ? facing : null,
            still,
          )
        : null,
    [focus, size, single, facing, still],
  );
  /* The body is simply there the first time. From then on it travels. */
  const [travels, setTravels] = useState(false);
  const placed = !!camera;
  useEffect(() => {
    if (!placed) return;
    const id = setTimeout(() => setTravels(true), 60);
    return () => clearTimeout(id);
  }, [placed]);
  const offset = single ? 0 : BACK_AT;
  const shownView = camera?.view ?? (single ? facing : null);
  const toneOf = (s: Shape): Tone | null =>
    lit.main.some((c) => lights(s, c))
      ? 'main'
      : lit.help.some((c) => lights(s, c))
        ? 'help'
        : null;
  const glow =
    SHAPES.find(
      (s) =>
        lit.main[0] &&
        lights(s, lit.main[0]) &&
        (!shownView || s.view === shownView),
    ) ?? null;

  /** One outline is drawn for the whole shoulder: its outer half stands for the side head. */
  const codeAt = (s: Shape, e: PointerEvent): Code => {
    if (s.also !== 'side_delts') return s.code;
    const box = (e.currentTarget as Element).getBoundingClientRect();
    const across = (e.clientX - box.left) / box.width;
    return across < 0.13 || across > 0.87 ? 'side_delts' : s.code;
  };
  const point = (s: Shape, e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const code = codeAt(s, e);
    const at = root.current!.getBoundingClientRect();
    setTip({ code, x: e.clientX - at.left, y: e.clientY - at.top });
    if (tip?.code !== code) onPoint?.(code);
  };
  const leave = () => (setTip(null), onPoint?.(null));

  return (
    <div
      ref={root}
      className="xlb-stage"
      data-quiet={quiet || undefined}
      data-ready={(camera && look) || undefined}
      data-still={!travels || undefined}
      data-close={camera?.view ? '' : undefined}
      data-single={single || undefined}
    >
      <div className="xlb-scene">
        <div
          className="xlb-cam"
          style={
            camera
              ? {
                  transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.k})`,
                }
              : undefined
          }
        >
          {(['front', 'back'] as const).map((view) => (
            <div
              key={view}
              className="xlb-figure"
              data-view={view}
              data-away={shownView && shownView !== view ? '' : undefined}
              style={{
                width: W,
                height: H,
                left: view === 'back' ? offset : 0,
              }}
            >
              <span className="xlb-relief" />
              {SHAPES.filter((s) => s.view === view).map((s) => (
                <Muscle
                  key={s.id}
                  shape={s}
                  tone={toneOf(s)}
                  faint={lit.reading ? 'reading' : lit.faint ? 'faint' : ''}
                  look={look}
                />
              ))}
              {onPick && (
                <svg
                  className="xlb-touch"
                  viewBox={`${ORIGIN[view][0]} ${ORIGIN[view][1]} ${W} ${H}`}
                  aria-hidden="true"
                  focusable="false"
                  onPointerLeave={leave}
                >
                  {SHAPES.filter(
                    (s) =>
                      s.view === view &&
                      !['neck', 'tibialis', 'serratus', 'obliques'].includes(
                        s.code,
                      ),
                  ).map((s) => (
                    <path
                      key={s.id}
                      d={s.d}
                      data-muscle={s.code}
                      onPointerMove={(e) => point(s, e)}
                      onPointerLeave={leave}
                      onClick={(e) => (
                        setTip(null),
                        onPick(codeAt(s, e as unknown as PointerEvent))
                      )}
                    />
                  ))}
                </svg>
              )}
            </div>
          ))}
          {glow &&
            [-1, 1].map((side) => (
              <span
                key={side}
                className="xlb-glow"
                data-faint={lit.faint || lit.reading || undefined}
                style={{
                  transform: `translate(${glow.box[0] + glow.box[2] / 2 + side * sideOf(glow.box[2]) + (glow.view === 'back' ? offset : 0)}px, ${glow.box[1] + glow.box[3] / 2}px) scale(${(Math.min(150, Math.max(70, glow.box[3] / 2)) + 46) / 190})`,
                }}
              />
            ))}
        </div>
      </div>
      {caption && !(single && typeof caption === 'string') && (
        <div className="xlb-caption">{caption}</div>
      )}
      {single && !camera?.view && turn && !still && (
        <button
          type="button"
          className="xlb-turn"
          onClick={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))}
        >
          {facing === 'front' ? turn.back : turn.front}
        </button>
      )}
      {tip && (
        <span
          className="xlb-tip"
          style={{ transform: `translate(${tip.x}px, ${tip.y}px)` }}
        >
          {nameOf(tip.code)}
        </span>
      )}
    </div>
  );
}
