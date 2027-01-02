'use client';

/**
 * The Platform Owner shell, "The Deck". The sidebar holds destinations above and workspaces below, as membership
 * cards in a pocket. Every destination that exists at both levels keeps its exact place in the list when you
 * enter or leave a workspace; only the platform-only and workspace-only rows trade places.
 */
import {
  ArrowLeftRight,
  BookMarked,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  CloudOff,
  Dumbbell,
  FileText,
  Gauge,
  HandCoins,
  Landmark,
  Languages,
  Layers,
  Link2,
  ListTodo,
  Megaphone,
  Package,
  Palette,
  PanelLeft,
  Route,
  Salad,
  Search,
  Settings2,
  TextAlignStart,
  Trophy,
  UserRound,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  animate,
  motion,
  MotionConfig,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';
import Link from 'next/link';
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { fill } from '../../../lib/platform-owner/copy';
import { useCompactViewport } from '../../shell/wo/hooks';
import { parseHex } from '../../../lib/design/color';
import { deriveGymLight, gymPageCss } from '../../../lib/design/gym-light';
import { initialsOf } from '../../shell/wo/types';
import { DeckContext } from './context';
import { NewsCount } from '../../releases/whats-new/Entry';
import { BrandScope } from '../../ui/BrandScope';
import { platformPlace, type DeckKey, type Place } from './core';
import { figure } from './copy';
import { waitingFigure, waitingSpoken } from './WaitingFigure';
import {
  AccountPanel,
  CommandPanel,
  Kbd,
  OwnName,
  DeckDialog,
  Panel,
  setLocale,
  ShortcutSheet,
  useModKey,
  WorkspaceList,
  WsTile,
} from './shared';
import { Tips } from './Tips';
import { DeckBell } from './DeckBell';
import { PhoneHead } from './PhoneHead';
import { ThemeToggle } from './ThemeToggle';
import type { DeckBoot, DeckPort } from './port';
import type { DeckPlan } from './plan';
import { SIGN_OUT_WORDS } from '../../auth/useSignOutQuestion';
import { hasUnsaved } from './unsaved';
import { useDeck, type Deck } from './useDeck';
import { FOLD, Wallet as WalletCards } from './wallet';
import './base.css';
import './deck.css';
import './oneLevel.css';

const ICON: Record<DeckKey, LucideIcon> = {
  none: Gauge,
  settings: Settings2,
  workforce: UserRound,
  followups: UserRound,
  /* A coach's plan brings its own icons for these. */
  requests: ClipboardList,
  me: Gauge,
  home: Gauge,
  overview: Gauge,
  priorities: ListTodo,
  workspaces: Building2,
  people: UserRound,
  clients: Users,
  approvals: ClipboardCheck,
  registrationLinks: Link2,
  payments: Wallet,
  packages: Package,
  reports: Landmark,
  payroll: HandCoins,
  themes: Palette,
  look: Palette,
  books: BookMarked,
  releases: Megaphone,
  tours: Route,
  forms: FileText,
  exerciseLibrary: Dumbbell,
  workoutTemplates: ClipboardList,
  foodLibrary: BookOpen,
  nutritionTemplates: Salad,
  leaderboard: Trophy,
};
const SIDE = 288;
const RAIL = 72;
/** How far the list moves down to make room for the way back and the card. */
const HEAD = 136;

/** Unread counts say nothing: a number is only drawn when it was read and is not zero. */
const waitingOn = (key: DeckKey, shell: Deck) =>
  shell.plan.count(key, shell.decisions, shell.ws?.id, shell.tally);

/** An owner acts on that one number, so not knowing it is said. The platform says it in its own overview. */
const cantTell = (shell: Deck) => !shell.plan.whole && shell.status === 'error';

/** A real link (open in new tab, copy address) whose plain click asks the shell first. */
function Go({
  shell,
  to,
  onGo,
  children,
  ...rest
}: {
  shell: Deck;
  to: Place;
  onGo?: () => void;
  children: ReactNode;
} & Omit<React.ComponentProps<typeof Link>, 'href'>) {
  return (
    <Link
      prefetch={false}
      {...rest}
      href={shell.href(to)}
      onClick={(e: MouseEvent) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button)
          return;
        e.preventDefault();
        onGo?.();
        shell.visit(to);
      }}
    >
      {children}
    </Link>
  );
}

const NO_KEYS: readonly DeckKey[] = [];

/** Where you are takes the colour of the card you are holding; on the platform it is LIFTER's own blue. */
const held = (active: boolean, shell: Deck) =>
  active && shell.ws && !shell.plan.wears
    ? { 'data-scope-theme': 'light', 'data-finish': shell.ws.finish }
    : {};

function Row({
  shell,
  k,
  onGo,
}: {
  shell: Deck;
  k: DeckKey;
  onGo?: () => void;
}) {
  const { plan } = shell;
  const Icon = shell.plan.icons?.[k] ?? ICON[k];
  const n = waitingOn(k, shell);
  const label = plan.label(k, shell.locale);
  const unknown = k === 'priorities' && cantTell(shell);
  const active =
    shell.key === k || (k === 'people' && shell.key === 'workforce');
  const asks = !shell.ws && plan.find.altitude(k) === 'needs';
  return (
    <li>
      <Go
        shell={shell}
        to={{ key: k, ws: shell.ws?.id }}
        onGo={onGo}
        className="dk-nav-row"
        aria-current={active ? 'page' : undefined}
        {...held(active, shell)}
        data-tour={plan.tour(k)}
        data-tip={shell.rail && !onGo ? label : undefined}
        data-tip-key={`G ${plan.letters[k]}`}
        data-tip-n={n ? figure(n) : undefined}
      >
        <span className="dk-nav-icon" aria-hidden>
          <Icon size={20} strokeWidth={active ? 2.25 : 1.75} />
          {n ? <i /> : null}
        </span>
        <span className="dk-nav-label">{label}</span>
        {shell.hinting ? (
          <Kbd>{plan.letters[k]}</Kbd>
        ) : n ? (
          <span className="dk-nav-n">{figure(n)}</span>
        ) : unknown ? (
          <span className="dk-nav-unknown" data-tip={shell.c.countsFailed}>
            <CloudOff size={15} aria-hidden />
            <span className="sr-only">{shell.c.countsFailed}</span>
          </span>
        ) : asks ? (
          <span className="dk-nav-asks">
            <Layers size={14} aria-hidden />
            <span className="sr-only">{shell.c.asksWs}</span>
          </span>
        ) : null}
      </Go>
    </li>
  );
}

function Nav({
  shell,
  onGo,
  without = NO_KEYS,
}: {
  shell: Deck;
  onGo?: () => void;
  /** Pages the bar under this list already shows. */
  without?: readonly DeckKey[];
}) {
  const { c, ws, key, plan } = shell;
  const id = useId();
  const scroller = useRef<HTMLElement>(null);
  useEffect(() => {
    scroller.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [ws?.id, key]);
  return (
    <nav
      ref={scroller}
      className="dk-nav"
      aria-label={ws ? fill(c.navIn, { name: ws.label }) : c.nav}
    >
      {plan.groups(!!ws).map(({ label, items }) => (
        <div key={label ?? items[0]} className="dk-nav-group">
          {label ? (
            <h2 id={`${id}${label}`}>
              <span>{c[label]}</span>
            </h2>
          ) : null}
          <ul aria-labelledby={label ? `${id}${label}` : undefined}>
            {items
              .filter((k) => !without.includes(k))
              .map((k) => (
                <Row key={k} shell={shell} k={k} onGo={onGo} />
              ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Side({ shell }: { shell: Deck }) {
  const { c, ws, rail, plan } = shell;
  const sep = shell.locale === 'ar' ? '، ' : ', ';
  const inside = !!ws;
  /* Entering a workspace opens room for its card; the list travels with it instead of jumping. */
  const y = useMotionValue(0);
  const reduced = useReducedMotion();
  const was = useRef(inside);
  useLayoutEffect(() => {
    if (was.current === inside) return;
    was.current = inside;
    if (reduced) return;
    y.set(y.get() + (inside ? -HEAD : HEAD));
    const run = animate(y, 0, {
      type: 'spring',
      visualDuration: 0.4,
      bounce: 0,
    });
    return () => run.stop();
  }, [inside, reduced, y]);
  return (
    <aside
      className="dk-side"
      aria-label={c.nav}
      data-rail={rail || undefined}
      data-inside={inside || undefined}
      inert={!!shell.selecting}
    >
      <Go
        shell={shell}
        to={plan.whole ? { key: 'overview' } : { key: 'home', ws: ws?.id }}
        className="dk-side-logo"
        aria-label={plan.whole ? c.platform : `LIFTER${sep}${c.tabHome}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed local mark */}
        <img src="/lifter-logo.png" alt="" width={32} height={32} />
        <span lang="en">LIFTER</span>
      </Go>
      {ws && plan.whole ? (
        <Go
          shell={shell}
          to={platformPlace(shell.key)}
          className="dk-side-back"
          data-tip={rail ? c.putBack : undefined}
          aria-label={`${c.platform}${sep}${c.putBack}`}
        >
          <ChevronLeft size={18} aria-hidden className="dk-flip" />
          <span>{c.platform}</span>
        </Go>
      ) : null}
      <motion.div className="dk-nav-sheet" style={{ y }}>
        <Nav shell={shell} />
      </motion.div>
    </aside>
  );
}

/* ------------------------------------------------------------ toolbar */

function Scope({ shell }: { shell: Deck }) {
  const { c, ws, key, plan } = shell;
  const [open, setOpen] = useState(false);
  const sep = shell.locale === 'ar' ? '، ' : ', ';
  const label =
    ws?.label ??
    (shell.scope === 'resolving'
      ? c.loadingWs
      : shell.scope !== 'none'
        ? c.goneWs
        : plan.find.altitude(key) === 'never'
          ? c.wholePlatform
          : c.everywhere);
  const scopeInitials = ws ? initialsOf(ws.label) : '';
  const scopeText = scopeInitials ? `${scopeInitials} ${label}` : label;
  /* One workspace and nothing above it: a name, not a switch. */
  if (!shell.several && ws)
    return (
      <div className="dk-bar-scope">
        <span className="dk-bar-scope-btn" data-still>
          <WsTile w={ws} size={26} /> <bdi>{ws.label}</bdi>
        </span>
      </div>
    );
  return (
    <div className="dk-bar-scope">
      <Panel
        open={open}
        onOpenChange={setOpen}
        label={c.switchWs}
        side="bottom"
        align="start"
        trigger={
          <button
            type="button"
            className="dk-bar-scope-btn"
            aria-label={`${scopeText}${sep}${c.switchWs}`}
          >
            {ws ? (
              <WsTile w={ws} size={26} />
            ) : (
              <Layers size={20} aria-hidden />
            )}{' '}
            {ws ? <OwnName shell={shell} w={ws} /> : <bdi>{label}</bdi>}
            <ChevronDown size={16} aria-hidden />
          </button>
        }
      >
        <WorkspaceList shell={shell} onClose={() => setOpen(false)} />
      </Panel>
      {ws && shell.deck.length > 1 ? (
        <div className="dk-bar-step">
          {([-1, 1] as const).map((by) => {
            const Icon = by < 0 ? ChevronLeft : ChevronRight;
            const name = by < 0 ? c.prevWs : c.nextWs;
            return (
              <button
                key={by}
                type="button"
                className="dk-icon"
                aria-label={name}
                data-tip={name}
                data-tip-key={by < 0 ? '[' : ']'}
                onClick={() => shell.step(by)}
              >
                <Icon size={20} aria-hidden className="dk-flip" />
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* Toolbar and phone header are both in the page; only the visible one may own the open panel. */
function AccountButton({
  shell,
  phone = false,
  extra,
}: {
  shell: Deck;
  phone?: boolean;
  extra?: AccountExtra;
}) {
  const compact = useCompactViewport();
  const { profile } = shell;
  const sep = shell.locale === 'ar' ? '، ' : ', ';
  const initials = initialsOf(profile.name);
  return (
    <Panel
      open={shell.account && compact === phone}
      onOpenChange={shell.setAccount}
      label={shell.c.account}
      side="bottom"
      className="dk-pop-account"
      trigger={
        <button
          type="button"
          className="dk-icon dk-me"
          data-tip={shell.account ? undefined : shell.c.account}
          aria-label={
            initials
              ? `${initials}${sep}${profile.name}${sep}${shell.c.account}`
              : `${profile.name}${sep}${shell.c.account}`
          }
        >
          <span className="dk-avatar" aria-hidden>
            <bdi>{initials}</bdi>
          </span>
          {extra ? <NewsCount className="wn-on-corner dk-dot" /> : null}
        </button>
      }
    >
      <AccountPanel
        shell={shell}
        prefs={phone}
        extra={extra?.(() => shell.setAccount(false))}
        onClose={() => shell.setAccount(false)}
      />
    </Panel>
  );
}

/** True once the page's own title has gone under the bar; the bar then says it instead. */
function useTitleGone(shell: Deck) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const read = () => {
      const h1 = document.querySelector('#po-content h1');
      setGone(
        window.scrollY > 8 && (!h1 || h1.getBoundingClientRect().bottom < 56),
      );
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, [shell.key, shell.ws?.id]);
  return gone;
}

function Bar({
  shell,
  gone,
  extra,
}: {
  shell: Deck;
  gone: boolean;
  extra?: AccountExtra;
}) {
  const { c, locale, plan } = shell;
  const mod = useModKey();
  const sep = locale === 'ar' ? '، ' : ', ';
  return (
    <header
      className="dk-bar"
      aria-label={c.topbar}
      data-gone={gone || undefined}
    >
      <button
        type="button"
        className="dk-icon"
        aria-label={shell.rail ? c.expand : c.collapse}
        aria-expanded={!shell.rail}
        data-tip={shell.rail ? c.expand : c.collapse}
        data-tip-key={`${mod} B`}
        onClick={() => shell.setRail(!shell.rail)}
      >
        <PanelLeft size={20} aria-hidden className="dk-flip" />
      </button>
      {/* The card already names it while the sidebar is open. */}
      {plan.whole || shell.rail || !shell.ws ? (
        <Scope shell={shell} />
      ) : (
        <span />
      )}
      <span className="dk-bar-title" aria-hidden>
        {plan.label(shell.key, locale)}
      </span>
      <button
        type="button"
        className="dk-bar-search"
        data-tour={plan.tours.search}
        aria-label={`${c.placeholder} ${mod} K${sep}${c.search}`}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => shell.setCommand(true)}
      >
        <Search size={18} aria-hidden />
        <span>{c.placeholder}</span>{' '}
        <span className="dk-keys" dir="ltr" aria-hidden>
          <Kbd>{mod}</Kbd> <Kbd>K</Kbd>
        </span>
      </button>
      <div className="dk-bar-end">
        <DeckBell shell={shell} />
        <button
          type="button"
          className="dk-icon"
          data-tip={c.toArabic}
          aria-label={c.toArabic}
          lang={locale === 'ar' ? 'en' : 'ar'}
          onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
        >
          <Languages size={20} aria-hidden />
        </button>
        <ThemeToggle shell={shell} />
        <AccountButton shell={shell} extra={extra} />
      </div>
    </header>
  );
}

/* -------------------------------------------------------------- phone */

function PhoneTop({
  shell,
  gone,
  extra,
}: {
  shell: Deck;
  gone: boolean;
  extra?: AccountExtra;
}) {
  const { plan } = shell;
  if (plan.phone === 'header')
    return (
      <PhoneHead shell={shell} gone={gone}>
        <PhoneSearch shell={shell} />
        <DeckBell shell={shell} phone />
        <AccountButton shell={shell} phone extra={extra} />
      </PhoneHead>
    );
  return (
    <header className="dk-ph-top" data-gone={gone || undefined}>
      <Go
        shell={shell}
        to={
          plan.whole ? { key: 'overview' } : { key: 'home', ws: shell.ws?.id }
        }
        className="dk-ph-id"
        aria-label={`LIFTER ${plan.label(shell.key, shell.locale)}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed local mark */}
        <img src="/lifter-logo.png" alt="" width={32} height={32} />
        <span aria-hidden>
          <span lang="en">LIFTER</span>{' '}
          <span>{plan.label(shell.key, shell.locale)}</span>
        </span>
      </Go>
      {plan.tabs.length > 2 ? <PhoneSearch shell={shell} /> : null}
      <DeckBell shell={shell} phone />
      <AccountButton shell={shell} phone extra={extra} />
    </header>
  );
}

/** With four places of their own in the tab bar, search stands in the header. */
function PhoneSearch({ shell }: { shell: Deck }) {
  return (
    <button
      type="button"
      className="dk-icon"
      data-tour={shell.plan.tours.search}
      aria-label={shell.c.search}
      onClick={() => shell.setCommand(true)}
    >
      <Search size={20} aria-hidden />
    </button>
  );
}

/** The other own workspaces close the list on the phone as their cards close it beside the page: in the thumb's reach. */
function OtherOwn({ shell, onGo }: { shell: Deck; onGo: () => void }) {
  const { c, ws, deck, several, total, waits } = shell;
  if (!several) return null;
  const other = total === 2 ? deck.find((w) => w.id !== ws?.id) : undefined;
  const waiting = other && !other.status ? waits.get(other.id) : undefined;
  const n = waiting?.n ?? 0;
  return (
    <button
      type="button"
      className="dk-wsrow dk-ph-other"
      onClick={() => {
        onGo();
        if (other) shell.visit(shell.inWorkspace(other.id));
        else shell.setSelecting({});
      }}
    >
      {other ? (
        <WsTile w={other} size={36} />
      ) : (
        <span className="dk-tile dk-tile-new" aria-hidden>
          <Layers size={18} />
        </span>
      )}
      <span className="dk-wsrow-name">
        <span>
          {other ? (other.status ? c[other.status] : c.switchTo) : c.switchWs}
        </span>
        <bdi>{other ? other.label : c.everywhere}</bdi>
      </span>
      {n ? (
        <span className="dk-badge" data-quiet>
          <span aria-hidden>{waitingFigure(waiting!)}</span>
          <span className="sr-only">
            {c.waitingYou.replace('{n}', waitingSpoken(waiting!, c))}
          </span>
        </span>
      ) : null}
      {other?.status ? null : <ArrowLeftRight size={18} aria-hidden />}
    </button>
  );
}

function PhoneBottom({ shell }: { shell: Deck }) {
  const { c, ws, key, plan } = shell;
  const [menu, setMenu] = useState(false);
  const home = plan.home(!!ws);
  const tab = (k: DeckKey, label: string) => {
    const Icon = shell.plan.icons?.[k] ?? ICON[k];
    const n = waitingOn(k, shell);
    return (
      <Go
        key={k}
        shell={shell}
        to={{ key: k, ws: ws?.id }}
        aria-current={key === k ? 'page' : undefined}
        data-tour={plan.whole ? undefined : plan.tour(k)}
      >
        <span
          className="dk-ph-tab-icon"
          aria-hidden
          {...held(key === k, shell)}
          data-long={(!!n && figure(n).length > 2) || undefined}
        >
          <Icon size={22} strokeWidth={key === k ? 2.25 : 1.75} />
          {n ? (
            <span className="dk-badge" data-quiet={plan.wears || undefined}>
              {figure(n)}
            </span>
          ) : k === 'priorities' && cantTell(shell) ? (
            <span className="dk-badge" data-quiet>
              <CloudOff size={11} strokeWidth={2.5} />
            </span>
          ) : null}
        </span>
        <span>{label}</span>
      </Go>
    );
  };
  return (
    <div className="dk-ph-bottom" inert={!!shell.selecting}>
      <nav className="dk-ph-tabs" aria-label={c.nav}>
        {tab(home, c.tabHome)}
        {plan.tabs.map((k) => tab(k, plan.label(k, shell.locale)))}
        {plan.tabs.length > 2 ? null : (
          <button type="button" onClick={() => shell.setCommand(true)}>
            <span className="dk-ph-tab-icon" aria-hidden>
              <Search size={22} strokeWidth={1.75} />
            </span>
            <span>{c.search}</span>
          </button>
        )}
        <button
          type="button"
          data-here={
            (!plan.whole && key !== home && !plan.tabs.includes(key)) ||
            undefined
          }
          onClick={() => setMenu(true)}
        >
          <span className="dk-ph-tab-icon" aria-hidden>
            <TextAlignStart size={22} strokeWidth={1.75} className="dk-flip" />
          </span>
          <span>{c.more}</span>
        </button>
      </nav>
      <DeckDialog
        open={menu}
        onClose={() => setMenu(false)}
        label={c.menu}
        className="dk-sheet dk-ph-menu"
        more={plan.more}
      >
        <Nav
          shell={shell}
          onGo={() => setMenu(false)}
          without={plan.more === 'rest' ? [home, ...plan.tabs] : undefined}
        />
        {plan.phone === 'header' ? (
          <OtherOwn shell={shell} onGo={() => setMenu(false)} />
        ) : null}
      </DeckDialog>
    </div>
  );
}

/* -------------------------------------------------------------- shell */

/** Holds the page's place while another workspace loads: the last one's numbers are never shown under its name. */
function PageGhost() {
  return (
    <div className="dk-ghost" aria-hidden>
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

/** What did not work, said once, where the tooltips speak. */
function NoticeBar({ shell }: { shell: Deck }) {
  const { c, notice, setNotice, key, locale, plan } = shell;
  return (
    <div
      className="dk-notice"
      role="status"
      data-act={notice?.act ? '' : undefined}
    >
      {notice ? (
        <p>
          <span>
            {notice.text === 'slow'
              ? fill(c.slow, { page: plan.label(key, locale) })
              : notice.text}
          </span>
          {notice.again || notice.to ? (
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                if (notice.to) shell.visit(notice.to);
                else notice.again!();
              }}
            >
              {notice.act ?? c.retry}
            </button>
          ) : null}
          <button
            type="button"
            aria-label={c.close}
            onClick={() => setNotice(null)}
          >
            <X size={16} aria-hidden />
          </button>
        </p>
      ) : null}
    </div>
  );
}

/** A link inside the page is a way out too. */
function onContentClick(e: MouseEvent<HTMLElement>, shell: Deck) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
  const link = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
  if (!link || link.target === '_blank' || link.hasAttribute('download'))
    return;
  const { origin, pathname, search } = window.location;
  if (link.origin !== origin) return; // the browser asks
  if (link.pathname + link.search === pathname + search) return;
  /* The template editor asks about its own links, and can save first. */
  if (pathname.endsWith('/workout-templates') || !hasUnsaved()) return;
  e.preventDefault();
  e.stopPropagation();
  shell.setLeaving({
    run: () => shell.push(link.pathname + link.search + link.hash),
  });
}

/** Lines this portal adds to the account menu. `close` puts the menu away first. */
export type AccountExtra = (close: () => void) => ReactNode;

export function DeckShell({
  boot,
  port,
  base,
  plan,
  accountExtra,
  children,
}: {
  boot: DeckBoot;
  port: DeckPort;
  /** What this Deck is for. The platform's own when left out. */
  plan?: DeckPlan;
  accountExtra?: AccountExtra;
  /** Where the portal's addresses live in a preview. */
  base?: string;
  children: ReactNode;
}) {
  const shell = useDeck(boot, port, base, plan);
  const { c, key, ws, rail, dir, wanted, setSelecting } = shell;
  const own = shell.plan;
  const gone = useTitleGone(shell);
  /* The question keeps its words while it closes. */
  const [asked, setAsked] = useState(shell.leaving);
  if (shell.leaving && shell.leaving !== asked) setAsked(shell.leaving);
  const words = SIGN_OUT_WORDS[shell.locale];
  const out = asked?.signOut ? words[asked.signOut] : null;

  /* An address that names a workspace page but no workspace asks; it never guesses one. With no workspaces to
     choose from, or none that could be read, the page itself says so. */
  const unanswered =
    own.find.altitude(key) === 'needs' &&
    shell.scope === 'none' &&
    !!shell.workspaces.length;
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!unanswered) askedFor.current = null;
    else if (askedFor.current !== key) {
      askedFor.current = key;
      setSelecting((s) => s ?? { intent: { key, keep: wanted } });
    }
  }, [unanswered, key, wanted, setSelecting]);

  /* The page lays out once, then slides over the sidebar. Nothing in the sidebar moves or reflows. */
  const x = useMotionValue(0);
  const reduced = useReducedMotion();
  const was = useRef(rail);
  useLayoutEffect(() => {
    if (was.current === rail) return;
    was.current = rail;
    if (reduced || window.innerWidth < 1024) return;
    x.set(
      x.get() + (rail ? SIDE - RAIL : RAIL - SIDE) * (dir === 'rtl' ? -1 : 1),
    );
    /* Same curve and time as the cards and rows: one movement, two edges. */
    const run = animate(x, 0, FOLD);
    return () => run.stop();
  }, [rail, dir, reduced, x]);

  const others = shell.workspaces.length - 1;
  const colour = parseHex(ws?.look?.color ?? '') ? ws!.look!.color! : null;
  const family = useMemo(
    () => (own.wears ? gymPageCss(deriveGymLight(colour)) : ''),
    [own.wears, colour],
  );
  const frame = (
    <DeckContext.Provider value={shell}>
      <MotionConfig reducedMotion="user">
        <div
          className="dk dk-shell"
          lang={shell.locale}
          dir={dir}
          data-platform-shell=""
          data-owner-shell={own.whole ? undefined : ''}
          data-single-keys={shell.single ? 'on' : 'off'}
          data-rail={rail || undefined}
          data-hinting={shell.hinting || undefined}
          data-one-level={own.whole ? undefined : Math.min(2, others)}
          data-phone={own.phone}
          data-branded={own.wears && colour ? '' : undefined}
        >
          <a href="#po-content" className="po-skip">
            {c.skip}
          </a>
          <WalletCards shell={shell} />
          <Side shell={shell} />
          <motion.div
            className="dk-stage"
            style={{ x }}
            inert={!!shell.selecting}
          >
            <Bar shell={shell} gone={gone} extra={accountExtra} />
            <PhoneTop shell={shell} gone={gone} extra={accountExtra} />
            <NoticeBar shell={shell} />
            {/* Pages bring their own <main>. */}
            <div
              id="po-content"
              tabIndex={-1}
              data-shell-page-content
              className="dk-main locale-transition-surface"
              aria-busy={shell.pending || undefined}
              data-switching={shell.switching || undefined}
              onClickCapture={(e) => onContentClick(e, shell)}
            >
              {/* A page belongs to one workspace. Changing it starts the page again, so nothing typed, opened or
                  loaded for the last one can be left behind. */}
              <Fragment key={shell.shownWs ?? 'platform'}>{children}</Fragment>
            </div>
            {shell.switching && ws && !own.whole ? (
              <div className="dk-opening">
                <p role="status">
                  {c.opening} <bdi>{ws.label}</bdi>
                </p>
                {shell.shownWs ? (
                  <button type="button" onClick={shell.stay}>
                    {fill(c.stay, {
                      name: shell.byId.get(shell.shownWs)?.label ?? '',
                    })}
                  </button>
                ) : null}
              </div>
            ) : null}
            {shell.switching ? <PageGhost /> : null}
          </motion.div>
          <PhoneBottom shell={shell} />
          <Tips dir={dir} />
          <DeckDialog
            open={shell.command}
            onClose={() => shell.setCommand(false)}
            label={c.search}
            className="dk-command"
          >
            <CommandPanel
              shell={shell}
              onClose={() => shell.setCommand(false)}
              icon={(k) => {
                const Icon = shell.plan.icons?.[k] ?? ICON[k];
                return <Icon size={20} />;
              }}
            />
          </DeckDialog>
          <DeckDialog
            open={!!shell.leaving}
            onClose={() => shell.setLeaving(null)}
            label={out ? out.title : c.unsavedTitle}
            className="dk-ask"
          >
            <h2>{out ? out.title : c.unsavedTitle}</h2>
            <p>
              {out
                ? out.body
                : fill(c.unsavedBody, {
                    page: own.label(key, shell.locale),
                    name: ws?.label ?? c.platform,
                  })}
            </p>
            <div>
              <button
                type="button"
                data-danger={asked?.signOut !== 'kept' || undefined}
                onClick={() => {
                  const run = shell.leaving?.run;
                  shell.setLeaving(null);
                  run?.();
                }}
              >
                {out ? words.out : c.unsavedLeave}
              </button>
              <button
                type="button"
                data-main
                /* Enter on a question must never throw work away. */
                data-focus-first=""
                onClick={() => shell.setLeaving(null)}
              >
                {out ? words.stay : c.unsavedStay}
              </button>
            </div>
          </DeckDialog>
          <ShortcutSheet
            shell={shell}
            groups={own.help.map(({ label, items }) => ({
              label: label ?? items[0]!,
              items,
            }))}
          />
        </div>
      </MotionConfig>
    </DeckContext.Provider>
  );
  /* The frame belongs to the workspace: its look changes in the same commit as its name. */
  return own.wears ? (
    <BrandScope
      page
      data-staff-brand-workspace={colour ? ws?.id : undefined}
      color={ws?.look?.color}
      cornerStyle={ws?.look?.cornerStyle}
      backgroundTone={ws?.look?.backgroundTone}
    >
      {/* The colour's family, for this frame and its pages alone. Without a colour of its own the workspace shows
          LIFTER's, so nothing that reads it is ever empty. */}
      <style>{family}</style>
      {frame}
    </BrandScope>
  ) : (
    frame
  );
}
