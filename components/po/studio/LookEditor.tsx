'use client';

/**
 * The workspace's look, chosen while looking at what its clients see. One editor for everybody who may change a look: the
 * studio's Appearance and the workspace owner's Settings. The stage is the client's own screen,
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
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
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
import { PALETTE, swatchVars } from './palette';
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
import { useDesk, useWords, type Kept } from './desk';
import type { Other, Part, PartChange } from './look-port';
import { lookWords } from './look-words';
import { ScreenContext } from './screen-facts';
import { Home, Join, SignIn, Team, Wait } from './Screens';
import { useWidth } from './store';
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
/** What was kept earlier, laid over what is published now. */
export function draftFrom(look: Saved, kept: Kept | undefined): unknown {
  const now = draftOf(look);
  const mine = Object.entries(kept ?? {}).reduce(
    (l, [part, { to }]) => withPart(l, part, setPart(l, part, to)),
    now,
  );
  return count(difference(mine, now)) ? mine : undefined;
}
function setPart(l: Draft, part: string, to: string | null): Draft {
  if (part.startsWith('img:')) {
    const images = { ...l.images };
    if (to === null) delete images[part.slice(4)];
    else images[part.slice(4)] = to;
    return { ...l, images };
  }
  const text = to ?? '';
  if (part === 'nameEn') return { ...l, names: { ...l.names, en: text } };
  if (part === 'nameAr') return { ...l, names: { ...l.names, ar: text } };
  if (part === 'altEn') return { ...l, alt: { ...l.alt, en: text } };
  if (part === 'altAr') return { ...l, alt: { ...l.alt, ar: text } };
  return { ...l, [part]: to };
}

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
const TIGHT = '(max-width: 1240px)';
const useTight = () =>
  useSyncExternalStore(
    (f) => {
      const q = matchMedia(TIGHT);
      q.addEventListener('change', f);
      return () => q.removeEventListener('change', f);
    },
    () => matchMedia(TIGHT).matches,
    () => false,
  );
const always = () => true;
/** Kept a moment after the last change, not at every step of a drag. */
const KEEP_AFTER = 900;
const isOwn = (l: { colour: string | null }) =>
  !PALETTE.some((p) => p.color === inkOf(l));

export function LookEditor() {
  const desk = useDesk();
  const { ws, port, commit, latest, look, can = always } = desk;
  const { locale, w } = useWords();
  const m = more(locale).look;
  const x = lookWords(locale);
  const compact = useCompactViewport();
  /* Five screens beside each other, where the picture and the choices share a small window. */
  const tight = useTight();
  const saved = useMemo(() => draftOf(look), [look]);
  const draft = (desk.draft as Draft | undefined) ?? saved;
  const setDraft = (next: Draft | null) => desk.setDraft(next ?? undefined);
  const modes = useMemo(
    () =>
      (['style', 'images', 'signin'] as const).filter(
        (id) => id !== 'signin' || can('signin'),
      ),
    [can],
  );
  const places = useMemo(() => PLACES.filter((s) => can(`img:${s.id}`)), [can]);
  /* An address may ask for the pictures or the sign-in page straight away. */
  const [mode, setMode] = useState<Mode>(() => {
    const asked = askedFor();
    return asked === 'signin' && !can('signin') ? 'style' : asked;
  });
  const [screen, setScreen] = useState<Screen>(
    mode === 'signin' ? 'signin' : mode === 'images' ? LOGO.screen : 'home',
  );
  const [slot, setSlot] = useState<Slot>(LOGO);
  const [from, setFrom] = useState<DOMRect | null>(null);
  const ink = inkOf(draft);
  /** The field for any colour is open. It opens by itself for a colour that is not one of the ten. */
  const [custom, setCustom] = useState(() => isOwn(draft));
  const own = isOwn(draft);
  const [wide, setWide] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [before, setBefore] = useState(false);
  const [sending, setSending] = useState(false);
  /* A draft from an earlier day: somebody may have published the same part since. That is asked before anything else. */
  const [clash, setClash] = useState<Clash[]>(() =>
    Object.entries(desk.kept ?? {}).flatMap(([part, k]) => {
      const by = look.by?.[part];
      return by &&
        (look.rev?.[part] ?? 0) > k.seen &&
        valueOf(draft, part) !== valueOf(saved, part)
        ? [{ part, ...by, theirs: saved, mine: draft }]
        : [];
    }),
  );
  /** What somebody else published while this page was open, said once after our own change is out. */
  const [news, setNews] = useState<string | null>(null);
  const [sure, setSure] = useState<Picture | null>(null);
  const [typing, setTyping] = useState<'en' | 'ar' | null>(null);
  /* Pictures the server already has, so trying again sends only what is missing. */
  const sent = useRef(new Map<string, Picture>());
  const stored = useRef(new Map<string, string>());
  const [lost, setLost] = useState(false);
  const d = difference(draft, saved);
  const n = count(d);
  /** LIFTER's own look, as far as it is this person's to choose. */
  const bare = partsOf(
    difference(draft, { ...PLAIN_LOOK, names: draft.names, alt: draft.alt }),
  )
    .filter(can)
    .reduce(
      (l, part) =>
        withPart(l, part, { ...PLAIN_LOOK, names: l.names, alt: l.alt }),
      draft,
    );
  const plain = bare === draft;
  const put = (next: Partial<Draft>) => {
    setBefore(false);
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
  /* Held down with a pointer or a key. On a phone, where nothing says "hold", a press turns it over and back. */
  const compare = compact
    ? {
        onClick: () => setBefore((v) => !v),
        'aria-pressed': before,
      }
    : {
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
  /* ------------------------------------------------ keeping it for later */
  /** Sends the pictures that are not there yet. One after the other: each upload builds on the one before it. */
  const send = async (l: Draft, list: readonly Slot[]) => {
    for (const s of list) {
      const v = l.images[s.id];
      if (!v || typeof v === 'string' || sent.current.get(s.id) === v) continue;
      const blob = await bake(v, slotOf(s.id));
      const file = new File([blob], `${s.id}.webp`, { type: blob.type });
      const at = await port.upload(
        s.id,
        file,
        s.id === BANNER.id && sure === v,
      );
      if (!at) return false;
      stored.current.set(s.id, at);
      sent.current.set(s.id, v);
    }
    return true;
  };
  const changesOf = (l: Draft, parts: readonly Part[]): PartChange[] =>
    parts.map((part) => {
      const v = valueOf(l, part);
      return {
        part,
        to:
          typeof v === 'string' || !v ? v : stored.current.get(part.slice(4))!,
        /* A part that was asked about has been seen as it is now. */
        seen:
          clash.some((c) => c.part === part && !c.pick) && desk.kept?.[part]
            ? desk.kept[part].seen
            : (look.rev?.[part] ?? 0),
      };
    });
  const [kept, setKept] = useState<'kept' | 'failed' | null>(
    port.keep && n ? 'kept' : null,
  );
  /** Everything that goes to the server goes one after the other. */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  /** What the server holds of this draft, and what is still on its way. */
  const mark = n
    ? JSON.stringify(partsOf(d).map((p) => [p, valueOf(draft, p)]))
    : '';
  const held = useRef(mark);
  const waits = useRef<(() => void) | null>(null);
  /** While it is being published nothing is kept: a draft that arrived after that would come back as a change. */
  const publishing = useRef(false);
  const keep = () => {
    if (publishing.current) return;
    waits.current = null;
    if (!port.keep || held.current === mark) return;
    const was = held.current;
    held.current = mark;
    const run = async () => {
      try {
        const parts = partsOf(d);
        /* A banner nobody has vouched for yet stays on this device. */
        const ready = d.images.filter((s) => s !== BANNER || !unsure);
        const ok =
          (await send(draft, ready)) &&
          (await port.keep!(
            changesOf(
              draft,
              parts.filter((p) => !(unsure && p === `img:${BANNER.id}`)),
            ),
          ));
        if (!ok) throw new Error('not kept');
        setKept(mark ? 'kept' : null);
      } catch {
        if (held.current === mark) held.current = was;
        setKept('failed');
      }
    };
    line.current = line.current.then(run);
  };
  const keepNow = useRef(keep);
  useEffect(() => {
    keepNow.current = keep;
  });
  const keeps = Boolean(port.keep);
  useEffect(() => {
    if (!keeps || held.current === mark) return;
    const go = () => keepNow.current();
    waits.current = go;
    const t = window.setTimeout(go, KEEP_AFTER);
    return () => window.clearTimeout(t);
  }, [keeps, mark]);
  /* Moving on inside LIFTER keeps it at once. Closing the window asks, as there may be no time left. */
  const risk = keeps && (kept === 'failed' || (unsure && n > 0));
  useEffect(() => {
    if (!keeps) return;
    const leave = (e: BeforeUnloadEvent) => {
      const waiting = waits.current !== null;
      waits.current?.();
      if (risk || (e.isTrusted && waiting)) e.preventDefault();
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [keeps, risk]);
  useEffect(() => () => waits.current?.(), []);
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
  /* On a phone the bar arrives with the first change. What was pressed stays in sight between the picture and the bar; when it
     already is, nothing moves. */
  const changing = n > 0;
  const began = useRef(changing);
  useEffect(() => {
    /* A draft that was already there moves nothing: the page opens where every page opens. */
    if (began.current) {
      began.current = changing;
      return;
    }
    if (!compact || !changing) return;
    const look = document.querySelector('.st-look');
    const stage = look?.querySelector('.st-look-stage');
    const dock = look?.querySelector<HTMLElement>('.st-dock');
    /* A finger does not leave the focus on a button in every browser: then it is the first part of the list. */
    const parts = '.st-look-side > :is(section, fieldset)';
    const pressed =
      document.activeElement?.closest(parts) ?? look?.querySelector(parts);
    if (!stage || !dock || !pressed) return;
    const over = pressed.previousElementSibling;
    const from = (
      over?.matches('.st-seg') ? over : pressed
    ).getBoundingClientRect();
    const at = stage.getBoundingClientRect();
    const held = getComputedStyle(stage);
    const sticks = held.position === 'sticky';
    const under = from.top - 10 - (sticks ? at.bottom : 60);
    /* Until it sticks, the picture goes up together with what is below it. */
    const free = sticks
      ? Math.max(0, at.top - parseFloat(held.insetBlockStart))
      : 0;
    const swatches = pressed.querySelector('.st-swatches') ?? pressed;
    /* Where the bar will stand, not where it is on its way up: the page moves together with it. */
    const bar =
      window.innerHeight -
      parseFloat(getComputedStyle(dock).insetBlockEnd) -
      dock.offsetHeight;
    const past = swatches.getBoundingClientRect().bottom + 12 - bar;
    const by =
      under < 0
        ? under
        : past > 0
          ? Math.min(past, Math.max(0, under) + free)
          : 0;
    if (by)
      window.scrollBy({
        top: by,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
  }, [compact, changing]);
  const asking = clash.length > 0;
  useEffect(() => {
    /* To the question itself: on one of its answers it would look chosen. */
    if (asking)
      document
        .querySelector<HTMLElement>('.st-clash')
        ?.focus({ preventScroll: true });
  }, [asking]);
  /* Somebody else's change arrived by itself, while nothing was being edited here. It is said, not slipped in. */
  const [known, setKnown] = useState(look);
  if (known !== look) {
    setKnown(look);
    const came = Object.entries(look.by ?? {}).filter(
      ([p]) => (look.rev?.[p] ?? 0) > (known.rev?.[p] ?? 0),
    );
    if (came.length) {
      setNews(
        x.came(
          came[0]![1].name,
          came.map(([p]) => p),
        ),
      );
      setCustom(isOwn(look));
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
    const changes = changesOf(draft, partsOf(d));
    let met: Other[] = [];
    let kept: Other[] = [];
    const answer = await commit(async () => {
      const said = await port.publish(changes, look.rev ?? {});
      if (said.status === 'clash') met = said.parts;
      if (said.status === 'ok') kept = said.kept;
      return said.status === 'clash' ? 'changed' : said.status;
    });
    /* The answer was lost on the way, and the look read since says that all of it is out, by this person. */
    const now = latest();
    const out =
      answer === 'failed' &&
      changes.every(
        ({ part, seen }) => (now.rev?.[part] ?? 0) > seen && !now.by?.[part],
      );
    const got = out ? 'ok' : answer;
    setKnown(latest());
    if (got === 'ok') {
      sent.current.clear();
      held.current = '';
      setKept(null);
      setClash([]);
      setDraft(null);
      setCustom(isOwn(latest()));
      setNews(
        kept.length
          ? x.kept(
              kept[0]!.name,
              kept.map((k) => k.part),
            )
          : null,
      );
    } else if (got === 'changed') {
      const live = draftOf(latest());
      const next = over(live, draft, saved);
      setNews(null);
      setClash(met.map((o) => ({ ...o, theirs: live, mine: next })));
      setDraft(count(difference(next, live)) ? next : null);
    }
    return got;
  };
  const settle = (at: Clash, pick: 'theirs' | 'mine') => {
    const next = withPart(draft, at.part, at[pick]);
    const all = clash.map((c) => (c === at ? { ...c, pick } : c));
    if (at.part === 'colour') setCustom(isOwn(next));
    setDraft(count(difference(next, saved)) ? next : null);
    setClash(all);
  };
  /** One change taken back; the others stay. */
  const back = (part: Part) => {
    const next = withPart(draft, part, saved);
    if (part === 'colour') setCustom(isOwn(next));
    setClash(clash.filter((c) => c.part !== part));
    setDraft(count(difference(next, saved)) ? next : null);
  };
  const nameOf = (part: Part) =>
    part.startsWith('img:')
      ? slotOf(part.slice(4)).name[locale]
      : x.chip[part]!;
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
    waits.current = null;
    publishing.current = true;
    const got = await sendAndPublish().finally(() => {
      publishing.current = false;
    });
    /* Not out: what the pause held back is kept now, as the page then stands. */
    if (got !== 'ok') window.setTimeout(() => keepNow.current());
    return got;
  };
  const sendAndPublish = async () => {
    const put = d.images.filter((s) => draft.images[s.id]);
    setLost(false);
    try {
      setSending(put.some((s) => typeof draft.images[s.id] !== 'string'));
      /* What is being kept arrives first, so the two never cross. */
      await line.current;
      if (!(await send(draft, put))) {
        setLost(true);
        return 'failed' as const;
      }
    } catch {
      setLost(true);
      return 'failed' as const;
    } finally {
      setSending(false);
    }
    return publishParts();
  };
  const shown = before ? saved : draft;
  const mine = n > 0 && !before;
  return (
    <div className="st-look" data-edit={mode}>
      <section className="st-look-stage" data-mode={theme}>
        <header>
          <Seg
            label={w.look.screen}
            value={screen}
            options={SCREENS.map((id) => ({
              id,
              text:
                id === 'staff'
                  ? x.staff
                  : id === 'home' && tight
                    ? x.app
                    : m.screens[id],
            }))}
            onChange={setScreen}
          />
          {/* What stands on the stage is one of two things, and it is always said which. */}
          <p className="st-live" data-new={mine || undefined}>
            <i aria-hidden />
            <span key={String(mine)} role="status">
              {compact ? (
                <b aria-hidden>{x.short[mine ? 'mine' : 'live']}</b>
              ) : null}
              <span className={compact ? 'sr-only' : undefined}>
                {mine
                  ? w.look.fresh
                  : screen === 'staff'
                    ? x.teamNow
                    : w.look.live}
              </span>
            </span>
          </p>
          <span>
            <button
              type="button"
              className="st-btn st-compare"
              aria-label={compact ? x.peek : w.look.compare}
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
          may={can}
          aim={
            mode === 'style' ? 'colour' : slot === BANNER ? 'picture' : 'name'
          }
          say={typing}
        />
        {news && !n ? (
          <footer>
            <p role="status" data-news>
              {news}
            </p>
          </footer>
        ) : (screen === 'signin' || screen === 'wait') &&
          !wide &&
          !can('signin') ? (
          /* The two pages whose pictures are not this person's to choose. */
          <footer>
            <p data-note>{x.lifterHere}</p>
          </footer>
        ) : null}
      </section>
      <div className="st-look-side st-in">
        <Seg
          label={m.parts}
          value={mode}
          options={modes.map((id) => ({
            id,
            text:
              id === 'images' && !can('signin')
                ? x.nameAndPictures
                : id !== 'style'
                  ? x.modes[id]
                  : can('corners')
                    ? m.modes[id]
                    : x.chip.colour!,
          }))}
          onChange={turn}
        />
        {mode === 'style' ? (
          <>
            <section>
              <header>
                <h2>{w.look.colour}</h2>
                <span>
                  {PALETTE.find((p) => p.color === ink)?.name[locale]}{' '}
                  <bdi dir="ltr">{ink}</bdi>
                </span>
              </header>
              <div className="st-swatches" role="group" aria-label={m.colours}>
                {PALETTE.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={ink === p.color}
                    aria-label={p.name[locale]}
                    data-tip={compact ? undefined : p.name[locale]}
                    style={css(swatchVars(p.color))}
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
                  aria-pressed={own}
                  aria-expanded={custom}
                  aria-label={w.look.custom}
                  data-tip={w.look.custom}
                  style={own ? css(swatchVars(ink)) : undefined}
                  onClick={() => setCustom((v) => !v)}
                >
                  {own ? (
                    <Check size={18} strokeWidth={3} aria-hidden />
                  ) : (
                    <Plus size={18} strokeWidth={2.5} aria-hidden />
                  )}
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
            {can('corners') ? (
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
            ) : null}
            {can('tone') ? (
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
            ) : null}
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
              slots={places}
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
              put(bare);
            }}
          >
            <RotateCcw size={16} aria-hidden />
            {can('corners') ? m.reset : x.reset}
          </button>
        )}
        {can('corners') || !compact ? null : (
          <p className="st-look-tip">{x.lifters}</p>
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
        failed={lost ? m.bad.send : x.notOut}
        blocked={needs || undecided}
        what={
          <span className="st-look-what">
            {d.colour && !asking && n < 2 ? (
              <>
                <i style={css({ '--c': inkOf(saved) })} aria-hidden />
                <ChevronRight size={14} className="dk-flip" aria-hidden />
                <i style={css({ '--c': ink })} aria-hidden />
              </>
            ) : null}
            <span>
              {asking || n > 1 ? null : (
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
                          : kept === 'failed'
                            ? x.notKept
                            : kept
                              ? compact
                                ? x.keptShort
                                : x.keptWhy
                              : compact || !can('corners')
                                ? x.reachShort(partsOf(d))
                                : x.reach(ws.label, partsOf(d))}
              </small>
            </span>
          </span>
        }
        onUndo={() => {
          setClash([]);
          setDraft(null);
          setCustom(isOwn(saved));
        }}
        onSave={publish}
      >
        {clash.length ? (
          <div
            className="st-clash"
            role="group"
            tabIndex={-1}
            aria-label={x.clash.first}
          >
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
        ) : n > 1 ? (
          <ul className="st-changes" aria-label={x.changes}>
            {partsOf(d).map((part) => (
              <li key={part}>
                {part === 'colour' ? (
                  <i style={css({ '--c': ink })} aria-hidden />
                ) : null}
                <span>{nameOf(part)}</span>
                <button
                  type="button"
                  aria-label={x.putBack(nameOf(part))}
                  onClick={() => back(part)}
                >
                  <X size={14} strokeWidth={2.4} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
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
  const { look } = useDesk();
  const { locale } = useWords();
  const by = look.by?.[part];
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
  const { locale } = useWords();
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
  may,
  aim,
  say,
}: {
  may: (part: Part) => boolean;
  /** What is being changed. Where only part of the screen fits, that is the part that shows. */
  aim: 'colour' | 'picture' | 'name';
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
    ? Math.min(0.52, (width - 152) / w0)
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
  const { ws, now } = useDesk();
  const { w, locale } = useWords();
  const facts = useMemo(
    () => ({
      ws,
      model: { now },
      w,
      locale,
      names: say ? { ar: look.names[say], en: look.names[say] } : look.names,
    }),
    [ws, now, w, locale, look.names, say],
  );
  /* Cut to its upper part, the screen is moved up until what is being changed can be seen. */
  const box = useRef<HTMLDivElement>(null);
  const [lift, setLift] = useState(0);
  const stand = useCallback(() => {
    const el = box.current;
    if (!crop || !el) return setLift(0);
    const at = [
      ...el.querySelectorAll<HTMLElement>(`.st-app [data-aim~='${aim}']`),
    ].pop();
    const app = at?.closest<HTMLElement>('.st-app');
    if (!at || !app) return setLift(0);
    const by = at.getBoundingClientRect(),
      top = app.getBoundingClientRect().top;
    const least = by.bottom - top + 16 - el.clientHeight + 6;
    if (least <= 0) return setLift(0);
    /* It starts at a whole block, never through the middle of one. */
    const starts = [
      ...app.querySelectorAll(
        '.st-app-top, .st-app-body > *, .st-app-art, .st-app-form > header, .st-app-form > div > *',
      ),
    ]
      .map((x) => x.getBoundingClientRect().top - top - 6)
      .filter((y) => y >= least && y <= by.top - top - 6);
    setLift(Math.round(starts.length ? Math.min(...starts) : least));
  }, [crop, aim]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(stand);
    watch.observe(el);
    return () => watch.disconnect();
  }, [stand, width]);
  useLayoutEffect(stand, [stand, screen, look.images]);
  const way = side * (locale === 'ar' ? -1 : 1);
  const shows = { images: look.images, wide, onPick, may };
  return (
    <ScreenContext.Provider value={facts}>
      <div className="st-stage-box" ref={ref} aria-hidden>
        {width ? (
          /* One device that widens or narrows, never two that trade places. */
          <div
            ref={box}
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
                  translate: `0 ${-lift}px`,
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
