'use client';

/* One update, written where it is read. The message stands in the app that is being looked at; the other language of the
   line under the hand stands beside it, so the message itself never changes shape. */
import {
  Keyboard,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CircleAlert,
  Copy,
  EllipsisVertical,
  Eye,
  Monitor,
  Moon,
  PenLine,
  Plus,
  Settings2,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  BLOCK_TYPES,
  cloneBlock,
  cloneScreen,
  effectiveStatus,
  move,
  newBlock,
  PORTALS,
  screensFor,
  uid,
  type Block,
  type BlockType,
  type ButtonAction,
  type Portal,
  type Screen,
  type Tour,
} from '../../../lib/platform-owner/releases';
import { isSignOut } from '../../../lib/device/here';
import { pageFor } from '../../../lib/platform-owner/tour-pages';
import {
  mapSet,
  neededFields,
  nextVersion,
  other,
  readText,
  sets,
  troubles,
  usedVersions,
  writeText,
  wordsOf,
  type Field,
  type Lang,
  type Row,
  type Trouble,
} from '../../../lib/releases/model';
import { askForKeys, tellPageKeys } from '../deck/pageKeys';
import { ToursAs } from '../../releases/message/Message';
import { Out, partOf, useAwake } from './Apps';
import { AppWindow, StageWindow, type Look } from './AppWindow';
import { BlockSettings, hasSettings } from './BlockSettings';
import { gets, HowClause, setPortals, theirName, WhoClause } from './Clauses';
import {
  APP,
  BLOCK,
  cap,
  count,
  deskCopy,
  fill,
  howClause,
  people,
  whenText,
  whoClause,
} from './copy';
import { onKeys } from './keys';
import { menuFor, resultText, type RowDo } from './Landing';
import { Glyph, State } from './marks';
import { useDesk, type Event, type Why } from './port';
import { goodVersion, SendPanel, troubleText } from './Send';
import { Stage, type StageHandle } from './Stage';
import { Btn, EditText, Menu, Pop, Tool, Tray, useMedia, useSize } from './ui';
import { fieldsOf, Writing, type Slot, type Spot } from './Writing';

type Mode = 'write' | 'read' | 'pair';
type Box = { x: number; y: number; w: number; h: number };

/** How many words each language needs, and how many of them stand. */
function written(row: Row, l: Lang) {
  let all = 1;
  let done = row.title[l].trim() ? 1 : 0;
  if (row.summary.en.trim() || row.summary.ar.trim()) {
    all += 1;
    if (row.summary[l].trim()) done += 1;
  }
  for (const { screens } of sets(row))
    for (const s of screens)
      for (const b of s.blocks)
        for (const f of neededFields(b)) {
          all += 1;
          if (readText(b, f)?.[l].trim()) done += 1;
        }
  return { all, done };
}

export function Editor({
  row,
  mine,
  onSaved,
  rows,
  tours,
  lang,
  theme,
  startView,
  startWho = false,
  startGap = false,
  onView,
  onChange,
  onClose,
  onDo,
  onClash,
  say,
}: {
  /** Another window was first: read its words, or keep these as an update of their own. */ onClash: (
    what: 'take' | 'copy',
  ) => void;
  row: Row;
  /** Something was written here that may not be saved yet. Otherwise it is only looked at. */ mine: boolean;
  onSaved: (r: Row) => void;
  rows: readonly Row[];
  tours: readonly Tour[];
  lang: Lang;
  theme: 'light' | 'dark';
  startView: Portal;
  startWho?: boolean;
  /** Opens on the first thing that is missing. */ startGap?: boolean;
  onView: (p: Portal) => void;
  onChange: (r: Row) => void;
  onClose: () => void;
  onDo: (r: Row, a: RowDo) => void;
  say: (text: string, undo?: () => void) => void;
}) {
  const c = deskCopy(lang);
  const desk = useDesk();
  const status = effectiveStatus(row, new Date());
  const unsure = status === 'draft' && row.attempt?.result === 'unknown';
  const locked = status !== 'draft' || unsure;
  const [view, setView] = useState<Portal>(
    row.portals.includes(startView) ? startView : (row.portals[0] ?? startView),
  );
  const [pair, setPair] = useState<Portal>(
    () =>
      row.portals.find((p) => p !== view) ??
      (view === 'client' ? 'trainer' : 'client'),
  );
  const [write, setWrite] = useState<Lang>(lang);
  const phone = useMedia('(max-width: 767px)');
  // As the owner's own screen is, until something else is chosen.
  const [own, setOwn] = useState<Partial<Omit<Look, 'lang'>>>({});
  const look: Omit<Look, 'lang'> = {
    theme: own.theme ?? theme,
    device: own.device ?? (phone ? 'phone' : 'desktop'),
  };
  const setLook = (next: Omit<Look, 'lang'>) => setOwn(next);
  const [asked, setMode] = useState<Mode>('write');
  const mode: Mode = locked && asked === 'write' ? 'read' : asked;
  const [part, setPart] = useState(0);
  const [spot, setSpot] = useState<Spot>({ block: null, field: null });
  const [settings, setSettings] = useState(false);
  const [who, setWho] = useState(startWho);
  const [ver, setVer] = useState(false);
  const [send, setSend] = useState(Boolean(row.attempt) && status === 'draft');
  const [note, setNote] = useState('');
  const [ref, width] = useSize<HTMLDivElement>();
  const reduced = useReducedMotion();
  const stage = useRef<StageHandle>(null);
  const [arrived, setArrived] = useState<{
    how: 'out' | 'planned';
    row: Row;
    there: boolean;
  } | null>(null);
  const dock = width > 0 && width < 980;
  const [height, setHeight] = useState(600);
  useEffect(() => {
    const read = () =>
      setHeight(
        Math.round(
          Math.min(
            720,
            Math.max(
              window.innerWidth < 768 ? 560 : 430,
              window.innerHeight - 338,
            ),
          ),
        ),
      );
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);

  /* Saving ------------------------------------------------------------ */
  /** Another window was first, or it is out or deleted by now: nothing is written over that until somebody chooses. */
  const [clash, setClash] = useState<Extract<
    Why,
    'elsewhere' | 'not_draft' | 'gone'
  > | null>(null);
  /** While an update is on its way out no draft may be saved over it. */
  const [hush, setHush] = useState(false);
  const words = useMemo(() => wordsOf(row), [row]);
  /** The words the server has, as far as this window knows. */
  const [there, setThere] = useState(() =>
    row.revision && !desk.kept[row.id] ? words : '',
  );
  const [sending, setSending] = useState(false);
  /** The words that could not be saved. */
  const [failed, setFailed] = useState<string | null>(null);
  // Looking at an update writes nothing, whatever is read about it meanwhile.
  const owed = mine && !locked && words !== there;
  const save =
    failed === words ? 'unsaved' : owed || sending ? 'saving' : 'saved';
  const turn = useRef(0);
  const { save: keep } = desk;
  const store = useCallback(
    async (r: Row) => {
      const now = (turn.current += 1);
      const sent = wordsOf(r);
      setSending(true);
      const answer = await keep({ ...r, updatedAt: new Date().toISOString() });
      // An older answer never speaks for newer words.
      if (now !== turn.current) return answer.ok;
      setSending(false);
      setFailed(answer.ok ? null : sent);
      if (answer.ok) {
        setThere(sent);
        onSaved(r);
      } else if (
        answer.code === 'elsewhere' ||
        answer.code === 'not_draft' ||
        answer.code === 'gone'
      )
        setClash(answer.code);
      else if (answer.code === 'signed_out') say(c.signedOut);
      return answer.ok;
    },
    [keep, onSaved, say, c],
  );
  /** While it goes out, the answer to a save that was still on its way says nothing any more. */
  const quiet = useCallback((on: boolean) => {
    if (on) {
      turn.current += 1;
      setSending(false);
    }
    setHush(on);
  }, []);
  useEffect(() => {
    // Words taken back while they were on their way are owed again as soon as that is known.
    if (!owed || hush || clash || failed === words) return;
    const t = window.setTimeout(() => void store(row), 700);
    return () => window.clearTimeout(t);
  }, [owed, row, words, failed, hush, clash, store]);
  // A dropped connection comes back: what waits is saved without anybody asking.
  useEffect(() => {
    if (save !== 'unsaved' || clash || locked) return;
    const again = () => void store(row);
    window.addEventListener('online', again);
    const t = window.setInterval(again, 20_000);
    return () => {
      window.removeEventListener('online', again);
      window.clearInterval(t);
    };
  }, [save, clash, locked, row, store]);
  useEffect(() => {
    if (save === 'saved' || locked) return;
    const stay = (e: BeforeUnloadEvent) => {
      // Signing out: words kept for this person alone are still theirs afterwards.
      if (isSignOut(e) && !clash && desk.shelter(row)) return;
      e.preventDefault();
    };
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [save, locked, clash, desk, row]);
  // However the page is left (our button, the browser's Back, a link), the last words are saved on the way out.
  const live = useRef({
    row,
    owed,
    locked,
    hush: hush || clash !== null,
    on: true,
  });
  useEffect(() => {
    live.current = {
      row,
      owed,
      locked,
      hush: hush || clash !== null,
      on: true,
    };
  });
  useEffect(() => {
    const out = (leaving: boolean) => {
      const now = live.current;
      if (now.owed && !now.hush)
        void keep({ ...now.row, updatedAt: new Date().toISOString() }, leaving);
    };
    const closing = () => out(true);
    window.addEventListener('pagehide', closing);
    return () => {
      window.removeEventListener('pagehide', closing);
      out(false);
      live.current.on = false;
    };
  }, [keep]);

  /* The words in view --------------------------------------------------- */
  const inIt = row.portals.includes(view);
  const awake = useAwake(view);
  const show = useCallback(
    (p: Portal) => {
      setView(p);
      onView(p);
      setPart(0);
      setSpot({ block: null, field: null });
      setSettings(false);
    },
    [onView],
  );
  const setOf = row.contentMode === 'per_portal' && inIt ? view : null;
  const screens = screensFor(row, view);
  const at = Math.min(part, Math.max(0, screens.length - 1));
  const screen = screens[at];
  const readers = setOf ? [setOf] : row.portals;
  const change = useCallback(
    (f: (s: Screen[]) => Screen[]) => onChange(mapSet(row, setOf, f) as Row),
    [row, setOf, onChange],
  );
  const changeBlocks = useCallback(
    (f: (b: Block[]) => Block[]) =>
      change((all) =>
        all.map((s, i) => (i === at ? { ...s, blocks: f(s.blocks) } : s)),
      ),
    [change, at],
  );
  const changeBlock = (id: string, f: (b: Block) => Block) =>
    changeBlocks((all) => all.map((b) => (b.id === id ? f(b) : b)));
  const chosen = screen?.blocks.find((b) => b.id === spot.block) ?? null;
  const stops = useMemo(
    () =>
      locked ? [] : troubles(row, tours, { used: usedVersions(rows, row.id) }),
    [row, rows, tours, locked],
  );
  const undo = () => {
    const was = row;
    return () => onChange(was);
  };

  /* Moving through what is missing ---------------------------------------- */
  const els = useRef(new Map<string, HTMLElement>());
  const twin = useRef<HTMLElement | null>(null);
  const goal = useRef<{ key: string; twin: boolean } | null>(null);
  const stay = useRef(0);
  useEffect(() => () => window.clearTimeout(stay.current), []);
  const reg = (key: string) => (el: HTMLElement | null) => {
    if (el) els.current.set(key, el);
    else els.current.delete(key);
  };
  const keyOf = (b: string | null, f: Field | null) => `${b ?? 'top'}|${f}`;
  useEffect(() => {
    const g = goal.current;
    if (!g) return;
    let t = 0;
    let left = 30;
    // The line may only just be coming up in another app or part, so it is waited for.
    const look = () => {
      const el = els.current.get(g.key);
      el?.focus();
      // Only once the hand really is in the line is it done.
      if (!el || document.activeElement !== el)
        return void (left-- > 0 && (t = window.setTimeout(look, 60)));
      goal.current = null;
      if (g.twin) window.setTimeout(() => twin.current?.focus(), 30);
      stay.current = window.setTimeout(() => {
        // Something that closed at the same moment may have taken it back to its button.
        if (
          !document.activeElement ||
          document.activeElement === document.body ||
          document.activeElement.matches('.rd-gap, .mt')
        )
          (g.twin ? twin.current : els.current.get(g.key))?.focus();
      }, 260);
    };
    t = window.setTimeout(look, 60);
    return () => window.clearTimeout(t);
  });
  const [step, setStep] = useState(-1);
  const go = (t: Trouble) => {
    setSend(false);
    setMode('write');
    setSettings(false);
    if (t.kind === 'title' || t.kind === 'summary') {
      goal.current = { key: keyOf(null, t.kind), twin: t.lang !== write };
      setSpot({ block: null, field: t.kind });
    } else if (
      t.kind === 'version' ||
      t.kind === 'version_form' ||
      t.kind === 'version_used'
    )
      window.setTimeout(() => setVer(true), 60);
    else if (t.kind === 'nobody' || t.kind === 'nowhere')
      window.setTimeout(() => setWho(true), 60);
    else if ('at' in t) {
      setView(
        t.at.portal ??
          (t.kind === 'page' || t.kind === 'tour'
            ? t.portal
            : row.portals.includes(view)
              ? view
              : row.portals[0]!),
      );
      setPart(t.at.screen);
      setSpot({ block: t.at.blockId, field: t.at.field });
      if (t.kind === 'words')
        goal.current = {
          key: keyOf(t.at.blockId, t.at.field),
          twin: t.lang !== write,
        };
      else window.setTimeout(() => setSettings(true), 120);
    }
  };
  const nextStop = () => {
    const n = (step + 1) % stops.length;
    setStep(n);
    go(stops[n]!);
  };

  useEffect(() => {
    if (!startGap || locked) return;
    const t = window.setTimeout(nextStop, 620);
    return () => window.clearTimeout(t);
    // Once, when it is opened that way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* The line under the hand, in its other language ----------------------------- */
  const far = other(write);
  const beside = (() => {
    if (mode !== 'write' || locked || !spot.field) return null;
    if (spot.block === null) {
      const k = spot.field as 'title' | 'summary';
      return {
        value: row[k][far],
        set: (v: string) => onChange({ ...row, [k]: { ...row[k], [far]: v } }),
        many: false,
      };
    }
    const words = chosen ? readText(chosen, spot.field) : null;
    if (!words || !chosen) return null;
    return {
      value: words[far],
      set: (v: string) =>
        changeBlock(chosen.id, (b) => writeText(b, spot.field!, far, v)),
      many: chosen.type === 'text',
    };
  })();
  const needed =
    spot.block === null
      ? spot.field === 'title' || Boolean(row.summary[write])
      : Boolean(
          chosen && spot.field && neededFields(chosen).includes(spot.field),
        );
  const fields = [
    'top|title',
    'top|summary',
    ...(screen?.blocks.flatMap((b) => fieldsOf(b).map((f) => keyOf(b.id, f))) ??
      []),
  ];
  const onTab = (
    e: KeyboardEvent<HTMLElement>,
    key: string,
    inTwin: boolean,
  ) => {
    if (e.key !== 'Tab' || !beside) return;
    const i = fields.indexOf(key);
    if (!inTwin && !e.shiftKey) {
      e.preventDefault();
      twin.current?.focus();
    } else if (inTwin && e.shiftKey) {
      e.preventDefault();
      els.current.get(key)?.focus();
    } else if (inTwin && fields[i + 1]) {
      e.preventDefault();
      els.current.get(fields[i + 1]!)?.focus();
    }
  };
  const nowKey = keyOf(spot.block, spot.field);
  useEffect(() => {
    if (!dock || !spot.block) return;
    // The dock covers the lower part of the window: the line being written is brought above it.
    const t = window.setTimeout(() => {
      const line =
        (spot.field && els.current.get(keyOf(spot.block, spot.field))) ||
        document.querySelector(`[data-block="${spot.block}"]`);
      const top = document
        .querySelector('.rd-dock')
        ?.getBoundingClientRect().top;
      const at = line?.getBoundingClientRect();
      if (!at || top === undefined) return;
      const over = at.bottom + 20 - top;
      const under = at.top - 76;
      const by =
        over > 0 ? Math.min(over, Math.max(0, under)) : under < 0 ? under : 0;
      if (by)
        window.scrollBy({ top: by, behavior: reduced ? 'instant' : 'smooth' });
    }, 140);
    return () => window.clearTimeout(t);
  }, [dock, spot.block, spot.field, beside?.value, row, reduced, awake]);
  const missing = Boolean(beside && needed && !beside.value.trim());
  const Beside = beside ? (
    <div
      className="rd-twin"
      data-missing={missing || undefined}
      dir={far === 'ar' ? 'rtl' : 'ltr'}
      lang={far}
    >
      <span
        className="rd-twin-name"
        lang={lang}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
      >
        <i aria-hidden>{far === 'ar' ? 'ع' : 'EN'}</i>
        {c.inOther[far]}
        {missing ? (
          <b>{c.isMissing}</b>
        ) : beside.value.trim() ? (
          <Check size={15} strokeWidth={2.6} aria-hidden />
        ) : null}
      </span>
      <EditText
        key={`${nowKey}|${far}|${view}`}
        value={beside.value}
        onChange={beside.set}
        label={c.inOther[far]}
        placeholder={deskCopy(far).otherPh}
        lang={far}
        many={beside.many}
        refAs={(el) => {
          twin.current = el;
        }}
        onKeyDown={(e) => onTab(e, nowKey, true)}
      />
    </div>
  ) : null;

  /* A line that was missing and now stands in both languages is sealed: once, where the eye is. */
  const [sealed, setSealed] = useState('');
  const wasMissing = useRef('');
  useEffect(() => {
    if (missing) return void (wasMissing.current = nowKey);
    if (wasMissing.current !== nowKey || !spot.field) return;
    const t = window.setTimeout(() => {
      wasMissing.current = '';
      setSealed(nowKey);
      window.setTimeout(() => setSealed(''), 900);
    }, 650);
    return () => window.clearTimeout(t);
  }, [missing, nowKey, spot.field, beside?.value]);

  /* Placing what helps at the line it belongs to ------------------------------------------- */
  const layer = useRef<HTMLDivElement>(null);
  const [at2, setAt2] = useState<{
    line: Box;
    block: Box;
    card: Box;
    media: Box | null;
    w: number;
    h: number;
  } | null>(null);
  const measure = useCallback(() => {
    const host = layer.current?.closest<HTMLElement>('.sg-app');
    const card = host?.querySelector<HTMLElement>('.ms-card');
    const block = spot.block
      ? host?.querySelector<HTMLElement>(`[data-block="${spot.block}"]`)
      : null;
    if (!host || !card || !block) return setAt2(null);
    const o = host.getBoundingClientRect();
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.x - o.x),
        y: Math.round(r.y - o.y),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    };
    const own = spot.field
      ? els.current.get(keyOf(spot.block, spot.field))
      : null;
    const line = own?.closest<HTMLElement>('.ms-btn') ?? own;
    const media = card.querySelector('.ms-media');
    const next = {
      line: box(line ?? block),
      block: box(block),
      card: box(card),
      media: media?.contains(block) ? box(media) : null,
      w: Math.round(o.width),
      h: Math.round(o.height),
    };
    setAt2((was) =>
      JSON.stringify(was) === JSON.stringify(next) ? was : next,
    );
  }, [spot.block, spot.field]);
  useLayoutEffect(measure);
  useEffect(() => {
    const again = () => measure();
    const t = [160, 420, 900].map((ms) => window.setTimeout(again, ms));
    document.addEventListener('scroll', again, true);
    window.addEventListener('resize', again);
    return () => {
      t.forEach(window.clearTimeout);
      document.removeEventListener('scroll', again, true);
      window.removeEventListener('resize', again);
    };
  }, [measure, view, height]);

  /* A picture goes to its private place first; the words around it can be written on meanwhile. */
  const [adding, setAdding] = useState<Record<string, number>>({});
  const onPicture = async (b: Block, file: File, side?: 'before' | 'after') => {
    if (
      !/^image\/(png|jpeg|webp|gif)$/.test(file.type) ||
      file.size > 2 * 1024 * 1024
    )
      return say(c.tooBig);
    const into = setOf;
    const n = (by: number) =>
      setAdding((a) => ({ ...a, [b.id]: Math.max(0, (a[b.id] ?? 0) + by) }));
    n(1);
    const got = await desk.picture(file);
    n(-1);
    if (!got.ok)
      return say(
        got.code === 'invalid'
          ? c.tooBig
          : got.code === 'signed_out'
            ? c.signedOut
            : c.picFailed,
      );
    const { row: now, on, locked: shut } = live.current;
    if (shut) return;
    const next = mapSet(now, into, (all) =>
      all.map((s) => ({
        ...s,
        blocks: s.blocks.map((x) => {
          if (x.id !== b.id) return x;
          if (x.type === 'image')
            return { ...x, src: got.src, lift: undefined };
          if (x.type !== 'compare') return x;
          return { ...x, [side ?? (x.before ? 'after' : 'before')]: got.src };
        }),
      })),
    ) as Row;
    onChange(next);
    if (!on) void keep(next);
  };
  const slot: Slot = {
    write,
    lang,
    onText: (b, f, v) => changeBlock(b.id, (x) => writeText(x, f, write, v)),
    onFocus: (b, f) => {
      if (spot.block !== b.id || spot.field !== f) {
        setSpot({ block: b.id, field: f });
        setSettings(false);
      }
    },
    reg: (b, f) => reg(keyOf(b.id, f)),
    onKeyDown: (e, b, f) => onTab(e, keyOf(b.id, f), false),
    spot,
    pick: (b) => {
      if (spot.block !== b.id) {
        setSpot({ block: b.id, field: null });
        setSettings(false);
      }
    },
    onPicture: (b, file) => void onPicture(b, file),
    adding,
    onLift: (b, lift) =>
      changeBlock(b.id, (x) => (x.type === 'image' ? { ...x, lift } : x)),
  };

  const add = (type: BlockType, after: string | null) => {
    const b = newBlock(type);
    changeBlocks((all) => {
      const i = after ? all.findIndex((x) => x.id === after) : all.length - 1;
      return [...all.slice(0, i + 1), b, ...all.slice(i + 1)];
    });
    setSpot({ block: b.id, field: neededFields(b)[0] ?? null });
    const f = neededFields(b)[0];
    if (f) goal.current = { key: keyOf(b.id, f), twin: false };
    else if (hasSettings(b)) window.setTimeout(() => setSettings(true), 120);
  };
  const addMenu = (after: string | null, trigger: ReactNode) => (
    <Menu
      lang={lang}
      align="start"
      trigger={trigger}
      items={BLOCK_TYPES.map((t) => ({
        label: BLOCK[t][lang],
        onSelect: () => add(t, after),
      }))}
    />
  );
  const i = chosen && screen ? screen.blocks.indexOf(chosen) : -1;
  const Tools =
    chosen && screen ? (
      <div
        className="rd-tools"
        role="toolbar"
        aria-label={BLOCK[chosen.type][lang]}
      >
        {hasSettings(chosen) ? (
          <Pop
            open={settings}
            onOpenChange={setSettings}
            lang={lang}
            label={`${c.settings}: ${BLOCK[chosen.type][lang]}`}
            side={dock ? 'top' : 'bottom'}
            wide
            trigger={
              <Tool label={c.settings} data-strong>
                <Settings2 size={18} aria-hidden />
              </Tool>
            }
          >
            <BlockSettings
              block={chosen}
              onChange={(b) => changeBlock(chosen.id, () => b)}
              portals={readers}
              tours={tours}
              lang={lang}
              hasNext={at < screens.length - 1}
              onFile={(file, side) => void onPicture(chosen, file, side)}
              busy={(adding[chosen.id] ?? 0) > 0}
            />
            <Btn look="main" onClick={() => setSettings(false)}>
              {c.done}
            </Btn>
          </Pop>
        ) : null}
        {addMenu(
          chosen.id,
          <Tool label={c.addBelow}>
            <Plus size={18} aria-hidden />
          </Tool>,
        )}
        <Tool
          label={c.up}
          disabled={i <= 0}
          onClick={() => changeBlocks((b) => move(b, i, i - 1))}
        >
          <ArrowUp size={18} aria-hidden />
        </Tool>
        <Tool
          label={c.down}
          disabled={i >= screen.blocks.length - 1}
          onClick={() => changeBlocks((b) => move(b, i, i + 1))}
        >
          <ArrowDown size={18} aria-hidden />
        </Tool>
        <Tool
          label={c.twin}
          onClick={() => {
            const x = cloneBlock(chosen);
            changeBlocks((b) => [...b.slice(0, i + 1), x, ...b.slice(i + 1)]);
            setSpot({ block: x.id, field: null });
          }}
        >
          <Copy size={17} aria-hidden />
        </Tool>
        <Tool
          label={c.del}
          data-danger
          onClick={() => {
            const back = undo();
            changeBlocks((b) => b.filter((x) => x.id !== chosen.id));
            setSpot({ block: null, field: null });
            say(c.blockGone, back);
          }}
        >
          <Trash2 size={17} aria-hidden />
        </Tool>
      </div>
    ) : null;

  const pressed = useCallback(
    (p: Portal, a: ButtonAction) => {
      if (a.kind === 'open')
        setNote(
          fill(c.opensPage, { page: pageFor(p, a.path)?.name[lang] ?? a.path }),
        );
      if (a.kind === 'tour')
        setNote(
          fill(c.startsTour, {
            tour: tours.find((t) => t.id === a.tourId)?.name ?? '',
          }),
        );
      window.setTimeout(() => setNote(''), 4000);
    },
    [c, lang, tours],
  );

  const L: Look = { ...look, lang: write };
  const title =
    row.title[lang].trim() || row.title[other(lang)].trim() || c.untitled;
  const topText = (k: 'title' | 'summary', ph: string) => (
    <EditText
      key={`${k}|${write}`}
      value={row[k][write]}
      onChange={(v) => onChange({ ...row, [k]: { ...row[k], [write]: v } })}
      label={ph}
      placeholder={row[k][far].trim() || ph}
      ghost={row[k][far].trim() ? far : undefined}
      lang={write}
      refAs={reg(keyOf(null, k))}
      onFocus={() => setSpot({ block: null, field: k })}
      onKeyDown={(e) => onTab(e, keyOf(null, k), false)}
    />
  );
  const include = (p: Portal, on: boolean) => {
    const back = undo();
    onChange(
      setPortals(
        row,
        on ? [...row.portals, p] : row.portals.filter((x) => x !== p),
      ) as Row,
    );
    say(
      fill(on ? c.included : c.leftOut, {
        who: lang === 'ar' ? APP[p].ar : theirName(p, 'en'),
      }),
      back,
    );
  };
  const turnMode = (m: Mode) => {
    setMode(m);
    setSpot({ block: null, field: null });
    if (m === 'pair' && pair === view)
      setPair(
        row.portals.find((p) => p !== view) ??
          (view === 'client' ? 'trainer' : 'client'),
      );
  };

  /* Keys ----------------------------------------------------------------------------------------- */
  const act = useRef<Record<string, () => void>>({});
  useEffect(() => {
    act.current = {
      gap: () => (stops.length ? nextStop() : say(c.allWritten)),
      try: () =>
        turnMode(mode === 'read' ? (locked ? 'read' : 'write') : 'read'),
      lang: () => setWrite((l) => other(l)),
      save: () => {
        if (locked || clash) return;
        if (owed)
          void store(row).then((ok) => {
            if (ok) say(c.savedNow);
          });
        else say(c.savedNow);
      },
      back: () =>
        spot.block || spot.field
          ? setSpot({ block: null, field: null })
          : mode !== 'write' && !locked
            ? turnMode('write')
            : onClose(),
      prev: () => at > 0 && setPart(at - 1),
      next: () => at < screens.length - 1 && setPart(at + 1),
      a1: () => show(PORTALS[0]!),
      a2: () => show(PORTALS[1]!),
      a3: () => show(PORTALS[2]!),
      a4: () => show(PORTALS[3]!),
    };
  });
  useEffect(() => {
    const k = (n: string) => () => act.current[n]?.();
    return onKeys(
      {
        KeyM: k('gap'),
        KeyP: k('try'),
        KeyL: k('lang'),
        Escape: k('back'),
        Comma: k('prev'),
        Period: k('next'),
        Digit1: k('a1'),
        Digit2: k('a2'),
        Digit3: k('a3'),
        Digit4: k('a4'),
      },
      { F8: k('gap'), 'Mod+KeyS': k('save') },
    );
  }, []);
  useEffect(
    () =>
      tellPageKeys(
        c.thisPage,
        [
          [c.k_apps, ['1', '2', '3', '4']],
          [c.k_lang, ['L']],
          [c.k_gap, ['M', 'F8']],
          [c.k_try, ['P']],
          [c.k_part, [',', '.']],
          [c.k_save, ['Mod', 'S']],
          [c.k_back, ['Esc']],
        ],
        c.k_none,
      ),
    [c],
  );

  const clauses = (
    <div className="rd-clauses">
      {locked ? (
        <>
          <p className="rd-was">
            <State row={row} tours={tours} lang={lang} />
            <span>
              {unsure
                ? c.notSureNote
                : `${whoClause(row, lang)} ${howClause(row, lang)}`}
            </span>
            {row.reach && status !== 'scheduled' ? (
              <span className="rd-ink">
                {resultText(row, lang)}
                {row.reach.tour_completions
                  ? (lang === 'ar' ? '، و' : ', ') +
                    fill(c.resultsTour, { tour: row.reach.tour_completions })
                  : ''}
                {row.reach.drop_off_step !== null && screens.length > 1
                  ? (lang === 'ar' ? '، و' : ', ') +
                    fill(c.resultsStop, { n: row.reach.drop_off_step + 1 })
                  : ''}
                .
              </span>
            ) : null}
          </p>
          {unsure ? null : <Story row={row} lang={lang} />}
        </>
      ) : (
        <>
          <WhoClause
            release={row}
            onChange={(r) => onChange(r as Row)}
            lang={lang}
            view={view}
            open={who && !send}
            onOpen={setWho}
          />
          <HowClause
            release={row}
            onChange={(r) => onChange(r as Row)}
            lang={lang}
          />
          <Pop
            open={ver && !send}
            onOpenChange={setVer}
            lang={lang}
            label={c.version}
            trigger={
              <button
                type="button"
                className="rd-clause"
                data-bad={
                  (row.version && !goodVersion(row.version)) || undefined
                }
              >
                <span>
                  {row.version ? `${c.version} ` : c.versionNone}
                  {row.version ? <bdi>{row.version}</bdi> : null}
                </span>
              </button>
            }
          >
            <fieldset>
              <legend>{c.version}</legend>
              <input
                className="rd-input"
                value={row.version}
                dir="ltr"
                inputMode="decimal"
                aria-label={c.version}
                aria-describedby="rd-v"
                onChange={(e) => onChange({ ...row, version: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && setVer(false)}
              />
              <p id="rd-v" className="rd-soft">
                {fill(c.versionHint, {
                  v: nextVersion(rows.filter((r) => r.id !== row.id)),
                })}
              </p>
            </fieldset>
            <Btn
              onClick={() => {
                onChange({
                  ...row,
                  version: nextVersion(rows.filter((r) => r.id !== row.id)),
                });
                setVer(false);
              }}
            >
              {fill(c.versionUse, {
                v: nextVersion(rows.filter((r) => r.id !== row.id)),
              })}
            </Btn>
          </Pop>
        </>
      )}
    </div>
  );

  const phoneApp = (p: Portal) =>
    p === 'client' || look.device === 'phone' || phone;
  const float = (() => {
    if (!at2 || dock || mode !== 'write' || locked || !inIt) return null;
    const rtl = lang === 'ar';
    const wide = 340;
    const narrow = at2.card.w < 600;
    // Beside the line where there is room, on the inner side of a panel, outside a phone.
    const right = at2.line.x + at2.line.w + 16;
    const left = at2.line.x - wide - 16;
    const x = narrow
      ? rtl
        ? at2.card.x + at2.card.w + 16
        : at2.card.x - wide - 16
      : at2.media
        ? rtl
          ? Math.min(at2.w - wide - 10, right)
          : Math.max(10, left)
        : rtl
          ? Math.max(10, left)
          : Math.min(at2.w - wide - 10, right);
    // The tools stand on top of the other language, so both are one thing at the side of the line.
    const own = spot.field ? 58 : 0;
    const y = Math.min(at2.h - 190, Math.max(10, at2.line.y - 10 - own));
    const tall = at2.block.h > 200;
    // A tall thing keeps its tools at its side, never over what is being looked at.
    const side =
      tall && narrow
        ? rtl
          ? at2.card.x + at2.card.w + 14
          : Math.max(8, at2.card.x - 262)
        : at2.block.x + 14;
    return {
      x: spot.field ? x : side,
      y: spot.field
        ? y
        : tall
          ? Math.max(14, at2.block.y + 14)
          : Math.max(8, at2.block.y - 58),
      wide,
    };
  })();
  const meter = (l: Lang) => {
    const { all, done } = written(row, l);
    const gap = stops.findIndex((t) => 'lang' in t && t.lang === l);
    return (
      <button
        key={l}
        type="button"
        className="mt"
        data-done={done === all || undefined}
        style={{ '--k': done / all } as CSSProperties}
        aria-label={`${l === 'en' ? c.english : c.arabic}: ${done} / ${all}`}
        title={`${l === 'en' ? c.english : c.arabic}: ${done} / ${all}`}
        onClick={() => (gap >= 0 ? go(stops[gap]!) : setWrite(l))}
      >
        <svg viewBox="0 0 36 36" aria-hidden>
          <circle cx="18" cy="18" r="15.500" pathLength={1} />
          <circle cx="18" cy="18" r="15.500" pathLength={1} />
        </svg>
        <span>{l === 'en' ? 'EN' : 'ع'}</span>
      </button>
    );
  };
  const arriveNow = (how: 'out' | 'planned', sent: Row) => {
    setSend(false);
    setMode('read');
    setSpot({ block: null, field: null });
    setArrived({ how, row: sent, there: false });
    // The dialog leaves first, so the light has the room to itself.
    window.setTimeout(
      () => {
        void (how === 'out' ? stage.current?.journey() : undefined)?.then(
          () => undefined,
        );
        window.setTimeout(
          () => setArrived((a) => (a ? { ...a, there: true } : a)),
          reduced || how === 'planned' ? 0 : 900,
        );
      },
      reduced ? 0 : 220,
    );
  };

  return (
    <ToursAs.Provider value={tours}>
      <div
        className="rd-editor"
        ref={ref}
        data-dock={dock || undefined}
        data-mode={mode}
      >
        <header className="rd-ed-head">
          <Tool label={c.back} className="rd-back" onClick={onClose}>
            <ArrowLeft size={20} aria-hidden className="ms-flip" />
          </Tool>
          <div className="rd-ed-title">
            {locked ? (
              <>
                <h1 dir="auto">{title}</h1>
                {row.summary[lang] ? <p>{row.summary[lang]}</p> : null}
              </>
            ) : (
              <>
                <h1>{topText('title', deskCopy(write).titlePh)}</h1>
                <div className="rd-ed-sum">
                  {topText('summary', deskCopy(write).summaryPh)}
                </div>
                {spot.block === null && spot.field && !dock && !clash
                  ? Beside
                  : null}
              </>
            )}
          </div>
          <div className="rd-ed-do">
            {locked ? null : (
              <>
                <span className="rd-saved" data-is={save} role="status">
                  <i aria-hidden>
                    {save === 'saved' ? (
                      <Check size={14} strokeWidth={3} />
                    ) : null}
                  </i>
                  {save === 'saved'
                    ? c.saved
                    : save === 'saving'
                      ? c.saving
                      : c.unsaved}
                </span>
                {save === 'unsaved' && !clash ? (
                  <Btn onClick={() => void store(row)}>{c.saveAgain}</Btn>
                ) : null}
                <span className="rd-meters">
                  {meter('en')}
                  {meter('ar')}
                </span>
                {stops.length ? (
                  <Btn
                    className="rd-gap"
                    icon={<CircleAlert size={17} aria-hidden />}
                    onClick={nextStop}
                    aria-keyshortcuts="M F8"
                    title={troubleText(
                      stops[(step + 1) % stops.length]!,
                      lang,
                      c,
                    )}
                  >
                    {count(stops.length, c.nextGap1, c.nextGapN, lang)}
                  </Btn>
                ) : null}
              </>
            )}
            {unsure ? null : (
              <Menu
                lang={lang}
                trigger={
                  <Tool label={c.more}>
                    <EllipsisVertical size={20} aria-hidden />
                  </Tool>
                }
                items={menuFor(row, lang, (a) => onDo(row, a))}
              />
            )}
            {unsure ? (
              <Btn look="main" onClick={() => setSend(true)}>
                {c.check}
              </Btn>
            ) : status === 'draft' ? (
              <Btn look="main" onClick={() => setSend(true)}>
                {c.publish}
              </Btn>
            ) : status === 'scheduled' ? (
              <Btn look="main" onClick={() => onDo(row, 'change')}>
                {c.change}
              </Btn>
            ) : (
              <Btn look="main" onClick={() => onDo(row, 'copy')}>
                {c.copy}
              </Btn>
            )}
          </div>
        </header>

        {clash ? (
          <div className="rd-clash" role="alert">
            <CircleAlert size={20} aria-hidden />
            <p>
              <b>
                {clash === 'elsewhere'
                  ? c.c_elsewhere
                  : clash === 'gone'
                    ? c.c_gone
                    : c.c_not_draft}
              </b>{' '}
              {clash === 'elsewhere'
                ? c.c_elsewhereBody
                : clash === 'gone'
                  ? c.c_goneBody
                  : c.c_not_draftBody}
            </p>
            <div>
              {clash === 'gone' ? null : (
                <Btn look="main" onClick={() => onClash('take')}>
                  {clash === 'elsewhere' ? c.c_see : c.c_seeOut}
                </Btn>
              )}
              <Btn
                look={clash === 'gone' ? 'main' : 'soft'}
                onClick={() => onClash('copy')}
              >
                {c.c_copy}
              </Btn>
            </div>
          </div>
        ) : null}
        <div className="rd-view">
          {phone ? null : clauses}
          <div className="rd-view-do">
            <Tray
              label={c.mode}
              value={mode}
              onChange={turnMode}
              options={[
                ...(locked
                  ? []
                  : [
                      {
                        value: 'write' as const,
                        label: (
                          <>
                            <PenLine size={16} aria-hidden />
                            {c.write}
                          </>
                        ),
                      },
                    ]),
                {
                  value: 'read' as const,
                  label: (
                    <>
                      <Eye size={17} aria-hidden />
                      {c.read}
                    </>
                  ),
                },
                ...(phone ? [] : [{ value: 'pair' as const, label: c.pair }]),
              ]}
            />
            <Tray
              label={c.language}
              value={write}
              onChange={setWrite}
              options={[
                { value: 'en', label: 'EN', name: 'English' },
                { value: 'ar', label: 'ع', name: 'العربية' },
              ]}
            />
            {view === 'client' && mode !== 'pair' ? null : (
              <Tray
                className="rd-wide-only"
                label={c.device}
                value={look.device}
                onChange={(device) => setLook({ ...look, device })}
                options={[
                  {
                    value: 'desktop',
                    label: <Monitor size={17} aria-hidden />,
                    name: c.computer,
                  },
                  {
                    value: 'phone',
                    label: <Smartphone size={17} aria-hidden />,
                    name: c.phone,
                  },
                ]}
              />
            )}
            {phone ? null : (
              <Tool
                label={c.allKeys}
                aria-keyshortcuts="?"
                onClick={askForKeys}
              >
                <Keyboard size={19} aria-hidden />
              </Tool>
            )}
            <Tool
              label={look.theme === 'dark' ? c.light : c.dark}
              onClick={() =>
                setLook({
                  ...look,
                  theme: look.theme === 'dark' ? 'light' : 'dark',
                })
              }
            >
              {look.theme === 'dark' ? (
                <Sun size={18} aria-hidden />
              ) : (
                <Moon size={18} aria-hidden />
              )}
            </Tool>
          </div>
        </div>

        {mode === 'pair' ? (
          <div className="sg rd-pair-in">
            <div className="sg-sky" aria-hidden>
              <div className="lt sg-lt" data-scene="stage" />
            </div>
            <div
              className="rd-pair"
              style={{ '--h': `${height}px` } as CSSProperties}
            >
              {(
                [
                  [view, setView, pair],
                  [pair, setPair, view],
                ] as const
              ).map(([p, set, not], k) => (
                <div
                  key={k}
                  className="rd-half"
                  data-phone={phoneApp(p) || undefined}
                >
                  <div className="rd-half-head">
                    <Glyph portal={p} off={!row.portals.includes(p)} />
                    <select
                      className="rd-input"
                      aria-label={c.viewAs}
                      value={p}
                      onChange={(e) => {
                        set(e.target.value as Portal);
                        setPart(0);
                      }}
                    >
                      {PORTALS.filter((x) => x !== not).map((x) => (
                        <option key={x} value={x}>
                          {theirName(x, lang)}
                        </option>
                      ))}
                    </select>
                    <p>
                      {gets(row, p, lang)}
                      {row.portals.includes(p) &&
                      row.portals.includes(not) &&
                      k === 1
                        ? `. ${row.contentMode === 'shared' ? c.sameWords : c.ownWords}.`
                        : ''}
                    </p>
                  </div>
                  <AppWindow
                    release={row}
                    portal={p}
                    look={{ ...L, device: phoneApp(p) ? 'phone' : 'desktop' }}
                    scale={phoneApp(p) ? 0.86 : 0.62}
                    message={row.portals.includes(p)}
                    index={Math.min(part, screensFor(row, p).length - 1)}
                    onIndex={setPart}
                    onPress={(a) => pressed(p, a)}
                    live
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <Stage
            view={view}
            onView={show}
            name={c.viewAs}
            part={(p) =>
              phoneApp(p) ? 0 : partOf(p, row.portals.includes(p) ? row : null)
            }
            gets={(p) => row.portals.includes(p)}
            lang={lang}
            theme={theme}
            height={height}
            closeUp
            phones={phoneApp}
            handle={stage}
            app={(p, open, size) => {
              const has =
                row.portals.includes(p) && screensFor(row, p).length > 0;
              const writing =
                open && awake === p && mode === 'write' && !locked && has;
              return (
                <>
                  <Writing slot={writing ? slot : null}>
                    <StageWindow
                      key={look.theme}
                      release={row}
                      portal={p}
                      lang={write}
                      theme={look.theme}
                      device={phoneApp(p) ? 'phone' : 'desktop'}
                      scale={size.w / (phoneApp(p) ? 390 : 1280)}
                      message={has}
                      live={awake === p && mode === 'read'}
                      writing={writing}
                      {...(open ? { index: at, onIndex: setPart } : {})}
                      onPress={pressed}
                    />
                  </Writing>
                  {open && !has && row.portals.includes(p) === false ? (
                    <Out portal={p} lang={lang} small={size.w < 460}>
                      {locked ? null : (
                        <Btn onClick={() => include(p, true)}>{c.include}</Btn>
                      )}
                    </Out>
                  ) : null}
                  {writing ? (
                    <div
                      className="rd-layer"
                      ref={layer}
                      data-hold=""
                      data-scope-theme={theme}
                    >
                      {at2 && spot.field ? (
                        <span
                          className="rd-ring"
                          data-sealed={sealed === nowKey || undefined}
                          data-missing={missing || undefined}
                          aria-hidden
                          style={{
                            transform: `translate(${at2.line.x - 8}px,${at2.line.y - 5}px)`,
                            inlineSize: at2.line.w + 16,
                            blockSize: at2.line.h + 10,
                          }}
                        />
                      ) : null}
                      <AnimatePresence>
                        {float && spot.block ? (
                          <motion.div
                            key={spot.block}
                            className="rd-float"
                            style={{
                              left: float.x,
                              top: float.y,
                              inlineSize: spot.field ? float.wide : undefined,
                            }}
                            initial={{ opacity: 0, y: reduced ? 0 : 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, transition: { duration: 0.1 } }}
                            transition={{
                              duration: 0.24,
                              ease: [0.23, 1, 0.32, 1],
                            }}
                          >
                            {Tools}
                            {Beside}
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </div>
                  ) : null}
                </>
              );
            }}
            label={(p) => (
              <>
                <Glyph portal={p} off={!row.portals.includes(p)} />
                <span>
                  <b>{theirName(p, lang)}</b>
                  <small>
                    {arrived?.how === 'out' &&
                    arrived.there &&
                    arrived.row.portals.includes(p)
                      ? c.isOut
                      : gets(row, p, lang)}
                  </small>
                </span>
              </>
            )}
            beside={
              locked
                ? undefined
                : (p) => (
                    <label
                      className="sw"
                      title={row.portals.includes(p) ? c.takeOut : c.include}
                    >
                      <input
                        type="checkbox"
                        role="switch"
                        checked={row.portals.includes(p)}
                        onChange={(e) => include(p, e.target.checked)}
                        aria-label={`${theirName(p, lang)}: ${row.portals.includes(p) ? c.takeOut : c.include}`}
                      />
                      <i aria-hidden />
                    </label>
                  )
            }
          >
            {null}
          </Stage>
        )}

        {inIt && (mode === 'write' || screens.length > 1) && mode !== 'pair' ? (
          <div className="rd-parts">
            {screens.length > 1 ? (
              <div role="tablist" aria-label={fill(c.partN, { n: '' })}>
                {screens.map((s, n) => (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={n === at}
                    onClick={() => {
                      setPart(n);
                      setSpot({ block: null, field: null });
                    }}
                  >
                    <i>{n + 1}</i>
                    <span>
                      {headOf(s, write) || fill(c.partN, { n: n + 1 })}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            {mode === 'write' ? (
              <>
                {addMenu(
                  null,
                  <Btn icon={<Plus size={16} aria-hidden />}>
                    {lang === 'ar' ? 'زوّد حاجة' : 'Add to it'}
                  </Btn>,
                )}
                <Btn
                  look="quiet"
                  onClick={() => {
                    change((all) => [
                      ...all.slice(0, at + 1),
                      {
                        id: uid('s'),
                        blocks: [newBlock('heading'), newBlock('buttons')],
                      },
                      ...all.slice(at + 1),
                    ]);
                    setPart(at + 1);
                    setSpot({ block: null, field: null });
                  }}
                >
                  {c.addPart}
                </Btn>
                {screens.length > 1 ? (
                  <Menu
                    lang={lang}
                    trigger={
                      <Tool label={c.partMore}>
                        <EllipsisVertical size={18} aria-hidden />
                      </Tool>
                    }
                    items={[
                      {
                        label: c.partCopy,
                        onSelect: () =>
                          change((all) => [
                            ...all.slice(0, at + 1),
                            cloneScreen(all[at]!),
                            ...all.slice(at + 1),
                          ]),
                      },
                      {
                        label: c.partLeft,
                        off: at === 0,
                        onSelect: () => {
                          change((all) => move(all, at, at - 1));
                          setPart(at - 1);
                        },
                      },
                      {
                        label: c.partRight,
                        off: at === screens.length - 1,
                        onSelect: () => {
                          change((all) => move(all, at, at + 1));
                          setPart(at + 1);
                        },
                      },
                      {
                        label: c.partDel,
                        danger: true,
                        onSelect: () => {
                          const back = undo();
                          change((all) => all.filter((_, n) => n !== at));
                          setPart(Math.max(0, at - 1));
                          say(c.partGone, back);
                        },
                      },
                    ]}
                  />
                ) : null}
                {row.portals.length > 1 ? (
                  setOf ? (
                    <span className="rd-soft">
                      {fill(c.own, { who: theirName(setOf, lang) })}
                    </span>
                  ) : (
                    <>
                      <span className="rd-soft">{c.same}</span>
                      <Btn
                        look="quiet"
                        onClick={() => {
                          const back = undo();
                          onChange({
                            ...row,
                            contentMode: 'per_portal',
                            screensByPortal: Object.fromEntries(
                              row.portals.map((p) => [
                                p,
                                structuredClone(row.screens),
                              ]),
                            ),
                          });
                          say(c.ownDone, back);
                        }}
                      >
                        {fill(c.ownFor, {
                          who:
                            lang === 'ar'
                              ? theirName(view, lang)
                              : people([view], 'en'),
                        })}
                      </Btn>
                    </>
                  )
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
        {/* On a phone the words come first; who gets it and how follow, and the last look repeats them. */}
        {phone ? clauses : null}
        {note ? (
          <p className="rd-note" role="status">
            {note}
          </p>
        ) : null}
        {dock && mode === 'write' && !locked && (Beside || Tools) ? (
          <div className="rd-dock">
            {Beside}
            {Tools}
          </div>
        ) : null}
        {send ? (
          <SendPanel
            row={row}
            rows={rows}
            tours={tours}
            lang={lang}
            view={view}
            onChange={onChange}
            onGo={go}
            onBusy={quiet}
            onClose={() => {
              setSend(false);
            }}
            onSent={onClose}
            onArrived={arriveNow}
            onClash={(why) => {
              setSend(false);
              setClash(why);
            }}
          />
        ) : null}
        <AnimatePresence>
          {arrived?.there ? (
            <Arrived
              key="arrived"
              how={arrived.how}
              row={arrived.row}
              lang={lang}
              onDone={onClose}
            />
          ) : null}
        </AnimatePresence>
        <span className="sr-only">{people(row.portals, lang)}</span>
      </div>
    </ToursAs.Provider>
  );
}
const headOf = (s: Screen, l: Lang) => {
  const h = s.blocks.find((b) => b.type === 'heading');
  return h && h.type === 'heading'
    ? h.text[l].trim() || h.text[other(l)].trim()
    : '';
};

/** What happened to it, when there is more to say than that it went out. */
function Story({ row, lang }: { row: Row; lang: Lang }) {
  const c = deskCopy(lang);
  const { history } = useDesk();
  const [all, setAll] = useState<Event[]>([]);
  useEffect(() => {
    let on = true;
    void history(row.id).then((got) => on && setAll(got ?? []));
    return () => {
      on = false;
    };
  }, [history, row.id, row.status]);
  if (all.length < 2) return null;
  return (
    <ol className="rd-story" aria-label={c.h_title}>
      {all.map((e, i) => (
        <li key={i} data-to={e.to}>
          {fill(
            e.to === 'published'
              ? c.h_published
              : e.to === 'scheduled'
                ? c.h_scheduled
                : e.to === 'archived'
                  ? c.h_archived
                  : c.h_draft,
            {
              t: whenText(
                e.to === 'scheduled' && e.publishAt ? e.publishAt : e.at,
                lang,
              ),
            },
          )}
          {e.reach?.views ? (
            <small>
              {fill(c.results, {
                views: e.reach.views,
                done: e.reach.completions,
              })}
            </small>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** It arrived. Said once, over the apps it went into, with the way to see it there. */
function Arrived({
  how,
  row,
  lang,
  onDone,
}: {
  how: 'out' | 'planned';
  row: Row;
  lang: Lang;
  onDone: () => void;
}) {
  const c = deskCopy(lang);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  return (
    <motion.section
      className="rd-arrived"
      initial={{ opacity: 0, y: 40, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20 }}
      transition={{ type: 'spring', duration: 0.6, bounce: 0.1 }}
    >
      <i aria-hidden>
        <Check size={26} strokeWidth={2.6} />
      </i>
      <div>
        <h2 ref={head} tabIndex={-1}>
          {how === 'out' ? c.out : c.planned}
        </h2>
        <p>
          {how === 'out'
            ? fill(c.outBody, {
                who: cap(
                  lang === 'ar'
                    ? people(row.portals, 'ar', true)
                    : people(row.portals, 'en'),
                ),
              })
            : fill(c.plannedBody, { t: whenText(row.publishAt!, lang) })}
        </p>
      </div>
      <Btn look="main" onClick={onDone}>
        {c.done}
      </Btn>
    </motion.section>
  );
}
