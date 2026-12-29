'use client';

/** Parts every look of the page shares: the title, the price lists, what a client reads, LIFTER's share. */
import { Eye, Link2, LockKeyhole, PackageOpen } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { lines, shareOf, textOf, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { Money, money, num, wordsFor, type Words } from './words';

/** Three steps going down: the page's own drawing, small. */
const Mark = () => (
  <span className="of-mark" aria-hidden>
    <svg viewBox="0 0 52 52" width="52" height="52">
      <path d="M39 13v26H13V30.5a2.5 2.5 0 0 1 2.5-2.5H22v-3.5a2.5 2.5 0 0 1 2.5-2.5H31v-6.5a2.5 2.5 0 0 1 2.5-2.5z" />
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
      {children}
    </header>
  );
}
export function LinkButton({
  o,
  t,
  onLink,
}: {
  o: Offer;
  t: Words;
  onLink: (o: Offer) => void;
}) {
  return (
    <button
      type="button"
      className="of-go"
      aria-label={t.linkFor(
        o.name,
        t.length(o.days),
        money(o.minor, o.currency),
      )}
      onClick={() => onLink(o)}
    >
      <Link2 size={19} aria-hidden />
      <span>
        {t.link}
        <em>
          <bdi>{o.name}</bdi> {t.length(o.days)}
        </em>
        <em className="of-go-price" dir="ltr">
          {num(o.minor)} {o.currency}
        </em>
      </span>
    </button>
  );
}
/** Opened on purpose, and shut again as soon as anything else is chosen: the caller may be looking. */
export function Share({ o, b, t }: { o: Offer; b: Offer | null; t: Words }) {
  const at = `${o.id}|${b?.id}`;
  const [open, setOpen] = useState('');
  const on = open === at;
  return (
    <div className="of-share" data-on={on || undefined}>
      <button
        type="button"
        aria-expanded={on}
        onClick={() => setOpen(on ? '' : at)}
      >
        {on ? (
          <LockKeyhole size={15} aria-hidden />
        ) : (
          <Eye size={15} aria-hidden />
        )}
        {t.share}
      </button>
      {on ? (
        <p>
          {[b, o].map((x) =>
            x ? (
              <span key={x.id}>
                {t.length(x.days)}{' '}
                <Money minor={shareOf(x)} currency={x.currency} />
              </span>
            ) : null,
          )}
          <small>{t.shareOwn}</small>
        </p>
      ) : null}
    </div>
  );
}
function Text({
  o,
  than,
  l,
  t,
  head,
}: {
  o: Offer;
  than: Offer | null;
  l: Locale;
  t: Words;
  head: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const x = textOf(o, l);
  if (!x) return null;
  const all = lines(x.text);
  const other = than ? textOf(than, l) : null;
  const known = new Set(
    other && other.lang === x.lang ? lines(other.text) : [],
  );
  const long = all.length > 6 || x.text.length > 320;
  return (
    <div className="of-text">
      <h3>
        {head}
        {x.only ? <small>{t.only[x.lang as Locale]}</small> : null}
      </h3>
      <ul
        id={id}
        lang={x.lang}
        dir={x.lang === 'ar' ? 'rtl' : 'ltr'}
        data-cut={(long && !open) || undefined}
      >
        {all.map((line, i) => (
          <li
            key={i}
            data-new={(known.size > 0 && !known.has(line)) || undefined}
          >
            {line}
          </li>
        ))}
      </ul>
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
/** LIFTER's own words, the ones a client reads when registering. Nothing written: nothing here. */
export function Gets({ desk, l, t }: { desk: Desk; l: Locale; t: Words }) {
  const { a, b } = desk;
  if (!a) return null;
  const [x, y] = [textOf(a, l), b ? textOf(b, l) : null];
  if (!x && !y) return null;
  const same = !!x && !!y && x.text === y.text;
  const name = (o: Offer) => (
    <>
      <bdi>{o.name}</bdi> {b && b.name === a.name ? t.length(o.days) : null}
    </>
  );
  return (
    <section className="of-gets">
      <h2>
        {t.gets}
        {same ? <small>{t.getsBoth}</small> : null}
      </h2>
      <div className="of-texts">
        {same ? (
          <Text
            key={a.id}
            o={a}
            than={null}
            l={l}
            t={t}
            head={<bdi>{a.name}</bdi>}
          />
        ) : (
          <>
            {b && y ? (
              <Text key={b.id} o={b} than={a} l={l} t={t} head={name(b)} />
            ) : null}
            <Text key={a.id} o={a} than={b} l={l} t={t} head={name(a)} />
          </>
        )}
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
