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
            <LockKeyhole size={18} aria-hidden />
            <h2>
              {t.share}
              <small>{t.shareOwn}</small>
            </h2>
          </header>
          <dl>
            {desk.pair.map((o, i) =>
              o ? (
                <div key={i} data-hand={i === desk.hand || undefined}>
                  <dt>
                    <bdi>{desk.shelf.levels[o.level]}</bdi> {t.length(o.days)}
                    {o.season ? `${t.comma} ${t.offerPrice}` : null}
                  </dt>
                  <dd>
                    <Money minor={shareOf(o)} currency={o.currency} />
                  </dd>
                </div>
              ) : null,
            )}
          </dl>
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
        <span>{head}</span>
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
export function Gets({ desk, l }: { desk: Desk; l: Locale }) {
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
  const block = (
    key: string,
    all: string[],
    from: NonNullable<ReturnType<typeof textOf>>,
    head: ReactNode,
  ) =>
    all.length ? (
      <Lines
        key={key}
        all={all}
        lang={from.lang}
        only={from.only}
        head={head}
        t={t}
      />
    ) : null;
  const [gx, gy] = [x ? lines(x.text) : [], y ? lines(y.text) : []];
  const twins = !!x && !!y && x.lang === y.lang;
  const same = twins ? gx.filter((z) => gy.includes(z)) : [];
  const own = (all: string[]) => all.filter((z) => !same.includes(z));
  const equal = twins && !own(gx).length && !own(gy).length;
  /* The names it is true for, said once when it is one level. */
  const names =
    p && q && p.level !== q.level ? (
      <>
        {name(p)} {l === 'ar' ? 'و' : 'and '}
        {name(q)}
      </>
    ) : p && q && p.days !== q.days ? (
      <>
        <bdi>{desk.shelf.levels[p.level]}</bdi> {t.length(p.days)}{' '}
        {l === 'ar' ? 'و' : 'and '}
        {t.length(q.days)}
      </>
    ) : (
      <bdi>{desk.shelf.levels[(p ?? q)!.level]}</bdi>
    );
  return (
    <section
      className="of-gets"
      key={equal ? 'one' : `${p?.level}${p?.days}-${q?.level}${q?.days}`}
    >
      <h2>
        <BookOpenText size={20} aria-hidden />
        {t.gets}
      </h2>
      {equal ? (
        <div className="of-one">{block('both', gx, x, names)}</div>
      ) : (
        <>
          {/* Under the half it belongs to: the right one on the right. */}
          <div className="of-own" data-two={(x && y && true) || undefined}>
            {p && x ? block('p', own(gx), x, name(p)) : null}
            {q && y ? block('q', own(gy), y, name(q)) : null}
          </div>
          {x && same.length ? (
            <div className="of-both">{block('same', same, x, t.inBoth)}</div>
          ) : null}
        </>
      )}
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
