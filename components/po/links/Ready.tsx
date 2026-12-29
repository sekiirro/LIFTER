'use client';

/** The link, made. Everything here can be used from the first frame; the motion only decorates it. */
import {
  Copy,
  Eye,
  EyeOff,
  Link2,
  PencilLine,
  Plus,
  Share2,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { Link } from '../../../lib/platform-owner/registration-links';
import { lifeOf, moment, nameOf, useWords, type Handover } from './logic';
import { ByHand, First } from './parts';
import { useNow } from './store';
import { play } from './motion';
import { Address } from './Address';
import { copyFor } from './copy';
import {
  LANGS,
  messageText,
  partsOfAddress,
  Reading,
  type Messages,
} from './Message';
import { lit, OUT } from './move';
import { ORIGINAL } from './template';
import { accentOf, CopyButton, Price, Seg, Sign, Tile } from './ui';

export function Ready({
  link,
  level,
  address,
  hand,
  m,
  read,
  onRead,
  onSay,
  onWrite,
}: {
  link: Link;
  /** The level's name, when the page behind already speaks of the package that way. */
  level?: string;
  address: string;
  hand: Handover;
  m: Messages;
  /** Its letters have been seen once: coming back from the message does not play them again. */
  read: boolean;
  onRead: () => void;
  onSay: (text: string) => void;
  onWrite: (another?: boolean) => void;
}) {
  const { t, locale, wsName } = useWords();
  const c = copyFor(locale);
  const now = useNow();
  const [shown, setShown] = useState(!read);
  /* Once someone has chosen what to see, it stays that way. */
  const [chose, setChose] = useState(false);
  const url = useRef<HTMLDivElement>(null);
  const says = useRef<HTMLDivElement>(null);
  const body = m.chosen[m.lang];
  const take = (which: 'link' | 'message') =>
    void hand
      .copy(
        which,
        which === 'link'
          ? address
          : messageText(body, link, m.lang, wsName, address),
      )
      .then((ok) => {
        onSay(
          ok
            ? which === 'link'
              ? c.copiedLink
              : c.copiedMessage
            : t.copyBlocked,
        );
        if (ok) lit(which === 'link' ? url.current : says.current);
      });
  const turn = (fn: () => void) => {
    fn();
    const p = says.current?.querySelector('p');
    if (p)
      play(
        p,
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260, easing: OUT },
      );
  };
  const comma = locale === 'ar' ? '،' : ',';
  return (
    <div className="rx-step" data-step="ready">
      <section
        className="rx-pass"
        data-flip="pack"
        data-accent={accentOf(link.name_en)}
        aria-label={t.address}
      >
        <div className="rx-pass-top">
          {level ? (
            <span className="rx-seal" data-fly aria-hidden>
              <Link2 size={20} strokeWidth={2.4} />
            </span>
          ) : (
            <Tile
              name={link.name_en}
              days={link.duration_days}
              months={link.duration_months}
              data-fly
            />
          )}
          <span className="rx-pass-name">
            {level ? (
              <span>
                <bdi>{level}</bdi>{' '}
                {t.term(link.duration_days, link.duration_months)}
              </span>
            ) : (
              <bdi>{nameOf(link)}</bdi>
            )}
            <small>
              {level ? (
                <>
                  <Price minor={link.price_minor} currency={link.currency} />
                  {level === nameOf(link) ? null : (
                    <>
                      {`${comma} `}
                      <bdi>{nameOf(link)}</bdi>
                    </>
                  )}
                </>
              ) : link.note ? (
                <bdi>{link.note}</bdi>
              ) : (
                `${t.term(link.duration_days, link.duration_months)}${link.market ? `${comma} ${t.market[link.market] ?? link.market}` : ''}`
              )}
            </small>
          </span>
          <span className="rx-pass-ends">
            <Sign is="valid" life={lifeOf(link, now) * 100} />
            {c.works(moment(link.valid_until, now, locale))}
          </span>
        </div>
        <div className="rx-url">
          <div ref={url} className="rx-url-says" dir="ltr">
            <span lang="en">{partsOfAddress(address).host}</span>
            <Address
              address={address}
              shown={shown}
              label={t.address}
              onRead={() => {
                onRead();
                if (!chose) setShown(false);
              }}
            />
          </div>
          <button
            type="button"
            className="rx-icon"
            aria-pressed={shown}
            aria-label={shown ? t.conceal : t.reveal}
            data-hint={shown ? c.hide : c.show}
            onClick={() => {
              setChose(true);
              setShown((v) => !v);
            }}
          >
            <span className="rx-swap" data-on={shown || undefined} aria-hidden>
              <Eye size={18} />
              <EyeOff size={18} />
            </span>
          </button>
        </div>
        {hand.problem === 'blocked' ? (
          <ByHand
            address={address}
            onTook={() => {
              hand.tookByHand();
              onSay(t.copied);
            }}
          />
        ) : (
          <div className="rx-take">
            <CopyButton
              className="rx-btn"
              data-main
              data-first
              done={hand.fresh === 'link'}
              label={t.copy}
              doneLabel={t.copied}
              onClick={() => take('link')}
            />
            <button
              type="button"
              className="rx-btn"
              onClick={() =>
                void hand.share({
                  text: messageText(body, link, m.lang, wsName, address),
                })
              }
            >
              <Share2 size={17} aria-hidden />
              {t.share}
            </button>
          </div>
        )}
        {hand.problem === 'noShare' || hand.problem === 'stopped' ? (
          <p className="rx-note-line" role="status">
            {hand.problem === 'noShare' ? t.shareOff : t.shareStopped}
          </p>
        ) : null}
      </section>

      {/* While the question is open, only the address and its answers take part. */}
      <section className="rx-msg" aria-label={c.message} inert={hand.asking}>
        <div className="rx-msg-top">
          <h3>{c.message}</h3>
          <Seg<Locale>
            calm
            label={t.messageLang}
            value={m.lang}
            onChange={(l) => turn(() => m.setLang(l))}
            options={LANGS}
          />
        </div>
        {m.list.length ? (
          <div className="rx-which" role="radiogroup" aria-label={c.which}>
            {[ORIGINAL, ...m.list].map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={x.id === m.chosen.id}
                onClick={() => turn(() => m.choose(x.id))}
              >
                <bdi>{x === ORIGINAL ? c.original : x.name}</bdi>
              </button>
            ))}
            <button
              type="button"
              data-new
              aria-label={c.newMessage}
              data-hint={c.newMessage}
              onClick={() => onWrite(true)}
            >
              <Plus size={16} aria-hidden />
            </button>
          </div>
        ) : null}
        <div
          ref={says}
          className="rx-says"
          data-flip="says"
          lang={m.lang}
          dir={m.lang === 'ar' ? 'rtl' : 'ltr'}
        >
          <p>
            <Reading
              body={body}
              link={link}
              address={address}
              lang={m.lang}
              full={shown && chose}
            />
          </p>
        </div>
        <div className="rx-msg-acts">
          <CopyButton
            className="rx-btn"
            done={hand.fresh === 'message'}
            label={t.copyMessage}
            doneLabel={t.copied}
            onClick={() => take('message')}
          />
          <button
            type="button"
            className="rx-text-btn"
            data-write
            onClick={() => onWrite()}
          >
            <PencilLine size={16} aria-hidden />
            {c.edit}
          </button>
        </div>
      </section>
    </div>
  );
}

/** The two halves of a link: apart when it is about to be lost, joined when it is held. */
const Halves = () => (
  <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden>
    <circle cx="22" cy="22" r="22" />
    <circle cx="22" cy="22" r="21" pathLength={1} />
    <g>
      <path d="M20 16.500h-3.200a5.500 5.500 0 0 0 0 11h3.200" />
    </g>
    <g>
      <path d="M24 16.500h3.200a5.500 5.500 0 0 1 0 11H24" />
    </g>
    <path data-gap d="M22 11.500v2.600M22 29.900v2.600" />
    <path data-bar d="M17.500 22h9" pathLength={1} />
    <g data-tick>
      <circle cx="35" cy="35" r="8.500" />
      <path d="m31.300 35.200 2.600 2.600 4.800-5.200" pathLength={1} />
    </g>
  </svg>
);

/**
 * The last word of the dialog. Until the address is copied it is one quiet line. Leaving without it turns that line into
 * a red question; copying turns it green. Both are the same piece in another mood, so one can become the other.
 */
export function ReadyEnd({
  hand,
  told,
  onStay,
  onCopy,
}: {
  hand: Handover;
  /** Something that has just been done, said here once. */
  told?: string;
  onStay: () => void;
  /** The way out that loses nothing. */
  onCopy: () => void;
}) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const { asking, took } = hand;
  /* It came out of the question, so the hand is still here: the way out takes the focus. */
  const [asked, setAsked] = useState(false);
  if (asking && !asked) setAsked(true);
  if (asking || took)
    return (
      <div
        className="rx-last"
        data-mood={asking ? 'lost' : 'held'}
        role={asking ? 'alertdialog' : 'status'}
        aria-labelledby={asking ? 'rx-last-title' : undefined}
        aria-describedby={asking ? 'rx-last-why' : undefined}
      >
        <Halves key={asking ? 'lost' : took} />
        <div key={`says-${asking ? 'lost' : took}-${told ?? ''}`}>
          <strong id="rx-last-title">
            {asking
              ? c.leaveTitle
              : took === 'link'
                ? c.gotLink
                : took === 'message'
                  ? c.gotMessage
                  : c.gotOther}
          </strong>
          <p id="rx-last-why">{asking ? c.leaveBody : (told ?? c.gotBody)}</p>
        </div>
        {asking ? (
          <div className="rx-last-acts">
            <button
              type="button"
              className="rx-text-btn"
              data-danger
              onClick={hand.goAnyway}
            >
              {c.leaveGo}
            </button>
            <button type="button" className="rx-btn" onClick={onStay}>
              {t.stay}
            </button>
            <First className="rx-btn" data-main onClick={onCopy}>
              <Copy size={18} aria-hidden />
              {t.copy}
            </First>
          </div>
        ) : asked ? (
          <First className="rx-btn" data-done onClick={hand.leave}>
            {t.done}
          </First>
        ) : (
          <button
            type="button"
            className="rx-btn"
            data-done
            onClick={hand.leave}
          >
            {t.done}
          </button>
        )}
      </div>
    );
  return (
    <footer className="rx-end">
      <p
        key={told ?? ''}
        className="rx-safe"
        data-safe={!!told || undefined}
        role={told ? 'status' : undefined}
      >
        {told ? (
          <ShieldCheck size={18} aria-hidden />
        ) : (
          <TriangleAlert size={18} aria-hidden />
        )}
        <span>{told ?? t.once}</span>
      </p>
      <button type="button" className="rx-btn" onClick={hand.leave}>
        {t.done}
      </button>
    </footer>
  );
}
