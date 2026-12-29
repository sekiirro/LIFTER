'use client';

/** The title, LIFTER's share, what a client reads, and the empty page. */
import { BookOpenText, LockKeyhole, PackageOpen, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { lines, shareOf, textOf, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { Money, wordsFor, type Words } from './words';

/** Three lengths of one level: the page's own mark. */
const Mark = () => (
  <span className="of-mark" aria-hidden>
    <svg viewBox="0 0 52 52" width="52" height="52">
      <rect x="29" y="14" width="10" height="7" rx="2.5" opacity="0.45" />
      <rect x="22" y="23" width="17" height="7" rx="2.5" opacity="0.7" />
      <rect x="13" y="32" width="26" height="7" rx="2.5" />
    </svg>
  </span>
);
export function Head({
  desk,
  t,
  children,
}: {
  desk: Desk;
  t: Words;
  children?: ReactNode;
}) {
  return (
    <header className="of-head">
      <Mark />
      <h1 tabIndex={-1}>{t.title}</h1>
      <div className="of-head-end">
        {children}
        {desk.lists.length > 1 ? (
          <div className="of-lists" role="group" aria-label={t.lists}>
            {desk.lists.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-pressed={x.key === desk.key}
                onClick={() => desk.show(x.key)}
              >
                {t[x.market]} <small dir="ltr">{x.currency}</small>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </header>
  );
}
/** Opened on purpose, beside its own button, and shut again as soon as anything else is chosen: the caller may be looking. */
export function Share({ desk, l }: { desk: Desk; l: Locale }) {
  const t = wordsFor(l);
  const at = `${desk.key}|${desk.a?.id}|${desk.b?.id}`;
  const [open, setOpen] = useState('');
  const on = open === at;
  const box = useRef<HTMLDivElement>(null);
  const key = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!on) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen('');
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen('');
      key.current?.focus();
    };
    const gone = () => setOpen('');
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc, true);
    document.addEventListener('visibilitychange', gone);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc, true);
      document.removeEventListener('visibilitychange', gone);
    };
  }, [on]);
  if (!desk.a) return null;
  return (
    <div className="of-share" ref={box}>
      <button
        ref={key}
        type="button"
        className="of-share-key"
        aria-expanded={on}
        aria-controls={on ? id : undefined}
        onClick={() => setOpen(on ? '' : at)}
      >
        <LockKeyhole size={16} aria-hidden />
        {t.share}
      </button>
      {on ? (
        <section id={id} className="of-secret" aria-label={t.shareTitle}>
          <header>
            <h2>{t.shareTitle}</h2>
            <p>{t.shareOwn}</p>
            <button
              type="button"
              aria-label={t.close}
              onClick={() => {
                setOpen('');
                key.current?.focus();
              }}
            >
              <X size={18} aria-hidden />
            </button>
          </header>
          <dl>
            {desk.pair.map((o, i) =>
              o ? (
                <div key={i} data-hand={i === desk.hand || undefined}>
                  <dt>
                    <span>
                      <bdi>{desk.shelf.levels[o.level]}</bdi> {t.length(o.days)}
                      {o.season
                        ? `${l === 'ar' ? '،' : ','} ${t.offerPrice}`
                        : ''}
                    </span>
                    <small>
                      {t.shareFrom('')}
                      <Money minor={o.minor} currency={o.currency} />
                    </small>
                  </dt>
                  <dd>
                    <Money minor={shareOf(o)} currency={o.currency} />
                  </dd>
                </div>
              ) : null,
            )}
          </dl>
        </section>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------- what a client reads */
function Lines({
  all,
  lang,
  only,
  head,
  t,
}: {
  all: string[];
  lang: string;
  only: boolean;
  head: ReactNode;
  t: Words;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const long = all.length > 6 || all.join('').length > 360;
  return (
    <div className="of-lines">
      <h3>
        {head}
        {only ? <small>{t.only[lang as Locale]}</small> : null}
      </h3>
      <div
        id={id}
        className="of-read"
        lang={lang}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        data-cut={(long && !open) || undefined}
      >
        {all.map((x, i) => (
          <p key={i}>{x}</p>
        ))}
      </div>
      {long ? (
        <button
          type="button"
          className="of-more"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? t.less : t.more}
        </button>
      ) : null}
    </div>
  );
}
/** LIFTER's own words, the ones a client reads when registering. What both have is said once; nothing written, nothing here. */
export function Gets({
  desk,
  l,
  grouped,
}: {
  desk: Desk;
  l: Locale;
  grouped: boolean;
}) {
  const t = wordsFor(l);
  const [p, q] = desk.pair;
  const [x, y] = [p ? textOf(p, l) : null, q ? textOf(q, l) : null];
  if (!x && !y) return null;
  const name = (o: Offer) => {
    const other = o === p ? q : p;
    const level = <bdi>{desk.shelf.levels[o.level]}</bdi>;
    if (!other || other.level !== o.level) return level;
    return (
      <>
        {level} {t.length(o.days)}
      </>
    );
  };
  const both =
    p?.level === q?.level ? (
      <bdi>{desk.shelf.levels[p!.level]}</bdi>
    ) : p && q ? (
      <>
        {name(p)} {l === 'ar' ? 'و' : 'and '}
        {name(q)}
      </>
    ) : null;
  const parts: ReactNode[] = [];
  const block = (
    key: string,
    all: string[],
    from: NonNullable<ReturnType<typeof textOf>>,
    head: ReactNode,
  ) =>
    all.length
      ? parts.push(
          <Lines
            key={key}
            all={all}
            lang={from.lang}
            only={from.only}
            head={head}
            t={t}
          />,
        )
      : 0;
  if (x && y && x.lang === y.lang) {
    const [gx, gy] = [lines(x.text), lines(y.text)];
    const same = gx.filter((z) => gy.includes(z));
    if (same.length === gx.length && same.length === gy.length)
      block('both', gx, x, both);
    else if (grouped) {
      const more = (z: Offer) =>
        l === 'ar' ? <>في {name(z)}</> : <>In {name(z)}</>;
      block(
        'p',
        gx.filter((z) => !same.includes(z)),
        x,
        more(p!),
      );
      block(
        'q',
        gy.filter((z) => !same.includes(z)),
        y,
        more(q!),
      );
      block('same', same, x, l === 'ar' ? 'في الاتنين' : 'In both');
    } else {
      block('p', gx, x, name(p!));
      block('q', gy, y, name(q!));
    }
  } else {
    if (x) block('p', lines(x.text), x, name(p!));
    if (y) block('q', lines(y.text), y, name(q!));
  }
  return (
    <section className="of-gets">
      <h2>
        <BookOpenText size={20} aria-hidden />
        {t.gets}
      </h2>
      <div className="of-texts" data-parts={parts.length}>
        {parts}
      </div>
    </section>
  );
}
export const Empty = ({ l }: { l: Locale }) => {
  const t = wordsFor(l);
  return (
    <div className="of-empty">
      <PackageOpen size={28} aria-hidden />
      <h2>{t.empty}</h2>
      <p>{t.emptyWhy}</p>
    </div>
  );
};
