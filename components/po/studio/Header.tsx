'use client';

/**
 * The workspace's name is the way into everything that is done to the workspace itself: it opens from the name, under
 * the name. What waits today keeps the other end of the line to itself. A heavy action does not open a second window.
 * The menu turns into the question, says what will and won't happen, and turns back if the answer is no.
 */
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Dot,
  PauseCircle,
  Play,
  RotateCw,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Panel, WsTile } from '../deck/shared';
import { totalOf } from '../../../lib/platform-owner/workspace-studio-model';
import { monthYear } from './copy';
import { more } from './more';
import { handover, makeWay, travel } from './move';
import { useStudio, type Act } from './store';
import { useHeight } from './ui';

export function Identity({ children }: { children?: ReactNode }) {
  const { model, ws, locale, t } = useStudio();
  const m = more(locale);
  const [open, setOpen] = useState(false);
  const owner = model.members.find((x) => x.role === 'workspace_owner');
  const { label } = ws;
  /* The mark stays with the last word, so a name that wraps never leaves it alone on a line. */
  const cut = label.lastIndexOf(' ') + 1;
  return (
    <header className="st-id">
      {/* The name is a button to the eye; to a screen reader the page still starts with its heading. */}
      <h1 className="sr-only">{label}</h1>
      <p className="sr-only">
        {t.opened(monthYear(model.created, locale))}.{' '}
        {owner ? `${t.ownedBy} ${owner.name}` : t.noOwner}
      </p>
      <Panel
        open={open}
        onOpenChange={setOpen}
        label={m.manage.open}
        align="start"
        className="st-menu"
        trigger={
          <button
            type="button"
            className="st-who"
            data-tour="workspace-manage"
            aria-haspopup="dialog"
            aria-expanded={open}
          >
            <WsTile w={ws} size={48} />
            <span className="st-id-text">
              <b data-long={label.length > 28 || undefined}>
                <bdi>
                  {label.slice(0, cut)}
                  <span className="st-who-end">
                    {label.slice(cut)}
                    <i>
                      <span>{m.manage.word}</span>
                      <ChevronDown size={18} strokeWidth={2.5} />
                    </i>
                  </span>
                </bdi>
              </b>
              <span className="st-id-facts">
                {model.status === 'live' ? null : (
                  <span className="st-tag">
                    {model.status === 'suspended' ? t.suspended : t.archived}
                  </span>
                )}
                <span>{t.opened(monthYear(model.created, locale))}</span>
                <span>
                  {owner ? (
                    <>
                      {t.ownedBy} <bdi>{owner.name}</bdi>
                    </>
                  ) : (
                    t.noOwner
                  )}
                </span>
              </span>
            </span>
            <span className="sr-only">{m.manage.open}</span>
          </button>
        }
      >
        <Manage onDone={() => setOpen(false)} />
      </Panel>
      {children}
    </header>
  );
}

type Item = { id: Act; icon: LucideIcon; name: string; why: string };
type Heavy = 'suspend' | 'archive';
const isHeavy = (a: Act): a is Heavy => a === 'suspend' || a === 'archive';

function Manage({ onDone }: { onDone: () => void }) {
  const { model, act, locale } = useStudio();
  const m = more(locale).manage;
  const still = useReducedMotion();
  const [ask, setAsk] = useState<Heavy | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [busy, setBusy] = useState<Act | null>(null);
  const [copied, setCopied] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const from = useRef<Heavy | null>(null);
  const [box, high] = useHeight();
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);
  /* Keys follow the picture: into the question, and back to the row it came from. */
  useEffect(() => {
    if (ask) first.current?.focus({ preventScroll: true });
    else if (from.current)
      document
        .querySelector<HTMLElement>(`[data-act="${from.current}"]`)
        ?.focus({ preventScroll: true });
    from.current = ask;
  }, [ask]);
  const run = async (what: Act) => {
    setState('busy');
    setBusy(what);
    const got = await act(what);
    setBusy(null);
    setState(got === 'ok' ? 'idle' : 'failed');
    if (got === 'ok') onDone();
  };
  const items: Item[] = [
    model.status === 'suspended'
      ? { id: 'resume', icon: Play, name: m.resume, why: m.resumeWhy }
      : {
          id: 'suspend',
          icon: PauseCircle,
          name: m.suspend,
          why: m.suspendWhy,
        },
    model.status === 'archived'
      ? {
          id: 'unarchive',
          icon: ArchiveRestore,
          name: m.unarchive,
          why: m.unarchiveWhy,
        }
      : { id: 'archive', icon: Archive, name: m.archive, why: m.archiveWhy },
  ];
  const clients = totalOf(model.counts) - model.counts.pending;
  const side = (still ? 0 : 1) * (locale === 'ar' ? -1 : 1);
  const failed = state === 'failed' ? <p role="alert">{m.failed}</p> : null;
  return (
    <motion.div
      className="st-manage"
      initial={false}
      animate={{ height: high ?? 'auto' }}
      transition={travel}
    >
      <div ref={box}>
        <AnimatePresence mode="popLayout" initial={false}>
          {ask ? (
            <motion.section
              key="ask"
              aria-labelledby="st-ask-h"
              initial={{ opacity: 0, x: 24 * side }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 * side, transition: makeWay }}
              transition={handover}
            >
              <header>
                <button
                  type="button"
                  className="dk-icon"
                  aria-label={m.back}
                  disabled={state === 'busy'}
                  onClick={() => {
                    setAsk(null);
                    setState('idle');
                  }}
                >
                  <ChevronLeft size={20} className="dk-flip" aria-hidden />
                </button>
                <h2 id="st-ask-h">{m.ask[ask]}</h2>
              </header>
              <ul>
                {m.then[ask](clients, model.members.length).map((line) => (
                  <li key={line}>
                    <Dot size={24} aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
              {failed}
              <footer>
                <button
                  ref={first}
                  type="button"
                  className="st-btn"
                  disabled={state === 'busy'}
                  onClick={() => {
                    setAsk(null);
                    setState('idle');
                  }}
                >
                  {m.back}
                </button>
                <button
                  type="button"
                  className="st-btn"
                  data-danger
                  aria-busy={state === 'busy'}
                  onClick={() => state !== 'busy' && void run(ask)}
                >
                  {state === 'busy' ? (
                    <RotateCw size={16} data-spin aria-hidden />
                  ) : null}
                  {state === 'busy' ? m.busy[ask] : m.go[ask]}
                </button>
              </footer>
            </motion.section>
          ) : (
            <motion.div
              key="list"
              initial={{ opacity: 0, x: -24 * side }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 * side, transition: makeWay }}
              transition={handover}
            >
              <button
                type="button"
                className="st-address"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(model.slug)
                    .catch(() => {});
                  setCopied(true);
                }}
              >
                <span>
                  <small>{m.address}</small>
                  <bdi dir="ltr">{model.slug}</bdi>
                </span>
                <span data-done={copied || undefined}>
                  <Copy size={16} aria-hidden />
                  <Check size={16} strokeWidth={2.75} aria-hidden />
                  <span aria-live="polite">{copied ? m.copied : m.copy}</span>
                </span>
              </button>
              {items.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  data-act={x.id}
                  aria-busy={busy === x.id}
                  onClick={() => {
                    if (state === 'busy') return;
                    setState('idle');
                    if (isHeavy(x.id)) setAsk(x.id);
                    else void run(x.id);
                  }}
                >
                  {busy === x.id ? (
                    <RotateCw size={20} data-spin aria-hidden />
                  ) : (
                    <x.icon size={20} aria-hidden />
                  )}
                  <span>
                    <b>{x.name}</b>
                    <small>{x.why}</small>
                  </span>
                  {isHeavy(x.id) ? (
                    <ChevronLeft
                      size={16}
                      className="st-chev st-chev-on"
                      aria-hidden
                    />
                  ) : null}
                </button>
              ))}
              {ask ? null : failed}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
