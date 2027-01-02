'use client';

/** The page's name with its mark, as on every LIFTER page, and the two figures that lead straight to their work. */
import {
  HandCoins,
  MessageCircleReply,
  RotateCw,
  UserRoundPlus,
  type LucideIcon,
} from 'lucide-react';
import { memo } from 'react';
import { useWhen } from '../day/bits';
import { yours, type Day } from '../day/model';
import { Face, Roll } from './bits';
import { Mark } from './Mark';
import { useLight, type Decide } from './decide';

/** Brings the work into view, stands on it, and lets its edge light up once. */
function goTo(part: string, on: string) {
  const root = document.querySelector<HTMLElement>(`[data-part='${part}']`);
  const el = root?.querySelector<HTMLElement>(on);
  if (!root || !el) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.scrollIntoView({
    block: 'nearest',
    behavior: still ? 'auto' : 'smooth',
  });
  el.focus({ preventScroll: true });
  root.removeAttribute('data-called');
  void root.offsetWidth;
  root.setAttribute('data-called', '');
}

export const Head = memo(function Head({
  d,
}: {
  d: Pick<Decide, 'day' | 'asking' | 'again'>;
}) {
  const { t, locale } = useLight();
  const { day } = d;
  const when = useWhen(day, locale);
  return (
    <header className="hm-head">
      <Mark />
      <div className="hm-name">
        <h1 tabIndex={-1}>{t.home}</h1>
        <p>
          <span>
            {when.day}
            {locale === 'ar' ? '، ' : ', '}
            {when.time}
          </span>
          <button
            type="button"
            className="hm-icon"
            aria-label={t.refresh}
            aria-disabled={d.asking}
            data-spin={d.asking || undefined}
            onClick={() => {
              if (!d.asking) void d.again();
            }}
          >
            <RotateCw size={15} aria-hidden />
          </button>
        </p>
      </div>
      <div className="hm-figs">
        <Yours you={day.you} missing={day.missing} />
        {day.team?.list.length === 0 ? null : <Theirs team={day.team} />}
      </div>
    </header>
  );
});

/** Where the figure leads, for whoever hears it. The words on it stay its name, so it can be called by them. */
const Leads = ({ children }: { children: string }) => (
  <span className="hm-sr">. {children}</span>
);

const Yours = memo(function Yours({
  you,
  missing,
}: Pick<Day, 'you' | 'missing'>) {
  const { t, locale } = useLight();
  const works = you?.works ?? 0;
  /* What the number is made of, each beside the sign its group has below. */
  const made = [
    missing.includes('approvals')
      ? [UserRoundPlus, t.late('approvals')]
      : you?.approvals
        ? [UserRoundPlus, t.regsN(you.approvals)]
        : null,
    missing.includes('payments')
      ? [HandCoins, t.late('payments')]
      : you?.payments
        ? [HandCoins, t.paysN(you.payments)]
        : null,
    works > 0 ? [MessageCircleReply, t.worksN(works)] : null,
  ].filter(Boolean) as [LucideIcon, string][];
  const n = yours({ you });
  const say = made.length
    ? made.map((m) => m[1]).join(locale === 'ar' ? '، ' : ', ')
    : n === null
      ? t.unknown
      : t.nothing;
  return (
    <button
      type="button"
      className="hm-fig"
      data-zero={!n || undefined}
      aria-disabled={!n || undefined}
      onClick={() => n && goTo('queue', '[data-stand]')}
    >
      <strong>{n === null ? <i aria-hidden>…</i> : <Roll n={n} />}</strong>
      <span>
        <b>{t.yours}</b>
        <small>
          {made.length
            ? made.map(([Icon, x]) => (
                <span key={x}>
                  <Icon size={15} strokeWidth={2.2} aria-hidden />
                  {x}
                </span>
              ))
            : say}
          <Leads>{t.goYours}</Leads>
        </small>
      </span>
    </button>
  );
});

const Theirs = memo(function Theirs({ team }: Pick<Day, 'team'>) {
  const { t } = useLight();
  const n = team?.waiting ?? null;
  const first = team?.list[0];
  const worst = first && first.oldest !== null ? first : null;
  const say =
    n === null
      ? t.unknown
      : worst
        ? t.worst(worst.oldest!, worst.name.split(' ')[0]!)
        : t.nothing;
  return (
    <button
      type="button"
      className="hm-fig"
      data-zero={!n || undefined}
      aria-disabled={!n || undefined}
      onClick={() => n && goTo('team', '[aria-pressed=true]')}
    >
      <strong>{n === null ? <i aria-hidden>…</i> : <Roll n={n} />}</strong>
      <span>
        <b>{t.team}</b>
        <small>
          {say}
          <Leads>{t.goTeam}</Leads>
        </small>
      </span>
      {/* The face of the longest wait, because the words name them. */}
      {worst && n ? <Face key={worst.id} c={worst} /> : null}
    </button>
  );
});
