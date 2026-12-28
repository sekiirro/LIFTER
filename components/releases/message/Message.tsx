'use client';

/*
 * An update as a person gets it: a small reveal, not a form in a box. What it holds decides how it is composed: in a
 * screenshot the part that changed rises out of it, a phone screen stands, a film takes the room,
 * words alone become the picture. The light behind it moves on with every part until it stands at the button.
 * The same component draws it in the four apps, in every preview and while it is being written: writing only swaps the
 * words for ones that can be typed in (`WordsAs`). It never navigates and never records anything.
 */
import {
  BarChart3,
  Bell,
  CircleAlert,
  Dumbbell,
  Eye,
  ImageIcon,
  LayoutGrid,
  Play,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type {
  Bilingual,
  Block,
  ButtonAction,
  HighlightIcon,
  Presentation,
  Screen,
  Tour,
} from '../../../lib/platform-owner/releases';
import type { Field, Lang } from '../../../lib/releases/model';
import { Shot, type Shown } from './Picture';
import { ImageCompare } from './ImageCompare';
import { Current } from '../light/Current';
import type { SceneName } from '../light/shader';
import './message.css';

export const MARKS: Record<HighlightIcon, LucideIcon> = {
  sparkles: Sparkles,
  zap: Zap,
  eye: Eye,
  layout: LayoutGrid,
  shield: ShieldCheck,
  bell: Bell,
  chart: BarChart3,
  dumbbell: Dumbbell,
};

const COPY = {
  en: {
    close: 'Close',
    step: 'Part {n} of {total}',
    parts: 'Parts',
    compare: 'Compare before and after',
    gone: 'This picture did not load',
    goneFilm: 'This video can’t play here',
    media: 'Drop a picture here',
    mediaMore: 'or choose one',
    none: 'Nothing here yet',
    video: 'Video goes here',
    whole: 'See the whole picture',
    near: 'Back to the detail',
    play: 'Play the video',
    stops: '{n} stops',
    stop1: '1 stop',
    later: 'Close. It comes back until you finish it.',
    must: 'Important',
    until: 'It comes back until you finish it.',
    untilOne: 'It comes back until you press “{b}”.',
  },
  ar: {
    close: 'اقفل',
    step: 'جزء {n} من {total}',
    parts: 'الأجزاء',
    compare: 'قارن بين قبل وبعد',
    gone: 'الصورة ما فتحتش',
    goneFilm: 'الفيديو مش شغّال هنا',
    media: 'حط صورة هنا',
    mediaMore: 'أو اختار واحدة',
    none: 'لسه مفيش حاجة هنا',
    video: 'مكان الفيديو',
    whole: 'شوف الصورة كلها',
    near: 'ارجع للتفاصيل',
    play: 'شغّل الفيديو',
    stops: '{n} محطات',
    stop1: 'محطة واحدة',
    later: 'اقفل. هيرجع لحد ما تخلّصه.',
    must: 'مهم',
    until: 'هيرجع لحد ما تخلّصه.',
    untilOne: 'هيرجع لحد ما تدوس «{b}».',
  },
} as const;

type WordsProps = {
  block: Block;
  field: Field;
  value: Bilingual;
  lang: Lang;
  className: string;
};
/* While writing, the page hands in what draws a piece of the message, so it can be typed in, chosen or dropped on. */
/** The same words as a field. */
export const WordsAs = createContext<((p: WordsProps) => ReactNode) | null>(
  null,
);
/** Marks a language that is still missing. Only the owner's previews set it; people never get an unfinished one. */
export const HoleAs = createContext<((l: Lang) => string) | null>(null);
/** Around each block, so it can be chosen. */
export const BlockAs = createContext<
  ((block: Block, inside: ReactNode) => ReactNode) | null
>(null);
/** The tours a button may start, so the way ahead can be drawn from their real stops. */
export const ToursAs = createContext<readonly Tour[]>([]);
/** Around a place without a picture: it takes one that is dropped on it. */
export const DropAs = createContext<
  ((block: Block, inside: ReactNode) => ReactNode) | null
>(null);

const flip = (l: Lang) => (l === 'ar' ? -1 : 1);

function Words({
  as: Tag,
  ...p
}: WordsProps & { as: 'h2' | 'p' | 'span' | 'figcaption' }) {
  const write = useContext(WordsAs);
  const hole = useContext(HoleAs);
  if (write) return <Tag className={p.className}>{write(p)}</Tag>;
  const own = p.value[p.lang];
  const far = p.lang === 'ar' ? 'en' : 'ar';
  // "check-ins" stays in one piece.
  if (own)
    return (
      <Tag className={p.className}>
        {own.replace(/(\w)-(?=\w)/g, '$1\u2060-\u2060')}
      </Tag>
    );
  if (!p.value[far]) return null;
  // Not written in this language yet: the other one is shown as what it is, in its own direction. In the owner's
  // previews it is only a shadow of itself with a mark, so nobody takes it for finished.
  return (
    <Tag
      className={p.className}
      lang={far}
      dir={far === 'ar' ? 'rtl' : 'ltr'}
      data-borrowed=""
      data-hole={hole ? '' : undefined}
      title={hole ? hole(p.lang) : undefined}
    >
      {hole ? <span className="sr-only">{hole(p.lang)}: </span> : null}
      {p.value[far]}
    </Tag>
  );
}

/* Films ---------------------------------------------------------------------------------- */
function Film({
  block,
  lang,
  still,
  onWhole,
}: {
  block: Extract<Block, { type: 'video' }>;
  lang: Lang;
  still?: boolean;
  onWhole?: (o: boolean) => void;
}) {
  const el = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [bad, setBad] = useState(false);
  if (bad)
    return (
      <div className="ms-empty">
        <i aria-hidden>
          <ImageIcon size={24} strokeWidth={1.6} />
        </i>
        <b>{COPY[lang].goneFilm}</b>
      </div>
    );
  return (
    <div className="ms-film" data-on={on || undefined}>
      <video
        ref={el}
        src={`${block.src}#t=0.1`}
        controls={on}
        muted
        playsInline
        preload="auto"
        tabIndex={on ? 0 : -1}
        onError={() => setBad(true)}
        onEnded={() => {
          setOn(false);
          onWhole?.(false);
        }}
      />
      {on || still ? null : (
        <button
          type="button"
          className="ms-play"
          onClick={() => {
            setOn(true);
            onWhole?.(true);
            void el.current?.play();
          }}
        >
          <i aria-hidden>
            <Play size={26} fill="currentColor" strokeWidth={0} aria-hidden />
          </i>
          <span className="sr-only">{COPY[lang].play}</span>
        </button>
      )}
      {still && !on ? (
        <span className="ms-play" aria-hidden>
          <i>
            <Play size={26} fill="currentColor" strokeWidth={0} />
          </i>
        </span>
      ) : null}
    </div>
  );
}

function Empty({ block, lang }: { block: Block; lang: Lang }) {
  const drop = useContext(DropAs);
  const c = COPY[lang];
  const inside = (
    <div className="ms-empty">
      <i aria-hidden>
        <ImageIcon size={24} strokeWidth={1.6} />
      </i>
      <b>{!drop ? c.none : block.type === 'video' ? c.video : c.media}</b>
      {drop && block.type !== 'video' ? <span>{c.mediaMore}</span> : null}
    </div>
  );
  return drop ? drop(block, inside) : inside;
}

function MediaBody({
  block,
  lang,
  still,
  whole,
  onWhole,
}: {
  block: Block;
  lang: Lang;
  still?: boolean;
  whole: boolean;
  onWhole?: (o: boolean) => void;
}) {
  const c = COPY[lang];
  if (block.type === 'image')
    return block.src ? (
      <Shot
        block={block as Shown}
        lang={lang}
        still={still}
        whole={whole}
        onWhole={onWhole}
        words={COPY[lang]}
      />
    ) : (
      <Empty block={block} lang={lang} />
    );
  if (block.type === 'video')
    return block.src ? (
      <Film block={block} lang={lang} still={still} onWhole={onWhole} />
    ) : (
      <Empty block={block} lang={lang} />
    );
  if (block.type === 'compare')
    return block.before && block.after ? (
      <ImageCompare
        className="ms-compare"
        aspectRatio="16:10"
        before={{
          src: block.before,
          alt: `${block.beforeLabel[lang]}: ${block.alt[lang]}`,
        }}
        after={{
          src: block.after,
          alt: `${block.afterLabel[lang]}: ${block.alt[lang]}`,
        }}
        beforeLabel={block.beforeLabel[lang]}
        afterLabel={block.afterLabel[lang]}
        defaultPosition={block.position}
        compareLabel={c.compare}
        unavailableLabel={c.gone}
      />
    ) : (
      <Empty block={block} lang={lang} />
    );
  return null;
}

/* Words --------------------------------------------------------------------------------------- */
/** What a button does, and whether it is the second one: "Later" closes an update without finishing it. */
export type Press = (a: ButtonAction, second?: boolean) => void;
function BlockBody({
  block,
  lang,
  still,
  onPress,
}: {
  block: Block;
  lang: Lang;
  still?: boolean;
  onPress: Press;
}) {
  const writing = useContext(WordsAs) !== null;
  const words = (
    field: Field,
    value: Bilingual,
    as: 'h2' | 'p' | 'span' | 'figcaption',
    className: string,
  ) => (
    <Words
      as={as}
      block={block}
      field={field}
      value={value}
      lang={lang}
      className={className}
    />
  );
  switch (block.type) {
    case 'heading':
      return words('text', block.text, 'h2', 'ms-heading');
    case 'text':
      return words('text', block.text, 'p', 'ms-text');
    case 'image':
    case 'compare':
    case 'video':
      return (
        <div className="ms-inline">
          <MediaBody block={block} lang={lang} still={still} whole={false} />
        </div>
      );
    case 'highlights':
      return (
        <ul className="ms-points">
          {block.items.map((item, i) => {
            const Mark = MARKS[item.icon];
            return (
              <li key={item.id} style={{ '--i': i } as CSSProperties}>
                <i aria-hidden>
                  <Mark size={22} strokeWidth={1.7} />
                </i>
                <span>
                  {words(
                    `item:${item.id}:title`,
                    item.title,
                    'span',
                    'ms-point',
                  )}
                  {writing || item.body[lang] || item.body.en
                    ? words(
                        `item:${item.id}:body`,
                        item.body,
                        'span',
                        'ms-point-more',
                      )
                    : null}
                </span>
              </li>
            );
          })}
        </ul>
      );
    case 'divider':
      return <hr className="ms-line" />;
    case 'buttons': {
      const one = (side: 'primary' | 'secondary') => {
        const button = block[side];
        if (!button) return null;
        const inside = words(side, button.label, 'span', 'ms-label');
        return writing ? (
          <div key={side} className={`ms-btn ms-${side}`}>
            {inside}
          </div>
        ) : (
          <button
            key={side}
            type="button"
            className={`ms-btn ms-${side}`}
            data-main={side === 'primary' || undefined}
            onClick={() => onPress(button.action, side === 'secondary')}
          >
            {inside}
          </button>
        );
      };
      return (
        <div className="ms-buttons">{[one('primary'), one('secondary')]}</div>
      );
    }
  }
}

/** The way a tour goes, from its own stops: it comes down through the light and ends at the button. */
function Route({ tour, lang }: { tour: Tour; lang: Lang }) {
  const c = COPY[lang];
  const said = tour.steps
    .map((s) => s.title[lang] || s.title.en)
    .filter(Boolean);
  const shown = said.slice(0, 4);
  return (
    <div
      className="ms-route"
      style={{ '--of': Math.max(1, shown.length - 1) } as CSSProperties}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path
          pathLength={1}
          d="M100 22 C 92 20, 84 16, 74 22 S 54 40, 46 47 S 28 66, 20 73 S 8 84, -4 87"
        />
      </svg>
      <ol
        aria-label={
          tour.steps.length === 1
            ? c.stop1
            : c.stops.replace('{n}', String(tour.steps.length))
        }
      >
        {shown.map((t, i) => (
          <li key={i} style={{ '--i': i } as CSSProperties}>
            <i aria-hidden>{i + 1}</i>
            <span>{t}</span>
          </li>
        ))}
        {said.length > shown.length ? (
          <li style={{ '--i': 4 } as CSSProperties} data-rest>
            <i aria-hidden />
            <span>+{said.length - shown.length}</span>
          </li>
        ) : null}
      </ol>
    </div>
  );
}

const tourOf = (s: Screen) => {
  for (const b of s.blocks)
    if (b.type === 'buttons')
      for (const x of [b.primary, b.secondary])
        if (x?.action.kind === 'tour') return x.action.tourId;
  return null;
};
const isMedia = (b: Block) =>
  b.type === 'image' || b.type === 'compare' || b.type === 'video';
const longest = (b: Block | undefined) =>
  b && 'text' in b ? Math.max(b.text.en.length, b.text.ar.length) : 0;

/** The update itself. Its place on the screen belongs to whoever shows it. */
export function MessageCard({
  screens,
  lang,
  index,
  onIndex,
  onPress,
  onClose,
  labelId,
  still,
  inside,
  must,
  as = 'modal',
}: {
  screens: Screen[];
  lang: Lang;
  index: number;
  onIndex?: (n: number) => void;
  onPress?: Press;
  onClose?: () => void;
  labelId?: string;
  /** Writing or a small picture of it: nothing moves by itself. */
  still?: boolean;
  /** Shown inside What's New: the panel already has its own close and back. */
  inside?: boolean;
  /** It comes back until it is finished. */
  must?: boolean;
  as?: Presentation;
}) {
  const reduced = useReducedMotion();
  const wrap = useContext(BlockAs);
  const tours = useContext(ToursAs);
  const c = COPY[lang];
  const n = Math.min(index, screens.length - 1);
  const screen = screens[n] ?? screens[0];
  const was = useRef(n);
  const [ahead, setAhead] = useState(1);
  const [whole, setWhole] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  useLayoutEffect(() => {
    if (was.current === n) return;
    setAhead(n > was.current ? 1 : -1);
    was.current = n;
  }, [n]);

  /* On a phone the picture and the words scroll together when they do not fit. Every part begins at its top. */
  const body = useRef<HTMLDivElement>(null);
  const [deep, setDeep] = useState(false);
  useEffect(() => {
    const el = body.current;
    if (!el || still) return;
    el.scrollTop = 0;
    const look = () => setDeep(el.scrollHeight > el.clientHeight + 1);
    const ro = new ResizeObserver(look);
    // Its own box and what is in it: both decide whether there is more below.
    for (const x of [el, el.parentElement!, ...el.children]) ro.observe(x);
    return () => ro.disconnect();
  }, [n, still]);

  /* Pulling a part aside, with a finger anywhere or with the mouse on the picture. */
  const pull = useMotionValue(0);
  // Not the position a part arrives at or leaves to: one of them would write over the other and stay aside.
  const aside = useTransform(pull, (v) => (v ? `${v}px` : 'none'));
  const lean = useTransform(pull, (v) => (v ? `${v * 0.35}px` : 'none'));
  const hand = useRef<{
    x: number;
    y: number;
    id: number;
    at: number;
    live: boolean;
  } | null>(null);
  const canPull = Boolean(onIndex) && !still && screens.length > 1;
  const down = (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    if (
      !canPull ||
      (e.pointerType === 'mouse' && !t.closest('.ms-media')) ||
      t.closest(
        '[role="slider"],video[controls],button,a,input,[contenteditable]',
      )
    )
      return;
    hand.current = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      at: performance.now(),
      live: false,
    };
  };
  const over = (e: PointerEvent) => {
    const h = hand.current;
    if (!h || h.id !== e.pointerId) return;
    const dx = e.clientX - h.x;
    if (!h.live) {
      if (Math.abs(dx) < 8) return;
      if (Math.abs(e.clientY - h.y) > Math.abs(dx))
        return void (hand.current = null);
      h.live = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    const end =
      (dx * flip(lang) < 0 && n === screens.length - 1) ||
      (dx * flip(lang) > 0 && n === 0);
    pull.set(end ? dx * 0.18 : dx * 0.8);
  };
  const up = (e: PointerEvent) => {
    const h = hand.current;
    hand.current = null;
    if (!h?.live) return;
    const dx = e.clientX - h.x;
    const speed = dx / Math.max(1, performance.now() - h.at);
    const to = -Math.sign(dx) * flip(lang);
    const goes =
      (Math.abs(dx) > 90 || Math.abs(speed) > 0.45) && screens[n + to];
    if (goes) onIndex?.(n + to);
    void animate(pull, 0, { type: 'spring', duration: 0.45, bounce: 0 });
  };

  /** It stood here before it came to life, so it does not arrive a second time. */
  const [here] = useState(Boolean(still));
  if (!screen) return null;
  const total = screens.length;
  const media = screen.blocks.find(isMedia);
  const foot = screen.blocks.findLast((b) => b.type === 'buttons');
  const until =
    !must || !foot
      ? null
      : total === 1 && foot.type === 'buttons'
        ? c.untilOne.replace(
            '{b}',
            foot.primary.label[lang] || foot.primary.label.en,
          )
        : c.until;
  // Beside the sign where there is room for it, under the button where there is not.
  const mark =
    must && index === 0 ? (
      <div className="ms-marks">
        <p className="ms-mark">
          <CircleAlert size={17} strokeWidth={2.4} aria-hidden />
          {c.must}
        </p>
        {until ? <p className="ms-until">{until}</p> : null}
      </div>
    ) : null;
  const rest = screen.blocks.filter((b) => b !== media && b !== foot);
  const points = rest.find((b) => b.type === 'highlights');
  const tour = tours.find((t) => t.id === tourOf(screen));
  const comp: SceneName = media
    ? media.type === 'video'
      ? 'film'
      : 'shot'
    : must
      ? 'notice'
      : points
        ? 'points'
        : tour
          ? 'tour'
          : 'words';
  const head = longest(rest.find((b) => b.type === 'heading'));
  const text = rest.reduce(
    (s, b) => s + (b.type === 'text' ? longest(b) : 0),
    0,
  );
  const words = comp === 'points' ? rest.filter((b) => b !== points) : rest;
  const seen = whole === screen.id;
  const put = (block: Block, className = 'ms-block') => {
    const drawn =
      isMedia(block) && block === media ? (
        <MediaBody
          block={block}
          lang={lang}
          still={still}
          whole={seen}
          onWhole={still ? undefined : (o) => setWhole(o ? screen.id : null)}
        />
      ) : (
        <BlockBody block={block} lang={lang} still={still} onPress={press} />
      );
    return wrap ? (
      wrap(block, drawn)
    ) : (
      <div key={block.id} className={className} data-type={block.type}>
        {drawn}
      </div>
    );
  };
  const press: Press = (a, second) => {
    if (agreed) return;
    if (
      must &&
      !second &&
      n === total - 1 &&
      a.kind !== 'next' &&
      !reduced &&
      !still
    ) {
      setAgreed(true);
      window.setTimeout(() => onPress?.(a), 640);
      return;
    }
    onPress?.(a, second);
  };
  const far = 34 * flip(lang) * ahead;
  const calm = reduced || still;
  const box = {
    hidden: {},
    shown: {
      transition: calm ? {} : { staggerChildren: 0.06, delayChildren: 0.04 },
    },
  };
  const line = calm
    ? { hidden: { opacity: still ? 1 : 0 }, shown: { opacity: 1 } }
    : {
        hidden: { opacity: 0, y: 14, filter: 'blur(4px)' },
        shown: {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          transition: { duration: 0.42, ease: [0.23, 1, 0.32, 1] as const },
        },
      };
  const lines = (blocks: Block[]) =>
    blocks.map((b) =>
      still ? (
        put(b)
      ) : (
        <motion.div key={b.id} variants={line}>
          {put(b)}
        </motion.div>
      ),
    );
  const arrive = calm
    ? { opacity: still ? 1 : 0 }
    : { opacity: 0, x: far * 5, rotateY: 26 * flip(lang) * -ahead, scale: 0.9 };
  const leave = calm
    ? { opacity: 0 }
    : {
        opacity: 0,
        x: -far * 4,
        rotateY: 30 * flip(lang) * ahead,
        scale: 0.9,
        transition: { duration: 0.26, ease: [0.4, 0, 1, 1] as const },
      };
  return (
    <div className="ms-box">
      <div
        className="ms-card"
        data-comp={comp}
        data-as={inside ? 'panel' : as}
        data-media={media ? media.type : undefined}
        data-must={must || undefined}
        data-agreed={agreed || undefined}
        // What has to be read stands on the night, whatever the app looks like. Once it is read, it is day.
        data-scope-theme={must ? 'dark' : undefined}
        data-whole={seen || undefined}
        data-head={head > 46 ? 'l' : head > 26 ? 'm' : 's'}
        data-long={text > 260 || undefined}
        data-writing={wrap ? '' : undefined}
        data-swipes={canPull || undefined}
        data-many={
          (points && points.type === 'highlights' && points.items.length > 3) ||
          undefined
        }
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        lang={lang}
        onPointerDown={down}
        onPointerMove={over}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div className="ms-bed" aria-hidden>
          <Current
            scene={comp}
            along={total > 1 ? n / (total - 1) : 0}
            live={!still || Boolean(wrap)}
            form={inside || as === 'spotlight' ? 'tall' : 'wide'}
            long={text > 260}
            here={here}
            dawn={agreed}
          />
        </div>
        {inside ? null : (
          <button
            type="button"
            className="ms-x"
            aria-label={must ? c.later : c.close}
            title={must ? c.later : undefined}
            onClick={onClose}
          >
            <X size={18} aria-hidden />
          </button>
        )}
        <div
          className="ms-body"
          ref={body}
          data-deep={deep || undefined}
          tabIndex={deep && !still ? 0 : undefined}
        >
          {media || comp === 'points' || comp === 'tour' ? (
            <div
              className="ms-media"
              tabIndex={
                !still &&
                points &&
                points.type === 'highlights' &&
                points.items.length > 3
                  ? 0
                  : undefined
              }
            >
              <AnimatePresence initial={!still} mode="popLayout" custom={ahead}>
                <motion.div
                  key={screen.id}
                  className="ms-hang"
                  style={{ translate: aside }}
                  initial={arrive}
                  animate={{ opacity: 1, x: 0, rotateY: 0, scale: 1 }}
                  exit={leave}
                  transition={
                    calm
                      ? { duration: still ? 0 : 0.15 }
                      : { type: 'spring', duration: 0.85, bounce: 0.08 }
                  }
                >
                  {media ? (
                    put(media)
                  ) : comp === 'points' ? (
                    put(points!)
                  ) : tour ? (
                    <Route tour={tour} lang={lang} />
                  ) : null}
                </motion.div>
              </AnimatePresence>
            </div>
          ) : null}
          <div
            className="ms-words"
            id={labelId}
            tabIndex={text > 260 && !still ? 0 : undefined}
          >
            {still ? (
              <div className="ms-screen">
                {mark}
                {lines(words)}
              </div>
            ) : (
              <AnimatePresence initial={!here} mode="wait">
                <motion.div
                  key={screen.id}
                  className="ms-screen"
                  data-arrives={here ? undefined : ''}
                  style={{ translate: lean }}
                  variants={box}
                  initial="hidden"
                  animate="shown"
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                >
                  {mark}
                  {lines(words)}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </div>
        <div className="ms-foot" data-agreed={agreed || undefined}>
          {foot ? put(foot) : null}
          {until ? <p className="ms-until">{until}</p> : null}
          {total > 1 ? (
            <div
              className="ms-way"
              role="group"
              aria-label={`${c.parts}: ${c.step.replace('{n}', String(n + 1)).replace('{total}', String(total))}`}
              style={{ '--n': n, '--total': total } as CSSProperties}
            >
              <span className="ms-nth" aria-hidden>
                {(lang === 'ar' ? '{n} من {total}' : '{n} of {total}')
                  .replace('{n}', String(n + 1))
                  .replace('{total}', String(total))}
              </span>
              {screens.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  tabIndex={onIndex && !still ? 0 : -1}
                  aria-current={i === n ? 'step' : undefined}
                  aria-label={c.step
                    .replace('{n}', String(i + 1))
                    .replace('{total}', String(total))}
                  onClick={() => onIndex?.(i)}
                  data-done={i <= n || undefined}
                >
                  <i />
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {agreed ? (
          <motion.span
            className="ms-seal"
            aria-hidden
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{
              type: 'spring',
              duration: 0.5,
              bounce: 0.2,
              delay: 0.08,
            }}
          >
            <svg viewBox="0 0 48 48">
              <path pathLength={1} d="m13 25 7.500 7.500L35.500 17" />
            </svg>
          </motion.span>
        ) : null}
      </div>
    </div>
  );
}

/** Opened over somebody's page: dimming, focus, the arrow keys and Escape. Closing is not finishing. */
export function MessageWindow({
  screens,
  lang,
  presentation,
  startAt = 0,
  must,
  inside,
  onIndex,
  onAction,
  onEnd,
}: {
  /** Within the nearest positioned box instead of the whole window: a preview of somebody's app. */ inside?: boolean;
  screens: Screen[];
  lang: Lang;
  presentation: Presentation;
  startAt?: number;
  must?: boolean;
  onIndex?: (n: number) => void;
  onAction: (
    a: Extract<ButtonAction, { kind: 'open' | 'tour' }>,
    part: number,
  ) => void;
  onEnd: (how: 'dismissed' | 'finished') => void;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(
    Math.min(startAt, Math.max(0, screens.length - 1)),
  );
  /** Where it goes when it closes: into the menu it can be found in again. */
  const [home, setHome] = useState({ x: 0, y: 0 });
  const modal = presentation !== 'spotlight';
  const go = (n: number) => {
    if (n < 0 || n >= screens.length) return;
    setIndex(n);
    onIndex?.(n);
  };
  const end = (how: 'dismissed' | 'finished') => {
    // The number stands in more than one menu; the one in view is its home.
    const to = [...document.querySelectorAll('[data-news-home]')]
      .map((x) => x.getBoundingClientRect())
      .find((x) => x.width > 0 && x.bottom > 0 && x.top < window.innerHeight);
    const me = box.current?.getBoundingClientRect();
    if (to && me)
      setHome({
        x: to.x + to.width / 2 - (me.x + me.width / 2),
        y: to.y + to.height / 2 - (me.y + me.height / 2),
      });
    // One frame, so the way home is known before it leaves.
    requestAnimationFrame(() => onEnd(how));
  };
  const press: Press = (a, second) => {
    const last = index >= screens.length - 1;
    if (a.kind === 'next') return last ? end('finished') : go(index + 1);
    if (a.kind === 'close')
      return end(last && !second ? 'finished' : 'dismissed');
    onAction(a, index);
  };
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // A corner card never takes the focus away from somebody's work.
    const own = box.current;
    if (modal) own?.focus({ preventScroll: true });
    return () => {
      // Only if nothing else took the focus meanwhile.
      const now = document.activeElement;
      if (!now || now === document.body || own?.contains(now))
        before?.focus?.({ preventScroll: true });
    };
  }, [modal]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      end('dismissed');
    }
    const side = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (side && !(e.target as HTMLElement).closest('[role="slider"],video')) {
      e.preventDefault();
      go(index + side * flip(lang));
    }
    if (e.key !== 'Tab' || !modal || !box.current) return;
    const all = [
      ...box.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]),[role="slider"],video[controls]',
      ),
    ];
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey ? at <= 0 : at === all.length - 1) {
      e.preventDefault();
      all[e.shiftKey ? all.length - 1 : 0]?.focus();
    }
  };
  const from =
    presentation === 'modal'
      ? { opacity: 0, scale: 0.97, y: 18 }
      : presentation === 'sheet'
        ? { opacity: 0, scale: 1, y: 120 }
        : { opacity: 0, scale: 0.94, y: 28 };
  return (
    <div
      className="ms-root"
      data-layer={inside ? 'inside' : 'fixed'}
      data-as={presentation}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className="ms-lay" data-as={presentation}>
        {modal ? (
          <motion.div
            className="ms-dim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.24 } }}
            transition={{ duration: 0.3 }}
            onClick={() => end('dismissed')}
            aria-hidden
          />
        ) : null}
        <motion.div
          ref={box}
          role="dialog"
          aria-modal={modal || undefined}
          aria-labelledby={`${id}-w`}
          tabIndex={-1}
          className="ms-hold"
          initial={reduced ? { opacity: 0 } : from}
          animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
          exit={
            reduced
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  scale: home.x || home.y ? 0.12 : 0.97,
                  x: home.x,
                  y: home.y,
                  transition: {
                    duration: 0.34,
                    ease: [0.5, 0, 0.75, 0.4],
                    opacity: { duration: 0.34, ease: [0.8, 0, 1, 1] },
                  },
                }
          }
          transition={
            reduced
              ? { duration: 0.15 }
              : { type: 'spring', duration: 0.6, bounce: 0 }
          }
          onKeyDown={onKeyDown}
        >
          <MessageCard
            screens={screens}
            lang={lang}
            index={index}
            onIndex={go}
            onPress={press}
            onClose={() => end('dismissed')}
            labelId={`${id}-w`}
            must={must}
            as={presentation}
          />
        </motion.div>
      </div>
    </div>
  );
}
