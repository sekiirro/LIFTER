'use client';

/**
 * Appearance: the workspace's look, chosen while looking at what its clients see. The stage is the client's own screen,
 * drawn at real size and scaled to fit; it follows whatever is being changed, and pressing a picture on it opens that
 * picture. Nothing reaches anybody until it is published. Status colours, text contrast and focus never follow the brand.
 */
import {
  Check,
  ChevronRight,
  Eye,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  Smartphone,
  Sun,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  contrastRatio,
  DEFAULT_BRAND,
  deriveBrand,
  type Hex,
} from '../../../lib/design/color';
import {
  CORNER_RADIUS,
  SURFACE_TINT,
  type CornerStyle,
  type LoginStyle,
  type SurfaceTone,
} from '../../../lib/platform-owner/themes';
import { useCompactViewport } from '../../shell/wo/hooks';
import { more } from './more';
import { handover, makeWay } from './move';
import { PALETTE } from './palette';
import { Picker } from './Picker';
import { Frame, Pic, Tiles } from './Frame';
import {
  bake,
  BANNER,
  COACH,
  LOGO,
  slotOf,
  SLOTS,
  WAITING,
  type Picture,
  type Slot,
} from './picture-file';
import { css, Seg } from './parts';
import {
  PLAIN_LOOK,
  type Look as Saved,
} from '../../../lib/platform-owner/workspace-studio-model';
import { ago } from '../deck/shared';
import type { Other, PartChange } from './look-port';
import { lookWords } from './look-words';
import { ScreenContext } from './screen-facts';
import { Home, Join, SignIn, Team, Wait } from './Screens';
import { useDraft, useStudio, useWidth } from './store';
import { SignInLink } from './SignInLink';
import { SaveDock } from './ui';

/** What is being edited: pictures may still be files on this device, not yet cut or sent. */
type Two = Readonly<{ ar: string; en: string }>;
type Draft = Pick<Saved, 'colour' | 'corners' | 'tone' | 'signin'> & {
  images: Readonly<Record<string, Picture>>;
  names: Two;
  alt: Two;
};
const NONE: Two = { ar: '', en: '' };
type Mode = 'style' | 'images' | 'signin';
/** In the order a client meets them. */
const SCREENS = ['join', 'signin', 'wait', 'home', 'staff'] as const;
type Screen = (typeof SCREENS)[number];
const CORNERS: CornerStyle[] = ['compact', 'standard', 'rounded'];
const TONES: SurfaceTone[] = ['neutral', 'warm', 'cool'];
const PLACES = [LOGO, BANNER, ...WAITING];
const PLAIN = DEFAULT_BRAND.toUpperCase() as Hex;
const inkOf = (l: { colour: string | null }) =>
  (l.colour ?? PLAIN).toUpperCase() as Hex;

function difference(a: Draft, b: Draft) {
  const images = SLOTS.filter((s) => a.images[s.id] !== b.images[s.id]);
  return {
    colour: inkOf(a) !== inkOf(b),
    corners: a.corners !== b.corners,
    tone: a.tone !== b.tone,
    signin: a.signin !== b.signin,
    nameEn: a.names.en.trim() !== b.names.en.trim(),
    nameAr: a.names.ar.trim() !== b.names.ar.trim(),
    altEn: a.alt.en.trim() !== b.alt.en.trim(),
    altAr: a.alt.ar.trim() !== b.alt.ar.trim(),
    images,
  };
}
type Difference = ReturnType<typeof difference>;
const TEXTS = ['nameEn', 'nameAr', 'altEn', 'altAr'] as const;
/** The parts that differ, by the names they are published under. */
const partsOf = (d: Difference) => [
  ...(['colour', 'corners', 'tone', 'signin', ...TEXTS] as const).filter(
    (p) => d[p],
  ),
  ...d.images.map((s) => `img:${s.id}`),
];
const valueOf = (l: Draft, part: string): Picture | null =>
  part.startsWith('img:')
    ? (l.images[part.slice(4)] ?? null)
    : part === 'nameEn'
      ? l.names.en.trim()
      : part === 'nameAr'
        ? l.names.ar.trim()
        : part === 'altEn'
          ? l.alt.en.trim()
          : part === 'altAr'
            ? l.alt.ar.trim()
            : l[part as 'colour' | 'corners' | 'tone' | 'signin'];
/** `l` with one part as it is in `from`. */
function withPart(l: Draft, part: string, from: Draft): Draft {
  if (part.startsWith('img:')) {
    const id = part.slice(4);
    const images = { ...l.images };
    if (from.images[id] === undefined) delete images[id];
    else images[id] = from.images[id]!;
    return { ...l, images };
  }
  if (part === 'nameEn')
    return { ...l, names: { ...l.names, en: from.names.en } };
  if (part === 'nameAr')
    return { ...l, names: { ...l.names, ar: from.names.ar } };
  if (part === 'altEn') return { ...l, alt: { ...l.alt, en: from.alt.en } };
  if (part === 'altAr') return { ...l, alt: { ...l.alt, ar: from.alt.ar } };
  return { ...l, [part]: from[part as 'colour'] };
}
const count = (d: ReturnType<typeof difference>) => partsOf(d).length;

/** What was changed here, laid over what is published now. */
const over = (now: Draft, mine: Draft, was: Draft): Draft =>
  partsOf(difference(mine, was)).reduce(
    (l, part) => withPart(l, part, mine),
    now,
  );
const draftOf = (l: Saved): Draft => ({
  colour: l.colour,
  corners: l.corners,
  tone: l.tone,
  signin: l.signin,
  images: l.images,
  names: l.names ?? NONE,
  alt: l.alt ?? NONE,
});
/** One part two people changed: what is published, and what was chosen here. */
type Clash = Other & { theirs: Draft; mine: Draft; pick?: 'theirs' | 'mine' };

function askedFor(): Mode {
  const asked = new URLSearchParams(window.location.search).get('look');
  return asked === 'images' || asked === 'signin' ? asked : 'style';
}
export function Look() {
  const { model, ws, w, locale, commit, latest, look: port } = useStudio();
  const m = more(locale).look;
  const x = lookWords(locale);
  const compact = useCompactViewport();
  const saved = useMemo(() => draftOf(model.look), [model.look]);
  const [draft, setDraft] = useDraft<Draft>('appearance', saved);
  /* An address may ask for the pictures or the sign-in page straight away. */
  const [mode, setMode] = useState<Mode>(askedFor);
  const [screen, setScreen] = useState<Screen>(
    mode === 'signin' ? 'signin' : mode === 'images' ? LOGO.screen : 'home',
  );
  const [slot, setSlot] = useState<Slot>(LOGO);
  const [from, setFrom] = useState<DOMRect | null>(null);
  const ink = inkOf(draft);
  const [custom, setCustom] = useState(!PALETTE.some((p) => p.color === ink));
  const [wide, setWide] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [before, setBefore] = useState(false);
  const [sending, setSending] = useState(false);
  const [clash, setClash] = useState<Clash[]>([]);
  /** What somebody else published while this page was open, said once after our own change is out. */
  const [news, setNews] = useState<string | null>(null);
  const [sure, setSure] = useState<Picture | null>(null);
  const [typing, setTyping] = useState<'en' | 'ar' | null>(null);
  /* Pictures the server already has, so trying again sends only what is missing. */
  const sent = useRef(new Map<string, Picture>());
  const stored = useRef(new Map<string, string>());
  const d = difference(draft, saved);
  const n = count(d);
  const plain = !count(
    difference(draft, { ...PLAIN_LOOK, names: draft.names, alt: draft.alt }),
  );
  const put = (next: Partial<Draft>) => {
    const v = { ...draft, ...next };
    setNews(null);
    /* Changing an asked-about part again is an answer too: the question follows what was chosen. */
    if (clash.length)
      setClash(
        clash.map((c) => {
          const now = valueOf(v, c.part);
          if (now === valueOf(draft, c.part)) return c;
          return now === valueOf(c.theirs, c.part)
            ? { ...c, pick: 'theirs' }
            : { ...c, mine: v, pick: 'mine' };
        }),
      );
    setDraft(count(difference(v, saved)) ? v : null);
  };
  const paint = (hex: Hex) => put({ colour: hex === PLAIN ? null : hex });
  const picture = (s: Slot, v: Picture | null) => {
    const images = { ...draft.images };
    if (v === null) delete images[s.id];
    else images[s.id] = v;
    put({ images });
  };
  const open = (s: Slot, rect: DOMRect | null) => {
    setFrom(rect);
    setSlot(s);
    setScreen(s.screen);
    if (s === COACH) {
      setMode('signin');
      if (draft.signin !== 'coach') put({ signin: 'coach' });
    } else setMode('images');
  };
  const turn = (next: Mode) => {
    setMode(next);
    setFrom(null);
    if (next === 'signin') setScreen('signin');
    if (next === 'images') setScreen(slot.screen);
    if (next === 'style') setScreen('home');
  };

  const made = deriveBrand(ink).light;
  const ratio = contrastRatio(made.fill, made.onFill).toFixed(1);
  const reads =
    made.onFill.toUpperCase() !== '#FFFFFF'
      ? w.look.dark(ratio)
      : made.fill.toUpperCase() === ink
        ? w.look.same(ratio)
        : w.look.adjusted(ratio);
  const compare = {
    onPointerDown: () => setBefore(true),
    onPointerUp: () => setBefore(false),
    onPointerLeave: () => setBefore(false),
    onPointerCancel: () => setBefore(false),
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      setBefore(true);
    },
    onKeyUp: () => setBefore(false),
    onBlur: () => setBefore(false),
  };
  const needs = draft.signin === 'coach' && !draft.images[COACH.id];
  const banner = draft.images[BANNER.id];
  /* A new banner is only sent once somebody said what is on it. */
  const wordless = Boolean(
    banner && !draft.alt.en.trim() && !draft.alt.ar.trim(),
  );
  const unsure = Boolean(
    banner && d.images.includes(BANNER) && sure !== banner,
  );
  const undecided = clash.some((c) => !c.pick);
  /** Every answer was to keep what is live, and nothing else was changed. */
  const keeping = clash.length > 0 && !undecided && !n;
  const describe = () => {
    setMode('images');
    setSlot(BANNER);
    setScreen('join');
    window.setTimeout(() => {
      const at = document.querySelector<HTMLInputElement>(
        wordless ? '[data-pair="alt"] input' : '.st-sure input',
      );
      at?.scrollIntoView({ block: 'center' });
      at?.focus({ preventScroll: true });
    }, 60);
  };
  /* On a phone the first change brings the picture to the top, so the choices are not under the bar. */
  const changing = n > 0;
  useEffect(() => {
    if (!compact || !changing) return;
    const t = window.setTimeout(() => {
      const top = document
        .querySelector('.st-look')
        ?.getBoundingClientRect().top;
      if (top !== undefined && top > 76)
        window.scrollBy({
          top: top - 68,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        });
    }, 120);
    return () => window.clearTimeout(t);
  }, [compact, changing]);
  const asking = clash.length > 0;
  useEffect(() => {
    if (asking)
      document
        .querySelector<HTMLInputElement>('.st-clash input')
        ?.focus({ preventScroll: true });
  }, [asking]);
  /* Somebody else's change arrived by itself, while nothing was being edited here. It is said, not slipped in. */
  const [known, setKnown] = useState(model.look);
  if (known !== model.look) {
    setKnown(model.look);
    const came = Object.entries(model.look.by ?? {}).filter(
      ([p]) => (model.look.rev?.[p] ?? 0) > (known.rev?.[p] ?? 0),
    );
    if (came.length) {
      setNews(
        x.came(
          came[0]![1].name,
          came.map(([p]) => p),
        ),
      );
      setCustom(!PALETTE.some((p) => p.color === inkOf(draftOf(model.look))));
    }
  }
  const words = [
    d.colour ? w.look.colour : null,
    d.corners ? m.corners : null,
    d.tone ? m.tone : null,
    d.signin ? m.modes.signin : null,
    d.nameEn || d.nameAr ? x.part.name : null,
    d.altEn || d.altAr ? x.part.alt : null,
    d.images.length === 1
      ? d.images[0]!.name[locale]
      : d.images.length
        ? more(locale).history.look.images(d.images.length)
        : null,
  ].filter(Boolean);
  /** Only the parts that changed, each with the version it was read at. */
  const publishParts = async () => {
    const changes: PartChange[] = partsOf(d).map((part) => {
      const v = valueOf(draft, part);
      return {
        part,
        to:
          typeof v === 'string' || !v ? v : stored.current.get(part.slice(4))!,
        seen: model.look.rev?.[part] ?? 0,
      };
    });
    let met: Other[] = [];
    let kept: Other[] = [];
    const got = await commit(async () => {
      const answer = await port.publish(changes, model.look.rev ?? {});
      if (answer.status === 'clash') met = answer.parts;
      if (answer.status === 'ok') kept = answer.kept;
      return answer.status === 'clash' ? 'changed' : answer.status;
    });
    setKnown(latest().look);
    if (got === 'ok') {
      sent.current.clear();
      setClash([]);
      setDraft(null);
      setCustom(!PALETTE.some((p) => p.color === inkOf(latest().look)));
      setNews(
        kept.length
          ? x.kept(
              kept[0]!.name,
              kept.map((k) => k.part),
            )
          : null,
      );
    } else if (got === 'changed') {
      const now = draftOf(latest().look);
      const next = over(now, draft, saved);
      setNews(null);
      setClash(met.map((o) => ({ ...o, theirs: now, mine: next })));
      setDraft(count(difference(next, now)) ? next : null);
    }
    return got;
  };
  const settle = (at: Clash, pick: 'theirs' | 'mine') => {
    const next = withPart(draft, at.part, at[pick]);
    const all = clash.map((c) => (c === at ? { ...c, pick } : c));
    if (at.part === 'colour')
      setCustom(!PALETTE.some((p) => p.color === inkOf(next)));
    setDraft(count(difference(next, saved)) ? next : null);
    setClash(all);
  };
  const publish = async () => {
    if (wordless || unsure) {
      describe();
      return 'changed' as const;
    }
    if (keeping) {
      setNews(
        x.took(
          clash[0]!.name,
          clash.map((c) => c.part),
        ),
      );
      setClash([]);
      return 'changed' as const;
    }
    const put = d.images.filter((s) => draft.images[s.id]);
    try {
      setSending(put.length > 0);
      /* One after the other: each upload builds on the one before it. */
      for (const s of put) {
        const v = draft.images[s.id]!;
        if (typeof v === 'string' || sent.current.get(s.id) === v) continue;
        const blob = await bake(v, slotOf(s.id));
        const file = new File([blob], `${s.id}.webp`, { type: blob.type });
        const at = await port.upload(
          s.id,
          file,
          s.id === BANNER.id && sure === v,
        );
        if (!at) return 'failed' as const;
        stored.current.set(s.id, at);
        sent.current.set(s.id, v);
      }
    } catch {
      return 'failed' as const;
    } finally {
      setSending(false);
    }
    return publishParts();
  };
  const shown = before ? saved : draft;
  return (
    <div className="st-look" data-edit={mode}>
      <section className="st-look-stage" data-mode={theme}>
        <header>
          <Seg
            label={w.look.screen}
            value={screen}
            options={SCREENS.map((id) => ({
              id,
              text: id === 'staff' ? x.staff : m.screens[id],
            }))}
            onChange={setScreen}
          />
          <span>
            <button
              type="button"
              className="st-btn st-compare"
              aria-label={w.look.compare}
              disabled={!n}
              {...compare}
            >
              <Eye size={16} aria-hidden />
              <span>{w.look.compare}</span>
            </button>
            {compact ? null : (
              <button
                type="button"
                className="dk-icon"
                aria-label={
                  wide ? w.look.devices.phone : w.look.devices.desktop
                }
                data-tip={wide ? w.look.devices.phone : w.look.devices.desktop}
                onClick={() => setWide((v) => !v)}
              >
                {wide ? (
                  <Smartphone size={20} aria-hidden />
                ) : (
                  <Monitor size={20} aria-hidden />
                )}
              </button>
            )}
            <button
              type="button"
              className="dk-icon"
              aria-label={theme === 'light' ? w.look.dark2 : w.look.light}
              data-tip={theme === 'light' ? w.look.dark2 : w.look.light}
              onClick={() =>
                setTheme((v) => (v === 'light' ? 'dark' : 'light'))
              }
            >
              {theme === 'light' ? (
                <Moon size={20} aria-hidden />
              ) : (
                <Sun size={20} aria-hidden />
              )}
            </button>
          </span>
        </header>
        <Stage
          look={shown}
          theme={theme}
          screen={screen}
          wait={slot.screen === 'wait' ? slot.id : 'mascot'}
          wide={wide && !compact}
          crop={compact}
          onPick={(s) => open(s, null)}
          say={typing}
        />
        <footer>
          <p
            role="status"
            data-new={(n > 0 && !before) || undefined}
            data-news={(news && !n) || undefined}
          >
            {before
              ? w.look.current
              : n
                ? w.look.fresh
                : (news ?? (screen === 'staff' ? x.teamNow : w.look.live))}
          </p>
        </footer>
      </section>
      <div className="st-look-side st-in">
        <Seg
          label={m.parts}
          value={mode}
          options={(['style', 'images', 'signin'] as const).map((id) => ({
            id,
            text: id !== 'style' ? x.modes[id as 'images'] : m.modes[id],
          }))}
          onChange={turn}
        />
        {mode === 'style' ? (
          <>
            <section>
              <header>
                <h2>{w.look.colour}</h2>
                <span>
                  {!custom
                    ? PALETTE.find((p) => p.color === ink)?.name[locale]
                    : null}{' '}
                  <bdi dir="ltr">{ink}</bdi>
                </span>
              </header>
              <div className="st-swatches" role="group" aria-label={m.colours}>
                {PALETTE.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={!custom && ink === p.color}
                    aria-label={p.name[locale]}
                    data-tip={compact ? undefined : p.name[locale]}
                    style={css({ '--c': p.color })}
                    onClick={() => {
                      setCustom(false);
                      paint(p.color);
                    }}
                  >
                    <Check size={18} strokeWidth={3} aria-hidden />
                  </button>
                ))}
                <button
                  type="button"
                  className="st-swatch-own"
                  aria-expanded={custom}
                  aria-label={w.look.custom}
                  data-tip={w.look.custom}
                  style={custom ? css({ '--c': ink }) : undefined}
                  data-on={custom || undefined}
                  onClick={() => setCustom((v) => !v)}
                >
                  <Plus size={18} strokeWidth={2.5} aria-hidden />
                </button>
              </div>
              <div
                className="st-picker-wrap"
                data-show={custom || undefined}
                inert={!custom}
              >
                <div>
                  <Picker value={ink} onChange={paint} />
                </div>
              </div>
              <p className="st-reads" role="status">
                <span
                  aria-hidden
                  style={{ background: made.fill, color: made.onFill }}
                >
                  {locale === 'ar' ? 'أب' : 'Aa'}
                </span>
                {reads}
              </p>
              {d.colour ? null : <By part="colour" />}
            </section>
            <Shapes
              label={m.corners}
              value={draft.corners}
              options={CORNERS.map((id) => ({
                id,
                text: w.look.corner[id],
                style: { borderStartStartRadius: CORNER_RADIUS[id] * 1.4 },
              }))}
              kind="corner"
              onPick={(corners) => put({ corners })}
            >
              {d.corners ? null : <By part="corners" />}
            </Shapes>
            <Shapes
              label={m.tone}
              value={draft.tone}
              options={TONES.map((id) => ({
                id,
                text: w.look.tone[id],
                style: { background: SURFACE_TINT[id][theme] },
              }))}
              kind="tone"
              onPick={(tone) => put({ tone })}
            >
              {d.tone ? null : <By part="tone" />}
            </Shapes>
          </>
        ) : mode === 'images' ? (
          <>
            {slot.screen === 'join' ? (
              <Pair
                id="name"
                title={x.name.title}
                why={x.name.why(ws.label)}
                labels={x.name}
                value={draft.names}
                hint={ws.label}
                parts={['nameEn', 'nameAr']}
                hideBy={d.nameEn || d.nameAr}
                onFocus={(l) => {
                  setTyping(l);
                  setScreen('join');
                }}
                onChange={(names) => put({ names })}
              />
            ) : null}
            <Frame
              slot={slot === COACH ? LOGO : slot}
              value={draft.images[slot.id] ?? null}
              saved={saved.images[slot.id] ?? null}
              from={from}
              onChange={(v) => picture(slot, v)}
            />
            {slot === BANNER && banner ? (
              <Pair
                id="alt"
                title={x.alt.title}
                why={x.alt.why}
                labels={x.alt}
                value={draft.alt}
                parts={['altEn', 'altAr']}
                hideBy={d.altEn || d.altAr}
                onChange={(alt) => put({ alt })}
              >
                {d.images.includes(BANNER) ? (
                  <label className="st-sure">
                    <input
                      type="checkbox"
                      checked={sure === banner}
                      onChange={(e) =>
                        setSure(e.target.checked ? banner : null)
                      }
                    />
                    <span>{x.alt.sure}</span>
                  </label>
                ) : null}
              </Pair>
            ) : null}
            <Tiles
              slots={PLACES}
              at={slot.id}
              images={draft.images}
              saved={saved.images}
              onPick={open}
            />
          </>
        ) : (
          <>
            <Styles
              value={draft.signin}
              theme={theme}
              picture={draft.images[COACH.id] ?? null}
              onPick={(signin) => put({ signin })}
            />
            {draft.signin === 'coach' ? (
              <Frame
                slot={COACH}
                value={draft.images[COACH.id] ?? null}
                saved={saved.images[COACH.id] ?? null}
                onChange={(v) => picture(COACH, v)}
              />
            ) : null}
            <p className="st-look-tip">{m.signin.follows}</p>
            <SignInLink />
          </>
        )}
        {plain ? null : (
          <button
            type="button"
            className="st-go st-look-reset"
            onClick={() => {
              setCustom(false);
              put(PLAIN_LOOK);
            }}
          >
            <RotateCcw size={16} aria-hidden />
            {m.reset}
          </button>
        )}
      </div>
      <SaveDock
        n={Math.max(n, clash.length)}
        done={news ?? undefined}
        main={
          keeping
            ? x.clash.keep(clash[0]!.name)
            : wordless
              ? x.alt.go
              : unsure
                ? x.alt.goSure
                : undefined
        }
        verbs="publish"
        busyWord={sending ? m.sending : undefined}
        blocked={needs || undecided}
        what={
          <span className="st-look-what">
            {d.colour && !asking ? (
              <>
                <i style={css({ '--c': inkOf(saved) })} aria-hidden />
                <ChevronRight size={14} className="dk-flip" aria-hidden />
                <i style={css({ '--c': ink })} aria-hidden />
              </>
            ) : null}
            <span>
              {asking ? null : (
                <b>{words.join(locale === 'ar' ? '، ' : ', ')}</b>
              )}
              <small>
                {keeping
                  ? null
                  : needs
                    ? m.signin.need
                    : undecided
                      ? x.clash.first
                      : wordless
                        ? x.alt.need
                        : unsure
                          ? x.alt.needSure
                          : compact
                            ? x.reachShort(partsOf(d))
                            : x.reach(ws.label, partsOf(d))}
              </small>
            </span>
          </span>
        }
        onUndo={() => {
          setClash([]);
          setDraft(null);
          setCustom(!PALETTE.some((p) => p.color === inkOf(saved)));
        }}
        onSave={publish}
      >
        {clash.length ? (
          <div className="st-clash" role="group" aria-label={x.clash.first}>
            {clash.map((c) => (
              <fieldset key={c.part}>
                <legend role="alert">
                  {x.clash.ask(c.name, x.partOf(c.part), ago(c.at, locale))}
                </legend>
                {(['theirs', 'mine'] as const).map((who) => (
                  <label key={who}>
                    <input
                      type="radio"
                      name={`st-clash-${c.part}`}
                      checked={c.pick === who}
                      onChange={() => settle(c, who)}
                    />
                    <Value look={c[who]} part={c.part} />
                    <span>
                      <b>
                        {c.part === 'colour'
                          ? (PALETTE.find((p) => p.color === inkOf(c[who]))
                              ?.name[locale] ?? inkOf(c[who]))
                          : c.part === 'corners'
                            ? w.look.corner[c[who].corners]
                            : c.part === 'tone'
                              ? w.look.tone[c[who].tone]
                              : c.part === 'signin'
                                ? m.signin[c[who].signin][0]
                                : c.part.startsWith('img:')
                                  ? slotOf(c.part.slice(4)).name[locale]
                                  : (valueOf(c[who], c.part) as string) ||
                                    x.clash.blank}
                      </b>
                      <small>
                        {who === 'mine' ? x.clash.mine : x.clash.live}
                      </small>
                    </span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        ) : null}
      </SaveDock>
    </div>
  );
}

/** A choice you can see before reading it. */
function Shapes<T extends string>({
  label,
  value,
  options,
  kind,
  onPick,
  children,
}: {
  children?: ReactNode;
  label: string;
  value: T;
  options: { id: T; text: string; style: CSSProperties }[];
  kind: string;
  onPick: (id: T) => void;
}) {
  return (
    <fieldset className="st-shapes" data-kind={kind}>
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.id}>
          <input
            type="radio"
            name={`st-${kind}`}
            checked={value === o.id}
            onChange={() => onPick(o.id)}
          />
          <i style={o.style} aria-hidden />
          <span>{o.text}</span>
        </label>
      ))}
      {children}
    </fieldset>
  );
}

/** Only what the person reading cannot know: that somebody else chose this. */
function By({ part }: { part: string }) {
  const { model, locale } = useStudio();
  const by = model.look.by?.[part];
  return by ? (
    <p className="st-by">{lookWords(locale).by(by.name, ago(by.at, locale))}</p>
  ) : null;
}

/** One text in both languages. One of them is enough. */
function Pair({
  id,
  title,
  why,
  labels,
  value,
  hint,
  parts,
  hideBy,
  onChange,
  onFocus,
  children,
}: {
  hideBy: boolean;
  id: string;
  title: string;
  why: string;
  labels: { en: string; ar: string };
  value: Two;
  hint?: string;
  parts: readonly [string, string];
  onChange: (v: Two) => void;
  onFocus?: (l: 'en' | 'ar' | null) => void;
  children?: ReactNode;
}) {
  return (
    <fieldset className="st-words" data-pair={id}>
      <legend>{title}</legend>
      <p>{why}</p>
      {(['en', 'ar'] as const).map((l) => (
        <label key={l}>
          {labels[l]}
          <input
            type="text"
            lang={l}
            dir={l === 'ar' ? 'rtl' : 'ltr'}
            maxLength={1000}
            value={value[l]}
            placeholder={hint}
            onFocus={() => onFocus?.(l)}
            onBlur={() => onFocus?.(null)}
            onChange={(e) => onChange({ ...value, [l]: e.target.value })}
          />
        </label>
      ))}
      {hideBy ? null : <By part={parts[0]} />}
      {children}
    </fieldset>
  );
}

function Value({ look, part }: { look: Draft; part: string }) {
  if (part === 'colour')
    return <i style={css({ '--c': inkOf(look) })} aria-hidden />;
  const v = part.startsWith('img:') ? valueOf(look, part) : null;
  return v ? (
    <i aria-hidden style={{ inlineSize: 36, blockSize: 36, borderRadius: 8 }}>
      <Pic value={v} slot={slotOf(part.slice(4))} fit="contain" />
    </i>
  ) : null;
}

/** The two ways the sign-in page can look, as small pages. */
function Styles({
  value,
  theme,
  picture,
  onPick,
}: {
  value: LoginStyle;
  theme: 'light' | 'dark';
  picture: Picture | null;
  onPick: (v: LoginStyle) => void;
}) {
  const { locale } = useStudio();
  const m = more(locale).look;
  return (
    <fieldset className="st-styles">
      <legend className="sr-only">{m.modes.signin}</legend>
      {(['smoke', 'coach'] as const).map((id) => (
        <label key={id}>
          <input
            type="radio"
            name="st-signin"
            checked={value === id}
            onChange={() => onPick(id)}
          />
          <i aria-hidden>
            {id === 'smoke' ? (
              // eslint-disable-next-line @next/next/no-img-element -- a still of the real moving panel
              <img src={`/po-studio/smoke-${theme}.webp`} alt="" />
            ) : picture ? (
              <Pic value={picture} slot={COACH} />
            ) : (
              <Plus size={22} />
            )}
          </i>
          <b>{m.signin[id][0]}</b>
          <small>{m.signin[id][1]}</small>
        </label>
      ))}
    </fieldset>
  );
}

/* --------------------------------------------------------------- stage */

const SIZE = { phone: [390, 780], wide: [1120, 700] } as const;

function Stage({
  look,
  theme,
  screen,
  wait,
  wide,
  crop,
  onPick,
  say,
}: {
  /** The name being typed is the name that is shown, whatever the page's own language. */
  say: 'en' | 'ar' | null;
  look: Draft;
  theme: 'light' | 'dark';
  screen: Screen;
  /** Which of the waiting pictures is on it. */
  wait: string;
  wide: boolean;
  /** On a phone the top of the screen is enough, so the colours stay in reach beside it. */
  crop: boolean;
  onPick: (slot: Slot) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [w0, h0] = SIZE[wide ? 'wide' : 'phone'];
  const scale = crop
    ? Math.min(0.52, (width - 24) / w0)
    : Math.min(1, 494 / h0, (width - 8) / w0);
  const edge = wide ? 1 : 6;
  const b = deriveBrand(inkOf(look))[theme];
  /* The next screen comes from the side it lies on; going back brings it from the other. */
  const at = SCREENS.indexOf(screen);
  const [last, setLast] = useState(at);
  const [side, setSide] = useState(0);
  if (last !== at) {
    setSide(Math.sign(at - last));
    setLast(at);
  }
  /* Lights going on or off happen to one and the same screen, so it dissolves in place. */
  const [lit, setLit] = useState({ theme, wide, swap: false });
  if (lit.theme !== theme || lit.wide !== wide)
    setLit({ theme, wide, swap: lit.wide === wide });
  const { ws, model, w, locale } = useStudio();
  const facts = useMemo(
    () => ({
      ws,
      model,
      w,
      locale,
      names: say ? { ar: look.names[say], en: look.names[say] } : look.names,
    }),
    [ws, model, w, locale, look.names, say],
  );
  const way = side * (locale === 'ar' ? -1 : 1);
  const shows = { images: look.images, wide, onPick };
  return (
    <ScreenContext.Provider value={facts}>
      <div className="st-stage-box" ref={ref} aria-hidden>
        {width ? (
          /* One device that widens or narrows, never two that trade places. */
          <div
            className="st-device"
            data-wide={wide || undefined}
            data-crop={crop || undefined}
            style={{
              inlineSize: w0 * scale + edge * 2,
              blockSize: crop ? 240 : h0 * scale + edge * 2,
            }}
          >
            <AnimatePresence mode="popLayout" initial={false} custom={lit.swap}>
              <motion.div
                key={`${wide}${theme}`}
                custom={lit.swap}
                variants={{
                  off: { opacity: 0 },
                  on: (swap: boolean) => ({
                    opacity: 1,
                    transition: swap ? { duration: 0.24 } : handover,
                  }),
                  gone: (swap: boolean) =>
                    swap
                      ? { opacity: 0.99, transition: { duration: 0.24 } }
                      : { opacity: 0, transition: makeWay },
                }}
                className="st-app"
                data-scope-theme={theme}
                data-wide={wide || undefined}
                style={{
                  ...css({
                    '--st-b': b.fill,
                    '--st-on-b': b.onFill,
                    '--st-b-text': b.text,
                    '--st-app': SURFACE_TINT[look.tone][theme],
                    '--st-r': `${CORNER_RADIUS[look.corners]}px`,
                  }),
                  inlineSize: w0,
                  blockSize: h0,
                  scale,
                  x: '-50%',
                }}
                initial="off"
                animate="on"
                exit="gone"
              >
                <AnimatePresence mode="popLayout" initial={false} custom={way}>
                  <motion.div
                    key={screen === 'wait' ? wait : screen}
                    className="st-app-screen"
                    custom={way}
                    variants={{
                      from: (s: number) => ({ opacity: 0, x: s * 56 }),
                      here: { opacity: 1, x: 0 },
                      gone: (s: number) => ({
                        opacity: 0,
                        x: s * -56,
                        transition: makeWay,
                      }),
                    }}
                    initial="from"
                    animate="here"
                    exit="gone"
                    transition={handover}
                  >
                    {screen === 'home' ? (
                      <Home wide={wide} />
                    ) : screen === 'staff' ? (
                      <Team wide={wide} />
                    ) : screen === 'join' ? (
                      <Join {...shows} mode={theme} />
                    ) : screen === 'signin' ? (
                      <SignIn
                        {...shows}
                        own={look.signin === 'coach'}
                        mode={theme}
                      />
                    ) : (
                      <Wait {...shows} at={wait} />
                    )}
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            </AnimatePresence>
          </div>
        ) : null}
      </div>
    </ScreenContext.Provider>
  );
}
