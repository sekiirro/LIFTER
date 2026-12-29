'use client';

import { pageKeyAllowed, tellPageKeys } from '../deck/pageKeys';

/** Registration Links: a list, one button, one dialog that goes from package to link, and the story of each link. */
import {
  Link2,
  ArrowLeft,
  Ban,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  CopyPlus,
  Hourglass,
  PackageOpen,
  Plus,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useDeckContext } from '../deck/context';
import {
  NOTE_MAX,
  type Link,
} from '../../../lib/platform-owner/registration-links';
import {
  apart,
  lifeOf,
  nameOf,
  offerName,
  offerOf,
  oncePerPress,
  moneyIn,
  percent,
  useBack,
  useDraft,
  useExactCopy,
  useHandover,
  useIssue,
  useSay,
  useWords,
} from './logic';
import { afterPaint } from './motion';
import { GoTo, useBlock } from './parts';
import { useData, useNow } from './store';
import { copyFor } from './copy';
import { Dialog, SidePanel } from './Dialog';
import { History } from './History';
import { useMessages, Writer, WriterEnd } from './Message';
import { fly, morph } from './move';
import { Packages } from './Packages';
import { Payment } from './Payment';
import { Ready, ReadyEnd } from './Ready';
import { Money2, Once, Story } from './Story';
import { accentOf, PageMark, Price, Tile } from './ui';

type Step = 'pack' | 'terms' | 'ready' | 'message';

/** Only the maker, over the page that asked for one link: that page stays where it is, and is there again afterwards. */
export type Over = {
  /** Put away, with or without a link. */
  done: () => void;
  /** No link can be made now; this page says why. */
  stuck: () => void;
};

export function RegistrationLinks({
  start: asked,
  over,
}: {
  start?: string;
  over?: Over;
}) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const shell = useDeckContext()!;
  const now = useNow();
  const {
    offers,
    facts,
    room,
    allowance,
    block,
    status,
    blind,
    find,
    hold,
    another,
    arrive,
  } = useData();
  const rows = find.data?.items;
  const [open, setOpen] = useState(false);
  /* Sent here for one package: until its dialog stands, nothing else is shown. */
  const [coming, setComing] = useState(!!asked);
  const [step, setStep] = useState<Step>('pack');
  const [made, setMade] = useState<Link | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [read, setRead] = useState(false);
  const [told, setTold] = useState('');
  const [arrived, setArrived] = useState<{
    id: string;
    from: DOMRect | null;
  } | null>(null);
  const [detail, setDetail] = useState<Link | null>(null);
  const [showing, setShowing] = useState(false);
  const [walked, setWalked] = useState(false);
  /* Where the open one stands in the list. */
  const [spot, setSpot] = useState<{ at: number; n: number } | null>(null);
  const row = useRef<HTMLElement | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLHeadingElement>(null);
  const openedAt = useRef(0);
  const draft = useDraft();
  const m = useMessages();
  const { say, region } = useSay();
  const stop = useBlock(open ? null : block);

  const issue = useIssue(() => {
    /* Over another page the reason stands in the form: there is no notice behind it to read. */
    if (over) return;
    /* The last seat went while this was being filled in. */
    setOpen(false);
    hold(false);
    say(t.refused);
    setTimeout(() => notice.current?.focus({ preventScroll: true }), 300);
  });
  const { busy, working, trouble, clear } = issue;
  const lost = trouble?.kind === 'full' ? trouble.text : '';

  const put = useCallback(() => {
    const tile = box.current?.querySelector<HTMLElement>('[data-fly]');
    /* It goes to the list, so it is no longer here. */
    if (tile && made) tile.style.opacity = '0';
    setOpen(false);
    hold(false);
    if (made) {
      arrive(made);
      setArrived({
        id: made.id,
        from: tile?.getBoundingClientRect() ?? null,
      });
    }
  }, [made, arrive, hold]);
  /* Copied, refused or shared: the last line changes its size, and the dialog goes with it. */
  const hand = useHandover(
    address,
    put,
    useCallback((fn: () => void) => morph(box.current, fn), []),
  );
  useExactCopy(address, '.rx-token');

  const { like, fresh, pick } = draft;
  const begin = useCallback(
    (from?: Link, chosen = offers.length === 1 ? offers[0] : undefined) => {
      clear();
      another();
      hold(true);
      setMade(null);
      setArrived(null);
      setRead(false);
      setTold('');
      openedAt.current = performance.now();
      const same = from && offerOf(offers, from);
      if (from) like(from);
      else fresh(chosen);
      setStep(same || (!from && chosen) ? 'terms' : 'pack');
      setShowing(false);
      setOpen(true);
    },
    [clear, another, hold, like, fresh, offers],
  );
  /* The page behind appears once the dialog has fully come in, however long its first frame takes. */
  useEffect(() => {
    if (!coming || !open) return;
    void Promise.allSettled(
      (box.current?.getAnimations({ subtree: true }) ?? [])
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ).then(() => setComing(false));
  }, [coming, open]);
  const go = useCallback((to: Step, change?: () => void, back = false) => {
    morph(
      box.current,
      () => {
        change?.();
        setStep(to);
      },
      back ? 'back' : 'on',
    );
    if (to !== 'pack')
      afterPaint(() =>
        box.current
          ?.querySelector<HTMLElement>('[data-first]')
          ?.focus({ preventScroll: true }),
      );
  }, []);
  const make = async () => {
    /* The press that chose a package must not also make a link. */
    if (performance.now() - openedAt.current < 350) return;
    const r = await issue.run(draft);
    if (!r) return;
    go('ready', () => {
      setMade(r.link);
      setAddress(r.address);
    });
    say(t.made);
  };
  const latest = useRef({ make, m });
  useEffect(() => {
    latest.current = { make, m };
  });
  const write = useCallback(
    (another = false) => go('message', () => latest.current.m.write(another)),
    [go],
  );
  const written = useCallback(
    (change: () => void, saved: boolean) => {
      go(
        'ready',
        () => {
          change();
          setTold(saved ? c.saved : '');
        },
        true,
      );
    },
    [go, c],
  );

  const { asking, leave, stay, taken } = hand;
  const ask = useCallback(() => {
    if (busy) return;
    if (step === 'message') written(() => latest.current.m.close(), false);
    else if (step !== 'ready') {
      setOpen(false);
      hold(false);
    } else if (taken) leave();
    else morph(box.current, asking ? stay : leave);
  }, [busy, step, asking, taken, stay, leave, written, hold]);
  useBack(open || showing, () => (showing ? setShowing(false) : ask()));

  const refocus = () =>
    afterPaint(() =>
      box.current
        ?.querySelector<HTMLElement>('[data-first]')
        ?.focus({ preventScroll: true }),
    );

  const ready = status !== 'loading';
  const can = !block && ready && !blind;
  const stuck = !!over && ready && !can && !open;
  const upTo = useRef(over);
  useEffect(() => {
    upTo.current = over;
  });
  useEffect(() => {
    if (stuck) upTo.current?.stuck();
  }, [stuck]);
  const goBack = () => {
    over?.done();
    /* The step this dialog added for the browser's Back goes with it. */
    setTimeout(() => {
      if ((history.state as { lrs?: boolean } | null)?.lrs) history.back();
    }, 60);
  };
  /* Once: closing the dialog must not open it again. A package that is not on sale any more leaves the choice open. */
  const awaited = useRef(asked);
  useEffect(() => {
    const id = awaited.current;
    if (!id || !can) return;
    awaited.current = undefined;
    begin(
      undefined,
      offers.find((o) => o.versionId === id),
    );
  }, [can, begin, offers]);
  useEffect(() => {
    if (over || !ready || open || showing) return;
    return tellPageKeys(t.title, [
      ...(can ? [[t.newLink, ['N']] as const] : []),
      ...(rows?.length ? [[t.search, ['/']] as const] : []),
    ]);
  }, [over, t, ready, can, open, showing, rows?.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (over || open || !can || e.shiftKey || !pageKeyAllowed(e)) return;
      if (e.key.toLowerCase() !== 'n' && e.code !== 'KeyN') return;
      e.preventDefault();
      begin();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [over, open, can, begin]);

  const show = useCallback((l: Link, from: HTMLElement | null) => {
    row.current =
      from ?? document.querySelector<HTMLElement>(`.rx-row[data-id="${l.id}"]`);
    const all = [...document.querySelectorAll<HTMLElement>('.rx-row')];
    const at = all.findIndex((r) => r.dataset.id === l.id);
    setSpot(at < 0 ? null : { at, n: all.length });
    setWalked(false);
    setDetail(l);
    setShowing(true);
  }, []);

  /* Up and down the list as it stands. */
  const place = (id: string) => {
    const all = [...document.querySelectorAll<HTMLElement>('.rx-row')].map(
      (r) => r.dataset.id!,
    );
    const at = all.indexOf(id);
    return { all, at };
  };
  const walk = (by: 1 | -1) => {
    if (!detail) return;
    const { all, at } = place(detail.id);
    const next = rows?.find((l) => l.id === all[at + by]);
    if (!next) return;
    flushSync(() => {
      setWalked(true);
      setDetail(next);
      setSpot({ at: at + by, n: all.length });
    });
    row.current = document.querySelector<HTMLElement>(
      `.rx-row[data-id="${next.id}"]`,
    );
    row.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  const offer = draft.offer;
  const seats = room?.limit == null ? null : room.limit - room.used;
  const today = allowance.limit - allowance.used;
  const wait = stop && 'wait' in stop ? stop.wait : null;
  const few =
    block || !facts
      ? wait
      : seats !== null && seats <= 5
        ? t.seatsLeft(seats)
        : today <= 5
          ? t.todayLeft(today)
          : null;
  const next = facts?.next ?? null;
  const nextLeft = next ? apart(next.valid_until, now) : null;
  const waiting = facts?.waiting ?? 0;
  const Icon =
    block === 'full'
      ? Users
      : block === 'daily'
        ? Hourglass
        : block === 'off'
          ? Ban
          : PackageOpen;
  const head = {
    pack: [c.choose, c.chooseSub],
    terms: [c.terms, c.termsSub],
    ready: [c.ready, c.readySub],
    message: [c.editTitle, c.editSub],
  }[step] as [string, string];
  const story = detail
    ? (rows?.find((l) => l.id === detail.id) ??
      (next?.id === detail.id ? next : detail))
    : null;
  const comma = locale === 'ar' ? '،' : ',';
  const Root = over ? 'div' : 'main';
  return (
    <Root
      className="rx lrs"
      data-over={over ? '' : undefined}
      lang={shell.locale}
      data-coming={(coming && (!ready || can)) || undefined}
    >
      {region}
      <header className="rx-top">
        <PageMark life={next ? Math.max(0.06, lifeOf(next, now)) : 0} />
        <div className="rx-top-says">
          <h1>{t.title}</h1>
          <div className="rx-facts">
            {!facts && !blind ? (
              <span className="rx-bone" />
            ) : facts?.counts.all ? (
              <>
                <span>{c.openNow(facts.counts.open)}</span>
                {next && nextLeft ? (
                  <button
                    type="button"
                    className="rx-fact"
                    data-soon={nextLeft.all < 60 || undefined}
                    onClick={() => show(next, null)}
                  >
                    <Hourglass size={14} aria-hidden />
                    {c.nextEnds(t.left(nextLeft.h, nextLeft.m))}
                    <ChevronRight size={15} className="dk-flip" aria-hidden />
                  </button>
                ) : null}
                {waiting ? (
                  <GoTo page="approvals" className="rx-fact">
                    {c.waitingNow(waiting)}
                    <ChevronRight size={15} className="dk-flip" aria-hidden />
                  </GoTo>
                ) : null}
              </>
            ) : (
              <span>{c.lead}</span>
            )}
          </div>
        </div>
        <div className="rx-top-end">
          {few ? <span className="rx-few">{few}</span> : null}
          <button
            ref={start}
            type="button"
            className="rx-btn"
            data-main
            aria-disabled={!can || undefined}
            aria-label={c.create}
            data-tip={
              block === 'full'
                ? c.full
                : block === 'daily'
                  ? c.capped
                  : stop?.title
            }
            data-tip-key={can ? 'N' : undefined}
            data-tour="sales-links-create"
            onClick={() => (can ? begin() : notice.current?.focus())}
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden />
            <span>{c.create}</span>
            <span>{c.createShort}</span>
          </button>
        </div>
      </header>
      {stop ? (
        <section className="rx-stop" data-why={block}>
          <span className="rx-stop-mark" aria-hidden>
            <Icon size={20} />
          </span>
          <div>
            <h2 ref={notice} tabIndex={-1}>
              {stop.title}
            </h2>
            <p>
              {lost ? `${lost} ` : ''}
              {stop.body}
            </p>
          </div>
          {stop.actions.length ? (
            <div className="rx-stop-end">{stop.actions}</div>
          ) : null}
        </section>
      ) : null}
      <History
        arrived={arrived}
        on={showing || detail ? (detail?.id ?? null) : null}
        onOpen={show}
        onAgain={can ? begin : undefined}
        onCreate={can ? () => begin() : undefined}
      />

      <SidePanel
        open={showing}
        step={
          spot && spot.n > 1 ? (
            <div className="rx-side-step">
              <span>{c.ofAll(spot.at + 1, spot.n)}</span>
              <button
                type="button"
                className="rx-icon"
                aria-label={c.prevLink}
                disabled={!spot.at}
                onClick={() => walk(-1)}
              >
                <ChevronUp size={18} aria-hidden />
              </button>
              <button
                type="button"
                className="rx-icon"
                aria-label={c.nextLink}
                disabled={spot.at === spot.n - 1}
                onClick={() => walk(1)}
              >
                <ChevronDown size={18} aria-hidden />
              </button>
            </div>
          ) : null
        }
        label={t.detail}
        lead={
          story ? (
            <Tile
              name={story.name_en}
              days={story.duration_days}
              months={story.duration_months}
              data-fly
            />
          ) : null
        }
        title={story ? <bdi>{nameOf(story)}</bdi> : ''}
        sub={
          story
            ? [
                t.term(story.duration_days, story.duration_months),
                story.market && (t.market[story.market] ?? story.market),
                story.commission_rate_bp != null &&
                  c.commission(percent(story.commission_rate_bp)),
              ]
                .filter(Boolean)
                .join(`${comma} `)
            : null
        }
        onOpen={(panel, home) =>
          fly(
            row.current?.querySelector('.rx-tile'),
            panel.querySelector<HTMLElement>('[data-fly]'),
            {
              still: { moving: panel, home },
              duration: 540,
              delay: 40,
              into: 'solid',
            },
          )
        }
        onClose={() => setShowing(false)}
        onGone={() => setDetail(null)}
        foot={
          story ? (
            <>
              <Money2 link={story} />
              <Once />
              {can && detail ? (
                <button
                  type="button"
                  className="rx-btn"
                  onClick={() => begin(detail)}
                >
                  <CopyPlus size={17} aria-hidden />
                  {t.again}
                </button>
              ) : null}
            </>
          ) : null
        }
      >
        {story ? (
          <>
            <Story key={story.id} link={story} here={walked} />
          </>
        ) : null}
      </SidePanel>

      <Dialog
        open={open}
        label={head[0]}
        box={box}
        wide={step === 'message'}
        onAsk={ask}
        onGone={() => {
          setAddress(null);
          m.close();
          if (over) return goBack();
          /* Opened with a key, there was nothing to go back to. */
          const at = document.activeElement;
          if (at === document.body || box.current?.contains(at))
            start.current?.focus({ preventScroll: true });
        }}
        head={
          <>
            {step === 'message' ? (
              <button
                type="button"
                className="rx-icon"
                aria-label={t.cancel}
                onClick={ask}
              >
                <ArrowLeft size={18} className="dk-flip" aria-hidden />
              </button>
            ) : null}
            <div key={step}>
              <h2>{head[0]}</h2>
              <p>{head[1]}</p>
            </div>
          </>
        }
        foot={
          step === 'terms' ? (
            <footer className="rx-end">
              <p>{t.outside}</p>
              <button
                type="button"
                className="rx-btn"
                disabled={busy}
                onClick={ask}
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                form="rx-form"
                className="rx-btn"
                data-main
                data-first
                data-busy={busy || undefined}
                aria-disabled={busy || undefined}
                onKeyDown={oncePerPress}
              >
                <span className="rx-make">
                  {/* After a change the button itself says which price it is a yes to. */}
                  <span>
                    {trouble?.kind === 'stale' && offer
                      ? t.makeLinkAt(moneyIn(offer.priceMinor, offer.currency))
                      : t.makeLink}
                  </span>
                  <span aria-hidden={!busy}>
                    <i className="rx-spin" aria-hidden />
                    {working ? c.creating : ''}
                  </span>
                </span>
              </button>
            </footer>
          ) : step === 'ready' ? (
            <ReadyEnd
              hand={{ ...hand, leave: ask }}
              told={hand.fresh ? undefined : told || undefined}
              onStay={() => {
                morph(box.current, stay);
                refocus();
              }}
              onCopy={() => {
                if (!address) return;
                void hand.copy('link', address).then((ok) => {
                  say(ok ? c.copiedLink : t.copyBlocked);
                  if (!ok) refocus();
                });
              }}
            />
          ) : step === 'message' && m.draft ? (
            <WriterEnd m={m} onDone={written} />
          ) : null
        }
      >
        {step === 'pack' ? (
          <div className="rx-step" data-step="pack">
            <Packages
              offers={offers}
              chosen={offer}
              most={facts?.most ?? null}
              onPick={(id) => {
                openedAt.current = performance.now();
                go('terms', () => pick(id));
              }}
            />
          </div>
        ) : step === 'terms' && offer ? (
          <form
            id="rx-form"
            className="rx-step"
            data-step="terms"
            inert={busy}
            onSubmit={(e) => {
              e.preventDefault();
              void make();
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              /* Enter inside a field finishes the field; with Ctrl or Command it makes the link. */
              if ((e.target as HTMLElement).tagName !== 'INPUT') return;
              e.preventDefault();
              (e.target as HTMLElement).blur();
              if (e.metaKey || e.ctrlKey)
                afterPaint(() => void latest.current.make());
            }}
          >
            <button
              type="button"
              className="rx-chosen"
              data-flip="pack"
              data-accent={accentOf(offer.nameEn)}
              disabled={offers.length < 2}
              onClick={() => go('pack', undefined, true)}
            >
              {offers.length > 1 ? (
                <span className="sr-only">{c.change} </span>
              ) : null}
              {over ? (
                /* The same mark and the same words as on the page behind: this is the package that was chosen there. */
                <>
                  <span className="rx-seal" aria-hidden>
                    <Link2 size={20} strokeWidth={2.4} />
                  </span>
                  <span className="rx-chosen-name">
                    <span>
                      <bdi>{offer.tier[locale] || offerName(offer)}</bdi>{' '}
                      {t.term(offer.durationDays, offer.durationMonths)}
                    </span>
                    {offer.tier[locale] &&
                    offer.tier[locale] !== offerName(offer) ? (
                      <small>
                        <bdi>{offerName(offer)}</bdi>
                      </small>
                    ) : null}
                    {offer.lastDay ? (
                      <small>{c.lastDay(offer.lastDay)}</small>
                    ) : null}
                  </span>
                  <span className="rx-chosen-price">
                    <Price minor={offer.priceMinor} currency={offer.currency} />
                  </span>
                </>
              ) : (
                <>
                  <Tile
                    name={offer.nameEn}
                    days={offer.durationDays}
                    months={offer.durationMonths}
                  />
                  <span className="rx-chosen-name">
                    <bdi>{offerName(offer)}</bdi>
                    <small>
                      {/* An offer with a name of its own still says which level it is. */}
                      {offer.tier[locale] &&
                      offer.tier[locale] !== offerName(offer)
                        ? `${offer.tier[locale]} `
                        : ''}
                      {t.term(offer.durationDays, offer.durationMonths)}
                      {offer.market
                        ? `${comma} ${t.market[offer.market] ?? offer.market}`
                        : ''}
                    </small>
                  </span>
                  <span className="rx-chosen-price">
                    <Price minor={offer.priceMinor} currency={offer.currency} />
                    {offer.commissionBp !== null ? (
                      <small data-hint={c.commissionWhy}>
                        {c.commission(percent(offer.commissionBp))}
                      </small>
                    ) : null}
                  </span>
                </>
              )}
              {offers.length > 1 ? (
                over ? (
                  <span className="rx-swap-word" aria-hidden>
                    {c.changeShort}
                    <ChevronsUpDown size={15} />
                  </span>
                ) : (
                  <ChevronsUpDown size={17} aria-hidden />
                )
              ) : null}
            </button>
            {/* A new price is told where the price stands. */}
            {trouble?.kind === 'stale' ? (
              <p className="rx-note-line" data-warn role="alert">
                <TriangleAlert size={17} aria-hidden />
                <span>{trouble.text}</span>
              </p>
            ) : null}
            <Payment draft={draft} change={(fn) => morph(box.current, fn)} />
            <label className="rx-note" data-flip="note">
              <span>
                {t.note}
                <small>{shell.plan.whole ? c.optional : c.optionalGym}</small>
              </span>
              <input
                value={draft.note}
                maxLength={NOTE_MAX}
                placeholder={t.noteHint}
                autoComplete="off"
                dir="auto"
                onChange={(e) => draft.setNote(e.target.value)}
              />
            </label>
            {trouble &&
            trouble.kind !== 'stale' &&
            (over || trouble.kind !== 'full') ? (
              <p className="rx-note-line" data-warn role="alert">
                <TriangleAlert size={17} aria-hidden />
                <span>{trouble.text}</span>
              </p>
            ) : null}
          </form>
        ) : step === 'ready' && made && address ? (
          <Ready
            link={made}
            level={
              over ? offer?.tier[locale] || made[`name_${locale}`] : undefined
            }
            address={address}
            hand={hand}
            m={m}
            read={read}
            onRead={() => setRead(true)}
            onSay={say}
            onWrite={write}
          />
        ) : step === 'message' && made && address && m.draft ? (
          <Writer m={m} link={made} address={address} />
        ) : null}
      </Dialog>
    </Root>
  );
}
