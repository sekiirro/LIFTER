'use client';

/** What comes next. The way to a gap is a way, not an act; only a complete person can be added. */
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  Copy,
  Hourglass,
  LoaderCircle,
  UserPlus,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { moneyIn } from '../po/links/logic';
import { goTo } from './Facts';
import { useKeys } from './keys';
import { firstName } from './model';
import type { Newcomer } from './store';
import { wordsFor } from './words';

export function Act({ who, l }: { who: Newcomer; l: Locale }) {
  const t = wordsFor(l);
  const { missing, state } = who;
  const { offer, plan } = who.draft;
  const due = offer ? moneyIn(plan.parts[0]!.amount, offer.currency) : '';
  const first = firstName(who.person.name);
  useKeys(t.title, [[t.addKey, ['Ctrl', 'Enter']]], {
    go: () => (missing.length ? goTo(missing[0]!) : void who.save()),
  });
  const On = l === 'ar' ? ArrowLeft : ArrowRight;
  const busy = state.name === 'saving' || state.name === 'unsure';
  const names = missing.map((m) =>
    m === 'package' ? t.thePackage : t.fact[m],
  );
  /* The first gap has a name, the others are counted: this is a way, not a list. */
  const said =
    names.length > 2
      ? `${names[0]}${t.more(names.length - 1)}`
      : names.join(t.and);
  return (
    <div className="pi-act" data-ready={!missing.length || undefined}>
      {state.name === 'failed' || state.name === 'unsure' ? (
        <p
          className="pi-trouble"
          role="alert"
          data-wait={state.name === 'unsure' || undefined}
        >
          <CircleAlert size={18} aria-hidden />
          <span>
            {state.name === 'unsure' ? (
              <>
                <b>{t.lost}</b> {t.lostSub}
              </>
            ) : state.why === 'gone' ? (
              t.gone
            ) : (
              t.notFound
            )}
          </span>
        </p>
      ) : null}
      <p className="pi-wait">
        <Hourglass size={20} aria-hidden />
        <b>{t.willWait}</b>
        <span>{offer ? t.firstLater(due) : t.noMoney}</span>
      </p>
      {missing.length ? (
        <button
          type="button"
          className="pi-gap"
          onClick={() => goTo(missing[0]!)}
        >
          <small>{t.missing}</small>
          <span>{said}</span>
          <On size={20} aria-hidden />
        </button>
      ) : (
        <button
          type="button"
          className="pi-go"
          aria-busy={busy || undefined}
          onClick={() => void who.save()}
        >
          {busy ? (
            <LoaderCircle className="pi-spin" size={20} aria-hidden />
          ) : (
            <UserPlus size={20} aria-hidden />
          )}
          <span>{busy ? t.adding(first) : t.add(first)}</span>
        </button>
      )}
    </div>
  );
}

/** The same person, a moment later: what is true now, and the two things only the owner can do. */
export function After({ who, l }: { who: Newcomer; l: Locale }) {
  const t = wordsFor(l);
  const head = useRef<HTMLParagraphElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  if (who.state.name !== 'saved') return null;
  const to = who.port.approval(who.state.id);
  const { offer, plan } = who.draft;
  return (
    <div className="pi-after">
      <p ref={head} tabIndex={-1} className="pi-wait" role="status">
        <Hourglass size={20} aria-hidden />
        <b>{t.waiting(firstName(who.person.name))}</b>
        <span>
          {who.state.late ? `${t.found}. ` : ''}
          {offer
            ? t.notYet(moneyIn(plan.parts[0]!.amount, offer.currency))
            : null}
        </span>
      </p>
      {/* What can't be seen again comes first; then the act that records money. */}
      {who.copied ? null : (
        <>
          <p className="pi-hand">{t.copyFirst}</p>
          <button
            type="button"
            className="pi-go"
            onClick={() => void who.copy()}
          >
            <Copy size={20} aria-hidden />
            <span>{t.copySign}</span>
          </button>
        </>
      )}
      <a
        className={who.copied ? 'pi-go' : 'pi-gap'}
        data-centre={!who.copied || undefined}
        href={to}
      >
        <Check size={20} aria-hidden />
        <span>{t.approve}</span>
      </a>
      <p className="sr-only" aria-live="polite">
        {who.copied ? t.copied : ''}
      </p>
      <button type="button" className="pi-more" onClick={who.fresh}>
        <UserPlus size={18} aria-hidden />
        {t.addAnother}
      </button>
    </div>
  );
}
