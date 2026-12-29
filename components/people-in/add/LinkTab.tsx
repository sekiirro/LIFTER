'use client';

/** A link the client fills in alone. The making, the messages, the copying and the last word are the approved ones of the
    Registration links page; only the way to them is this modal's. */
import { CircleAlert, LoaderCircle } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import {
  NOTE_MAX,
  type Link,
} from '../../../lib/platform-owner/registration-links';
import {
  moneyIn,
  useDraft,
  useExactCopy,
  useHandover,
  useIssue,
  useSay,
  useWords,
} from '../../po/links/logic';
import { copyFor } from '../../po/links/copy';
import { useMessages, Writer, WriterEnd } from '../../po/links/Message';
import { afterPaint } from '../../po/links/motion';
import { morph } from '../../po/links/move';
import { useBlock } from '../../po/links/parts';
import { Ready, ReadyEnd } from '../../po/links/Ready';
import { useData } from '../../po/links/store';
import { wordsFor } from '../words';
import { Agree, Sum, useShelf } from './Agree';
import { turn } from './motion';

export type Hold = {
  some: boolean;
  ask: () => boolean;
  back: (() => void) | null;
};

export function LinkTab({
  l,
  home,
  active,
  onHold,
  onClose,
}: {
  l: Locale;
  home: RefObject<HTMLElement | null>;
  active: boolean;
  /** `ask`: true when the modal may close. An address nobody has copied is asked about first. */
  onHold: (h: Hold) => void;
  onClose: () => void;
}) {
  const t = wordsFor(l);
  const { t: tl } = useWords();
  const c = copyFor(l);
  const { offers, status, block, hold, another, arrive } = useData();
  const draft = useDraft();
  const shelf = useShelf(offers, draft);
  const m = useMessages();
  const { say, region } = useSay();
  const stop = useBlock(block);
  const [step, setStep] = useState<'set' | 'ready' | 'message'>('set');
  const [made, setMade] = useState<Link | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [read, setRead] = useState(false);
  const [told, setTold] = useState('');
  const [asked, setAsked] = useState(false);
  const issue = useIssue(() => undefined);
  const { busy, trouble } = issue;

  const over = useCallback(() => {
    if (made) arrive(made);
    hold(false);
    setMade(null);
    setAddress(null);
    setStep('set');
    setRead(false);
    setTold('');
    setAsked(false);
    draft.fresh();
    shelf.clear();
    another();
  }, [made, arrive, hold, draft, shelf, another]);
  const leaving = useRef<'close' | 'again'>('close');
  const hand = useHandover(
    address,
    () => {
      if (leaving.current === 'again') turn(home.current, over, { x: -1 });
      else {
        onClose();
        setTimeout(over, 340);
      }
    },
    (fn) => morph(home.current, fn),
  );
  useExactCopy(address, '.rx-token');

  const go = (to: typeof step, change?: () => void, x = 1) => {
    turn(
      home.current,
      () => {
        change?.();
        setStep(to);
      },
      { x },
    );
    afterPaint(() =>
      home.current
        ?.querySelector<HTMLElement>('.ad-method:not([hidden]) [data-first]')
        ?.focus({ preventScroll: true }),
    );
  };
  const make = async () => {
    if (!draft.offer) {
      setAsked(true);
      home.current
        ?.querySelector<HTMLElement>(
          '.ad-method:not([hidden]) .ad-agree :is(input, .ad-choose)',
        )
        ?.focus();
      return;
    }
    hold(true);
    const r = await issue.run(draft);
    if (!r) return;
    go('ready', () => {
      setMade(r.link);
      setAddress(r.address);
    });
    say(tl.made);
  };
  const written = (change: () => void, saved: boolean) =>
    go(
      'ready',
      () => {
        change();
        setTold(saved ? c.saved : '');
      },
      -1,
    );

  const now = useRef<Hold>({ some: false, ask: () => true, back: null });
  const some = !!(draft.offer || draft.note || made);
  useEffect(() => {
    now.current = {
      some,
      ask: () => {
        if (busy) return false;
        leaving.current = 'close';
        if (step === 'message') {
          written(() => m.close(), false);
          return false;
        }
        if (step !== 'ready') return true;
        if (hand.taken) hand.leave();
        else morph(home.current, hand.asking ? hand.stay : hand.leave);
        return false;
      },
      back: step === 'message' ? () => written(() => m.close(), false) : null,
    };
  });
  const inside = step === 'message';
  useEffect(() => {
    onHold({
      some,
      ask: () => now.current.ask(),
      back: inside ? () => now.current.back?.() : null,
    });
  }, [some, inside, onHold]);

  const refocus = () =>
    afterPaint(() =>
      home.current
        ?.querySelector<HTMLElement>('.ad-method:not([hidden]) [data-first]')
        ?.focus({ preventScroll: true }),
    );

  return (
    <section
      className="ad-method"
      role="tabpanel"
      id="ad-panel-link"
      aria-labelledby="ad-tab-link"
      hidden={!active}
      data-step={step}
    >
      {region}
      <div className="ad-scroll">
        <div className={active ? 'ad-now' : undefined}>
          {step === 'set' ? (
            stop && status !== 'loading' ? (
              <div className="ad-empty lrs">
                <b>{stop.title}</b>
                <p>{stop.body}</p>
                {stop.actions}
              </div>
            ) : (
              <>
                <p className="ad-lead">{t.m.linkLead}</p>
                <Agree
                  draft={draft}
                  shelf={shelf}
                  l={l}
                  home={home}
                  loading={status === 'loading'}
                  bad={
                    asked && !draft.offer
                      ? shelf.name
                        ? 'length'
                        : 'package'
                      : null
                  }
                />
                <div className="ad-field ad-note" data-flip="note">
                  <div className="ad-label">
                    <label htmlFor="ad-note">{t.m.note}</label>
                    <small>{t.m.optional}</small>
                  </div>
                  <span className="ad-in">
                    <input
                      id="ad-note"
                      dir="auto"
                      value={draft.note}
                      maxLength={NOTE_MAX}
                      placeholder={t.m.noteHint}
                      autoComplete="off"
                      onChange={(e) => draft.setNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' || e.repeat) return;
                        e.preventDefault();
                        void make();
                      }}
                    />
                  </span>
                </div>
              </>
            )
          ) : step === 'ready' && made && address ? (
            <div className="ad-made lrs">
              <Ready
                link={made}
                address={address}
                hand={hand}
                m={m}
                read={read}
                onRead={() => setRead(true)}
                onSay={say}
                onWrite={(again) => go('message', () => m.write(!!again))}
              />
              {hand.taken ? (
                <button
                  type="button"
                  className="ad-text ad-again"
                  onClick={() => {
                    leaving.current = 'again';
                    hand.leave();
                  }}
                >
                  {t.m.newLink}
                </button>
              ) : null}
            </div>
          ) : step === 'message' && made && address && m.draft ? (
            <div className="ad-made lrs">
              <Writer m={m} link={made} address={address} />
            </div>
          ) : null}
        </div>
      </div>
      {step === 'set' ? (
        <>
          {trouble && trouble.kind !== 'pick' ? (
            <p className="ad-trouble" data-bad role="alert">
              <CircleAlert size={18} aria-hidden />
              <span>{trouble.text}</span>
            </p>
          ) : null}
          <footer className="ad-foot">
            <div className="ad-tells">
              <Sum draft={draft} l={l} />
            </div>
            <button
              type="button"
              className="ad-go"
              aria-busy={busy || undefined}
              aria-disabled={!!stop || undefined}
              onKeyDown={(e) => e.repeat && e.preventDefault()}
              onClick={() => !busy && !stop && void make()}
            >
              <span key={busy ? 'b' : 'a'}>
                {busy
                  ? t.m.making
                  : trouble?.kind === 'stale' && draft.offer
                    ? tl.makeLinkAt(
                        moneyIn(draft.offer.priceMinor, draft.offer.currency),
                      )
                    : t.m.makeLink}
              </span>
              {busy ? (
                <LoaderCircle className="ad-spin" size={18} aria-hidden />
              ) : null}
            </button>
          </footer>
        </>
      ) : (
        <div className="ad-last lrs">
          {step === 'ready' ? (
            <>
              <ReadyEnd
                hand={{
                  ...hand,
                  leave: () => {
                    leaving.current = 'close';
                    hand.leave();
                  },
                }}
                told={hand.fresh ? undefined : told || undefined}
                onStay={() => {
                  morph(home.current, hand.stay);
                  refocus();
                }}
                onCopy={() => {
                  if (!address) return;
                  void hand.copy('link', address).then((ok) => {
                    say(ok ? c.copiedLink : tl.copyBlocked);
                    if (!ok) refocus();
                  });
                }}
              />
            </>
          ) : m.draft ? (
            <WriterEnd m={m} onDone={written} />
          ) : null}
        </div>
      )}
    </section>
  );
}
