'use client';

/** The few things that can be decided about the books, and how the draft stands. */
import {
  Archive,
  Check,
  ChevronDown,
  CloudOff,
  Download,
  Eye,
  FileUp,
  Languages,
  MoreHorizontal,
  Plus,
  Printer,
  RotateCcw,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  BookPage,
  useMadeBook,
  WholeBook,
  type Made,
} from '../../documents/books/Book';
import { PAGE_H, PAGE_W } from '../../documents/books/flow';
import { DEFAULT_BRAND, type Hex } from '../../../lib/design/color';
import { getTemplate } from '../../../lib/documents/registry';
import type {
  DocumentConfig,
  DocumentSlotConfig,
} from '../../../lib/documents/types';
import {
  DEFAULT_DOCUMENT_CONFIG,
  onCurrentEdition,
} from '../../../lib/documents/validation';
import { totalOf } from '../../../lib/platform-owner/workspace-studio-model';
import { Panel } from '../deck/shared';
import { travel } from '../studio/move';
import { PALETTE } from '../studio/palette';
import { css, Seg } from '../studio/parts';
import { Picker } from '../studio/Picker';
import { useStudio } from '../studio/store';
import { CheckDraw, Toggle } from '../studio/ui';
import { ownCopy } from './own/words';
import { useRoom } from './room';
import { SAMPLE } from './sample';
import { pageAt, spotOf, useBrand } from './shelf';
import { differences, KINDS, useBooks } from './store';

/** A page at any size. Its words are the printed ones, too small to matter to a screen reader. */
export function Paper({
  made,
  n,
  high,
  scope,
}: {
  made: Made;
  n: number;
  high: number;
  scope: string;
}) {
  const s = high / PAGE_H;
  return (
    <span
      className="dc-paper"
      style={{ inlineSize: PAGE_W * s, blockSize: high }}
      aria-hidden
      inert
    >
      <span style={{ scale: s }}>
        <div className={made.root.className} {...made.root.props}>
          {made.book ? (
            <BookPage
              made={made}
              n={Math.min(n, made.book.pages.length) - 1}
              scope={scope}
            />
          ) : null}
        </div>
      </span>
    </span>
  );
}

/** Two small books, one for each kind of plan, wearing what they are about to be published in. */
export function Kinds({ high = 44 }: { high?: number }) {
  const { c, kind, setKind, shelf } = useRoom();
  const { draft } = useBooks();
  return (
    <div
      className="dc-kinds"
      role="radiogroup"
      aria-label={c.kindLabel}
      onKeyDown={(e) => {
        if (!/^Arrow/.test(e.key)) return;
        e.preventDefault();
        const next = kind === 'nutrition' ? 'workout' : 'nutrition';
        setKind(next);
        e.currentTarget
          .querySelector<HTMLElement>(`[data-kind="${next}"]`)
          ?.focus();
      }}
    >
      {KINDS.map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          data-kind={k}
          aria-checked={k === kind}
          tabIndex={k === kind ? 0 : -1}
          onClick={() => setKind(k)}
        >
          {k === kind ? (
            <motion.i
              layoutId="dc-kind"
              className="dc-thumb"
              layoutDependency={kind}
              transition={travel}
            />
          ) : null}
          <Paper
            made={shelf.of(k, draft[k].templateId)}
            n={1}
            high={high}
            scope={`dc-k-${k}`}
          />
          <span>
            <b>{c.kind[k]}</b>
            <small>{c.design(draft[k].templateId)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------- colour */

export const hexOf = (slot: DocumentSlotConfig, workspace: string | null) =>
  slot.colorMode === 'custom'
    ? slot.accentColor!
    : slot.colorMode === 'template'
      ? getTemplate(slot.templateId).defaultAccent
      : (workspace ?? DEFAULT_BRAND);
/** The workspace's colour, the design's own, or any other. The word beside them says which one it is. */
export function Colours() {
  const { c, kind, whose, paint, own: design } = useRoom();
  const { locale } = useStudio();
  const { draft } = useBooks();
  const slot = draft[kind];
  const own = getTemplate(slot.templateId).defaultAccent;
  const [open, setOpen] = useState(false);
  if (slot.templateId === 'own')
    return (
      <div className="dc-colours">
        <span className="dc-colour-word" data-file="">
          <bdi>{design?.fileName}</bdi>
        </span>
      </div>
    );
  return (
    <div className="dc-colours" role="group" aria-label={c.colour}>
      <span className="dc-colour-word" aria-hidden>
        {slot.colorMode === 'workspace'
          ? c.colours.workspace
          : slot.colorMode === 'template'
            ? c.colours.template(c.design(slot.templateId))
            : (PALETTE.find((p) => p.color === slot.accentColor?.toUpperCase())
                ?.name[locale] ?? c.colours.custom)}
      </span>
      <button
        type="button"
        className="dc-dot"
        aria-pressed={slot.colorMode === 'workspace'}
        aria-label={c.colours.workspace}
        data-tip={c.colours.workspace}
        style={css({ '--c': whose.colour ?? DEFAULT_BRAND })}
        onClick={() => paint('workspace')}
      >
        <i />
      </button>
      <button
        type="button"
        className="dc-dot"
        aria-pressed={slot.colorMode === 'template'}
        aria-label={c.colours.template(c.design(slot.templateId))}
        data-tip={c.colours.template(c.design(slot.templateId))}
        style={css({ '--c': own })}
        onClick={() => paint('template')}
      >
        <i />
      </button>
      <Panel
        open={open}
        onOpenChange={setOpen}
        label={c.colours.custom}
        align="start"
        side="top"
        className="st-about dc-wide"
        trigger={
          <button
            type="button"
            className="dc-dot"
            data-any=""
            aria-pressed={slot.colorMode === 'custom'}
            aria-label={c.colours.custom}
            data-tip={open ? undefined : c.colours.custom}
            style={css({ '--c': slot.accentColor ?? 'transparent' })}
          >
            <i>
              {slot.colorMode === 'custom' ? null : (
                <Plus size={16} strokeWidth={2.5} aria-hidden />
              )}
            </i>
          </button>
        }
      >
        <OwnColour />
      </Panel>
    </div>
  );
}
export function OwnColour() {
  const { c, kind, whose, paint } = useRoom();
  const { locale } = useStudio();
  const { draft } = useBooks();
  const slot = draft[kind];
  const hex = hexOf(slot, whose.colour).toUpperCase() as Hex;
  return (
    <div className="dc-own st-in">
      <div className="st-swatches" role="group" aria-label={c.colours.custom}>
        {PALETTE.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={slot.colorMode === 'custom' && hex === p.color}
            aria-label={p.name[locale]}
            style={css({ '--c': p.color })}
            onClick={() => paint('custom', p.color)}
          >
            <Check size={18} strokeWidth={3} aria-hidden />
          </button>
        ))}
      </div>
      <Picker value={hex} onChange={(v) => paint('custom', v)} />
    </div>
  );
}

/* -------------------------------------------------------------- shared */

/** Logo, cover and language in one line; the switches open from it. */
export function BothBooks() {
  const { c } = useRoom();
  const { draft } = useBooks();
  const [open, setOpen] = useState(false);
  const says = [
    draft.useWorkspaceLogo ? c.with.logo : c.with.noLogo,
    draft.showCover ? c.with.cover : c.with.noCover,
    c.with.lang[draft.localeMode],
  ];
  return (
    <Panel
      open={open}
      onOpenChange={setOpen}
      label={c.shared}
      align="start"
      className="st-about dc-wide"
      trigger={
        <button
          type="button"
          className="dc-both"
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          <span>
            <b>{c.shared}</b>
            <small>{c.list(says)}</small>
          </span>
          <ChevronDown size={16} aria-hidden />
        </button>
      }
    >
      <Shared />
    </Panel>
  );
}
/** Both books wear these alike. */
export function Shared() {
  const { c, whose } = useRoom();
  const { go } = useStudio();
  const { draft, edit } = useBooks();
  /* An own design shows what its owner drew. Where both books are one, there is no logo to switch. */
  const drawn = KINDS.every((k) => draft[k].templateId === 'own');
  return (
    <div className="dc-shared" role="group" aria-label={c.shared}>
      {drawn ? null : (
        <button
          type="button"
          role="switch"
          className="dc-switch"
          aria-checked={draft.useWorkspaceLogo}
          onClick={() =>
            edit((x) => ({ ...x, useWorkspaceLogo: !x.useWorkspaceLogo }))
          }
        >
          <span>{c.logo}</span>
          <Toggle on={draft.useWorkspaceLogo} />
        </button>
      )}
      {!whose.logo && draft.useWorkspaceLogo && !drawn ? (
        <p>
          {c.noLogo}{' '}
          <button type="button" onClick={() => go('appearance')}>
            {c.addLogo}
          </button>
        </p>
      ) : null}
      <button
        type="button"
        role="switch"
        className="dc-switch"
        aria-checked={draft.showCover}
        onClick={() => edit((x) => ({ ...x, showCover: !x.showCover }))}
      >
        <span>{c.coverOn}</span>
        <Toggle on={draft.showCover} />
      </button>
      <span className="dc-lang">
        <span>{c.lang}</span>
        <Seg
          label={c.lang}
          value={draft.localeMode}
          options={(['client', 'en', 'ar'] as const).map((id) => ({
            id,
            text: c.langs[id],
          }))}
          onChange={(localeMode) => edit((x) => ({ ...x, localeMode }))}
        />
      </span>
    </div>
  );
}
/** Only the look changes, not the setting: clients who read the other language get this. */
export function OtherLanguage() {
  const { c, shown, show } = useRoom();
  const { draft } = useBooks();
  if (draft.localeMode !== 'client') return null;
  const other = shown === 'ar' ? 'en' : 'ar';
  return (
    <button
      type="button"
      className="dk-icon"
      aria-label={c.see[other]}
      data-tip={c.see[other]}
      onClick={() => show(other)}
    >
      <Languages size={20} aria-hidden />
    </button>
  );
}

/* ------------------------------------------------------------- standing */

const useOnline = () =>
  useSyncExternalStore(
    (f) => {
      window.addEventListener('online', f);
      window.addEventListener('offline', f);
      return () => {
        window.removeEventListener('online', f);
        window.removeEventListener('offline', f);
      };
    },
    () => navigator.onLine,
    () => true,
  );
const useClients = () => {
  const { model } = useStudio();
  return totalOf(model.counts) - model.counts.pending;
};
/** What clients get while the draft is ahead, in one sentence. */
function useStill() {
  const { c } = useRoom();
  const { live, draft } = useBooks();
  const nobody = !useClients();
  const all = differences(live, draft);
  if (nobody) return c.nobody;
  if (all.some((d) => d.what === 'artwork')) return c.earlier;
  const other = KINDS.filter(
    (k) =>
      live[k].templateId !== draft[k].templateId ||
      live[k].artwork !== draft[k].artwork,
  );
  if (other.length === 2)
    return c.stillTwo(
      c.design(live.nutrition.templateId, true),
      c.design(live.workout.templateId, true),
    );
  if (other[0])
    return c.still(other[0], c.design(live[other[0]].templateId, true));
  return all.every((d) => d.what === 'colour')
    ? c.notYet.colour
    : c.notYet.other;
}
/** How the draft stands. It speaks up only when somebody has to do something. */
export function Standing() {
  const { c, back } = useRoom();
  const { keeping, ahead, untouched, retry, answer, canUndo } = useBooks();
  const online = useOnline();
  const still = useStill();
  const clients = useClients();
  if (keeping === 'theirs')
    return (
      <div className="dc-standing" data-ask="" role="alert">
        <TriangleAlert size={18} aria-hidden />
        <p>{c.theirs}</p>
        <button type="button" className="st-btn" onClick={() => answer(false)}>
          {c.seeTheirs}
        </button>
        <button type="button" className="st-btn" onClick={() => answer(true)}>
          {c.keepMine}
        </button>
      </div>
    );
  if (keeping === 'failed')
    return (
      <div className="dc-standing" data-ask="" role="alert">
        {online ? (
          <TriangleAlert size={18} aria-hidden />
        ) : (
          <CloudOff size={18} aria-hidden />
        )}
        <p>{online ? c.failed : c.offline}</p>
        <button type="button" className="st-btn" onClick={retry}>
          {c.again}
        </button>
      </div>
    );
  return (
    <div className="dc-standing">
      <p role="status">
        {!ahead
          ? clients
            ? c.same
            : c.first
          : keeping === 'saving'
            ? c.saving
            : untouched
              ? still
              : c.saved(still)}
      </p>
      {ahead && canUndo ? (
        <button
          type="button"
          className="dc-undo"
          aria-label={c.undo}
          onClick={back}
        >
          <Undo2 size={20} className="dk-flip" aria-hidden />
          <span>{c.undo}</span>
        </button>
      ) : null}
    </div>
  );
}

/** Says exactly what clients will get, then does it. */
export function Publish() {
  const { c, whose } = useRoom();
  const clients = useClients();
  const { ahead, publish, draft, live, keeping } = useBooks();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'failed' | 'done'>(
    'idle',
  );
  useEffect(() => {
    if (state !== 'done') return;
    const t = window.setTimeout(() => setState('idle'), 1800);
    return () => window.clearTimeout(t);
  }, [state]);
  if (state === 'done')
    return (
      <span className="dc-done" role="status">
        <CheckDraw />
        {c.published}
      </span>
    );
  if (!ahead) return null;
  const all = differences(live, draft);
  const dot = (s: DocumentSlotConfig) => (
    <i
      className="dc-chip"
      style={css({ '--c': hexOf(s, whose.colour) })}
      aria-hidden
    />
  );
  const colourWord = (s: DocumentSlotConfig) =>
    s.colorMode === 'workspace'
      ? c.colours.workspace
      : s.colorMode === 'template'
        ? c.colours.template(c.design(s.templateId))
        : s.accentColor!.toUpperCase();
  return (
    <Panel
      open={open}
      onOpenChange={(v) => {
        if (state === 'busy') return;
        setOpen(v);
        setState('idle');
      }}
      label={c.ask}
      className="st-about dc-wide"
      trigger={
        <button
          type="button"
          className="st-btn"
          data-main=""
          disabled={keeping === 'theirs' || keeping === 'failed'}
        >
          {c.publish}
        </button>
      }
    >
      <div className="dc-ask">
        <h2>{c.ask}</h2>
        <ul>
          {all.map((d, i) =>
            d.what === 'artwork' ? (
              <li key={i}>
                <b>{c.change.artwork}</b>
              </li>
            ) : d.what === 'design' ? (
              <li key={i}>
                <span>{c.kind[d.kind]}</span>
                <b>
                  {c.design(d.from.templateId)} <Arrow />{' '}
                  {c.design(d.to.templateId)}
                </b>
              </li>
            ) : d.what === 'colour' ? (
              <li key={i}>
                <span>{c.colourOf[d.kind]}</span>
                <b>
                  {dot(d.from)} <Arrow /> {dot(d.to)}{' '}
                  <bdi>{colourWord(d.to)}</bdi>
                </b>
              </li>
            ) : d.what === 'lang' ? (
              <li key={i}>
                <span>{c.change.lang}</span>
                <b>
                  {c.langs[d.from]} <Arrow /> {c.langs[d.to]}
                </b>
              </li>
            ) : (
              <li key={i}>
                <span>{c.change[d.what]}</span>
                <b>{d.to ? c.change.on : c.change.off}</b>
              </li>
            ),
          )}
        </ul>
        <p>{c.from(clients)}</p>
        {state === 'failed' ? (
          <p role="alert" className="dc-bad">
            <TriangleAlert size={16} aria-hidden />
            {c.notPublished}
          </p>
        ) : null}
        <div>
          <button
            type="button"
            className="st-btn"
            disabled={state === 'busy'}
            onClick={() => setOpen(false)}
          >
            {c.not}
          </button>
          <button
            type="button"
            className="st-btn"
            data-main=""
            aria-disabled={state === 'busy' || undefined}
            onClick={async () => {
              if (state === 'busy') return;
              setState('busy');
              const got = await publish();
              if (got === 'failed') {
                setState('failed');
                return;
              }
              setOpen(false);
              setState(got === 'ok' ? 'done' : 'idle');
            }}
          >
            {state === 'busy'
              ? c.publishing
              : state === 'failed'
                ? c.again
                : c.publish}
          </button>
        </div>
      </div>
    </Panel>
  );
}
const Arrow = () => (
  <span className="dc-arrow" aria-hidden>
    →
  </span>
);

/**
 * Pressed: the published books are in front of you. Let go: yours are back. A short press keeps them there until the next
 * one, for hands that cannot hold.
 */
export function Hold({
  held,
  onHold,
  near,
}: {
  held: boolean;
  onHold: (on: boolean) => void;
  near?: () => void;
}) {
  const { c } = useRoom();
  const { ahead } = useBooks();
  const since = useRef(0);
  useEffect(() => {
    if (!held) return;
    /* Anything else that is pressed puts them away. The press that opened them is already over. */
    const off = (e: Event) => {
      /* In the hand they are read like a book: a finger on them scrolls. */
      if ((e.target as Element).closest?.('.dc-hand .dc-now')) return;
      onHold(false);
    };
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('keydown', off, true);
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('keydown', off, true);
    };
  }, [held, onHold]);
  if (!ahead) return null;
  /* When the hand moved, not when this device got round to it: the first press also makes the book that is shown. */
  const on = (e: { timeStamp: number }) => {
    if (held) return;
    near?.();
    since.current = e.timeStamp;
    onHold(true);
  };
  const up = (e: { timeStamp: number }) => {
    if (e.timeStamp - since.current > 300) onHold(false);
  };
  const props: ComponentProps<'button'> = {
    'aria-pressed': held,
    onPointerEnter: near,
    onFocus: near,
    onPointerDown: (e) => {
      if (e.button) return;
      on(e);
    },
    onPointerUp: up,
    onPointerCancel: () => onHold(false),
    onContextMenu: (e) => e.preventDefault(),
    onKeyDown: (e) => {
      if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return;
      e.preventDefault();
      on(e);
    },
    onKeyUp: up,
  };
  return (
    <button
      type="button"
      className="dk-icon dc-hold"
      aria-label={c.holding}
      data-tip={c.hold}
      {...props}
    >
      <Eye size={20} aria-hidden />
    </button>
  );
}

/** The workspace's own pages: bring some, take the file back, or put a design away that nobody uses. */
function OwnRows({ onDone }: { onDone: () => void }) {
  const { own, upload } = useRoom();
  const { locale } = useStudio();
  const { draft, live, putAwayDesign } = useBooks();
  const w = ownCopy(locale);
  const [said, setSaid] = useState<'in_use' | 'failed' | null>(null);
  const used =
    own &&
    KINDS.some(
      (k) => draft[k].artwork === own.id || live[k].artwork === own.id,
    );
  return (
    <>
      <button
        type="button"
        onClick={() => {
          onDone();
          upload(true);
        }}
      >
        <FileUp size={18} aria-hidden />
        {own ? w.menu.next : w.menu.first}
      </button>
      {own?.original ? (
        <a href={own.original} download={own.fileName} onClick={onDone}>
          <Download size={18} aria-hidden />
          {w.menu.file}
        </a>
      ) : null}
      {own && !used ? (
        <button
          type="button"
          onClick={async () => {
            const got = await putAwayDesign(own.id);
            if (got === 'ok') onDone();
            else setSaid(got);
          }}
        >
          <Archive size={18} aria-hidden />
          <span>{w.menu.away(own.fileName)}</span>
        </button>
      ) : null}
      {said ? <p role="alert">{w.away[said]}</p> : null}
    </>
  );
}

/** Rare things: going back, an own design, and taking a sample away. */
export function More({ children }: { children?: ReactNode }) {
  const { c } = useRoom();
  const [open, setOpen] = useState(false);
  return (
    <Panel
      open={open}
      onOpenChange={setOpen}
      label={c.more}
      className="st-menu"
      trigger={
        <button
          type="button"
          className="dk-icon"
          aria-label={c.more}
          data-tip={open ? undefined : c.more}
          aria-haspopup="dialog"
        >
          <MoreHorizontal size={20} aria-hidden />
        </button>
      }
    >
      <div className="dc-more">
        {children}
        <MoreRows onDone={() => setOpen(false)} />
      </div>
    </Panel>
  );
}
function MoreRows({ onDone }: { onDone: () => void }) {
  const { c } = useRoom();
  const { live, everLive, draft, edit } = useBooks();
  const [printing, setPrinting] = useState(false);
  const go = (to: DocumentConfig) => () => {
    edit(() => onCurrentEdition(to));
    onDone();
  };
  /* Only where going back would change something. */
  const can = (to: DocumentConfig) =>
    differences(onCurrentEdition(to), draft).length > 0;
  return (
    <>
      {everLive && can(live) ? (
        <button type="button" onClick={go(live)}>
          <Undo2 size={18} className="dk-flip" aria-hidden />
          {c.back}
        </button>
      ) : null}
      {can(DEFAULT_DOCUMENT_CONFIG) ? (
        <button type="button" onClick={go(DEFAULT_DOCUMENT_CONFIG)}>
          <RotateCcw size={18} aria-hidden />
          {c.plain}
        </button>
      ) : null}
      <OwnRows onDone={onDone} />
      <button type="button" onClick={() => setPrinting(true)}>
        <Printer size={18} aria-hidden />
        {c.print}
      </button>
      <p>{c.sample}</p>
      {printing ? (
        <PrintSample
          onDone={() => {
            setPrinting(false);
            onDone();
          }}
        />
      ) : null}
    </>
  );
}
/** The sample leaves by the same road as a client's plan: the browser's own print, on the book's own page size. */
function PrintSample({ onDone }: { onDone: () => void }) {
  const { kind, style, shown, whose, own } = useRoom();
  const { draft } = useBooks();
  const brand = useBrand(whose, draft, kind, style);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let on = true;
    const run = async () => {
      /* Pictures are mixed after the pages are cut. */
      for (
        let i = 0;
        i < 60 &&
        (document.querySelector('.dc-print [data-art="waiting"]') ||
          [
            ...document.querySelectorAll<HTMLImageElement>('.dc-print img'),
          ].some((x) => !x.complete));
        i++
      )
        await new Promise((r) => setTimeout(r, 50));
      if (!on) return;
      window.print();
      onDone();
    };
    void run();
    return () => {
      on = false;
    };
  }, [ready, onDone]);
  return createPortal(
    <div className="dc-print" aria-hidden inert>
      <WholeBook
        style={style}
        artwork={style === 'own' ? own?.artwork : null}
        data={SAMPLE[kind]}
        brand={brand}
        locale={shown}
        showCover={draft.showCover}
        scope="dc-print"
        onReady={setReady}
      />
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------ what is live */

const Earlier = lazy(() => import('./Earlier'));
/** The published book at the same place, in the published design, colour, cover and language. Made as soon as a hand is near. */
export function LiveNow({
  on,
  high,
  single,
  onClose,
}: {
  on: boolean;
  high: number;
  single?: boolean;
  onClose?: () => void;
}) {
  const { live } = useBooks();
  const { c, whose, shown, kind, made: mine, page, pagesOf } = useRoom();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (on) box.current?.scrollTo(0, 0);
  }, [on]);
  const slot = live[kind];
  const old = (slot.edition ?? 1) < 2;
  const locale = live.localeMode === 'client' ? shown : live.localeMode;
  const brand = useBrand(whose, live, kind, slot.templateId);
  const artwork = pagesOf(slot.artwork);
  /* Published by somebody else since this page asked: there is nothing here to show it with. */
  const unknown = slot.templateId === 'own' && !artwork;
  const made = useMadeBook({
    style: unknown ? 'pulse' : slot.templateId,
    artwork,
    data: SAMPLE[kind],
    brand,
    locale,
    showCover: live.showCover,
    on: !old && !unknown,
  });
  /* By what is really in front of the reader: the draft may have left out the cover the published book begins with. */
  const n =
    made.book && mine.book ? pageAt(made.book, spotOf(mine.book, page)) : 1;
  const a = n - (n % 2);
  const total = made.book?.pages.length ?? 0;
  const pages = (single ? [n, n + 1, n + 2] : [a, a + 1]).filter(
    (x) => x >= 1 && (x <= total || x === n),
  );
  const part = mine.book
    ? (page - 1) / Math.max(1, mine.book.pages.length - 1)
    : 0;
  return (
    <>
      {made.sheet}
      <div
        className="dc-now"
        ref={box}
        data-on={on || undefined}
        aria-hidden={!on}
      >
        <header>
          <p>{c.holding}</p>
          {onClose ? (
            <button
              type="button"
              className="dk-icon"
              aria-label={c.close}
              onClick={onClose}
            >
              <X size={20} aria-hidden />
            </button>
          ) : null}
        </header>
        <div dir={locale === 'ar' ? 'rtl' : 'ltr'}>
          {old && slot.templateId !== 'own' ? (
            <Suspense fallback={null}>
              <Earlier
                style={slot.templateId}
                data={SAMPLE[kind]}
                brand={brand}
                locale={locale}
                showCover={live.showCover}
                part={part}
                high={high}
                single={single}
              />
            </Suspense>
          ) : (
            pages.map((x) => (
              <Paper key={x} made={made} n={x} high={high} scope="dc-now" />
            ))
          )}
        </div>
      </div>
    </>
  );
}
