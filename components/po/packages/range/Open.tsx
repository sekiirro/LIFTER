'use client';

/** One package: its price over time with the people who pay it, and a change to it tried in the same picture. */
import { AlertCircle, ArrowLeft, Columns2, Link2 } from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import {
  TOP,
  TermsFields,
  Why,
  caret,
  setter,
  stepOf,
  written,
} from './Fields';
import {
  CURRENCIES,
  DAY,
  at as time,
  check,
  draftOf,
  farOff,
  lifters,
  minorOf,
  movedBy,
  nextEnd,
  now,
  of,
  perMonth,
  periodOn,
  renewing,
  same,
  samePrice,
  termsOf,
  version,
  type Currency,
  type Draft,
  type Pack,
  type Person,
  type Shop,
  type Terms,
  type Version,
} from './model';
import { pane } from './motion';
import { Scrub } from './Scrub';
import { Steps } from './Steps';
import {
  Btn,
  Face,
  Foot,
  Gets,
  Keys,
  Money,
  Seg,
  Sheet,
  Switch,
  useSay,
} from './ui';
import { money, pct } from './words';

const ORDER: Person['is'][] = ['waiting', 'link', 'on', 'ready', 'ended'];
const ahead = (today: string, n: number) =>
  new Date(time(today) + n * DAY).toISOString().slice(0, 10);

export function Open({
  pack,
  shop,
  editing,
  draft,
  setDraft,
  phone,
  poured,
  said,
  onBack,
  onCompare,
  onEdit,
  onAgain,
  onCancel,
  onPublish,
  onSale,
  busy,
  failed,
  link,
  saleBusy,
}: {
  pack: Pack;
  shop: Shop;
  editing: boolean;
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  phone: boolean;
  /** The price has just changed: a new one from below, an old one from above. */
  poured: 'up' | 'down' | null;
  said: ReactNode;
  onBack: () => void;
  onCompare: () => void;
  onEdit: () => void;
  onAgain: (v: Version) => void;
  onCancel: () => void;
  onPublish: (t: Terms) => void;
  onSale: (on: boolean) => void;
  busy: boolean;
  failed: string | null;
  /** Where one of the people has a page of their own. */
  link?: (p: Person) => string | null;
  saleBusy: boolean;
}) {
  const { l, t, d } = useSay();
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [lit, setLit] = useState<string | null>(null);
  const [days, setDays] = useState(0);
  const [tried, setTried] = useState(false);
  const [far, setFar] = useState(false);
  /* Changing starts at the price; on a phone it waits for a tap, so the keyboard does not cover the picture. */
  useEffect(() => {
    const price =
      editing && !window.matchMedia('(pointer: coarse)').matches
        ? root.current?.querySelector<HTMLInputElement>('[data-field=price]')
        : null;
    if (price) price.select();
    (
      price ??
      root.current?.querySelector<HTMLElement>('.pk-done') ??
      title.current
    )?.focus({ preventScroll: true });
  }, [editing]);
  const [mode, setMode] = useState(editing);
  if (mode !== editing) {
    setMode(editing);
    setDays(0);
    setTried(false);
  }
  const v = now(pack);
  const base = draftOf(v);
  const wrong = check(draft);
  const next = termsOf(draft);
  const typed = minorOf(draft.price);
  const trying =
    editing && typed !== null
      ? { minor: typed, currency: draft.currency }
      : null;
  const bad = editing && typed === null;
  const newPrice = !!trying && !samePrice(next, v);
  const changed = editing && !same(next, v);
  const set = setter(setDraft);
  const people = renewing(pack);
  const running = people.filter((x) => x.end);
  const last = running.at(-1)?.end;
  const reach = last ? Math.ceil((time(last) - time(shop.today)) / DAY) + 8 : 0;
  const day = ahead(shop.today, days);
  const moved = running.filter((x) => movedBy(x, day)).length;
  const target = trying ?? v;
  const looks =
    running.length > 0 &&
    (newPrice || running.some((x) => !samePrice(version(pack, x.v), v)));
  const publish = () => {
    setTried(true);
    if (Object.keys(wrong).length) {
      requestAnimationFrame(() => {
        const el = root.current?.querySelector<HTMLElement>('[aria-invalid]');
        el?.focus();
        el?.scrollIntoView({ block: 'center' });
      });
      return;
    }
    if (!changed) return;
    if (next.currency === v.currency && farOff(next.minor, v.minor) && !far)
      return setFar(true);
    setFar(false);
    onPublish(next);
  };
  const mine = l === 'ar' ? v.getsAr : v.getsEn;
  const where = [
    shop.levels[pack.level][l],
    t.length(pack.months, pack.days),
  ].join(t.comma);
  const days_ = pack.kind === 'Promotional' ? shop.periods[pack.market] : null;
  const shut =
    days_ && !periodOn(days_, shop.today)
      ? days_.from && days_.from > shop.today
        ? t.opens(d.full(days_.from))
        : t.over
      : null;
  const actions = (
    <>
      <Btn onClick={onCancel} disabled={busy}>
        {t.cancel}
      </Btn>
      <Btn
        main
        busy={busy}
        disabled={!changed && !busy}
        onClick={publish}
        data-save=""
      >
        {busy
          ? t.publishing
          : newPrice
            ? t.publishAt(money(next.minor, next.currency))
            : t.publish}
        <Keys k="mod Enter" />
      </Btn>
    </>
  );
  return (
    <div className="pk-open" ref={root} data-editing={editing || undefined}>
      <header className="pk-bar-top">
        <button
          type="button"
          className="pk-back"
          aria-label={editing ? t.cancel : t.back}
          onClick={editing ? onCancel : onBack}
        >
          <ArrowLeft size={20} aria-hidden />
        </button>
        <div>
          <h1
            ref={title}
            tabIndex={-1}
            lang="en"
            dir="ltr"
            data-long={v.en.length > 44 || undefined}
          >
            {v.en}
          </h1>
          <p className="pk-where">
            <span>{where}</span>
            <span>
              {[t.market[pack.market], t.kind[pack.kind]].join(t.comma)}
            </span>
            {shut ? <b>{shut}</b> : null}
          </p>
        </div>
        {editing ? (
          <div className="pk-end pk-acts">{actions}</div>
        ) : (
          <div className="pk-end">
            <Switch
              label={t.selling}
              on={pack.onSale}
              busy={saleBusy}
              onChange={onSale}
            />
            <Btn onClick={onCompare} data-tip={t.compareWith} data-tip-key="C">
              <Columns2 size={17} aria-hidden />
              {t.compareWith}
            </Btn>
            <Btn main onClick={onEdit} data-tip={t.edit} data-tip-key="E">
              {t.edit}
            </Btn>
          </div>
        )}
      </header>
      {said}
      <p className="pk-said" role="alert" data-on={failed || undefined}>
        {failed ? (
          <>
            <AlertCircle size={17} aria-hidden />
            {failed}
          </>
        ) : null}
      </p>
      <div className="pk-stage">
        <div className="pk-scene" style={pane(pack.id)}>
          <Steps
            pack={pack}
            draft={
              trying ??
              (editing ? { minor: v.minor, currency: v.currency } : null)
            }
            onDraft={(m) => set('price')(written(m))}
            day={day}
            lit={lit}
            onLit={setLit}
            phone={phone}
            poured={poured}
            means={
              trying ? (
                <div className="pk-means">
                  {pack.days === 30 ? null : (
                    <p>
                      {(phone ? t.aMonthShort : t.divided)(
                        money(
                          perMonth(trying.minor, pack.days),
                          trying.currency,
                        ),
                      )}
                    </p>
                  )}
                  <p>
                    {(phone ? t.lifterShort : t.lifterGets)(
                      money(
                        lifters({ minor: trying.minor, bp: next.bp }),
                        trying.currency,
                      ),
                      pct(next.bp),
                    )}
                  </p>
                </div>
              ) : null
            }
            field={
              <div className="pk-type" data-wrong={bad || undefined}>
                <Scrub
                  name="price"
                  label={t.price}
                  value={draft.price}
                  onText={(x) => set('price')(caret(x))}
                  now={typed}
                  start={v.minor}
                  step={stepOf(draft.currency)}
                  min={stepOf(draft.currency)}
                  max={TOP}
                  onNumber={(m) => set('price')(written(m))}
                  wrong={bad}
                  note="pk-price-note"
                  after={
                    CURRENCIES[pack.market].length === 1 ? (
                      <small>{draft.currency}</small>
                    ) : null
                  }
                />
                {CURRENCIES[pack.market].length > 1 ? (
                  <Seg<Currency>
                    label={t.currency}
                    value={draft.currency}
                    onChange={set('currency')}
                    options={CURRENCIES[pack.market].map((c) => ({
                      key: c,
                      text: c,
                    }))}
                  />
                ) : null}
                <Why id="pk-price-note" text={bad ? t.wrong.price : false} />
              </div>
            }
          >
            <p>{t.forLength(t.length(pack.months, pack.days))}</p>
            {pack.days === 30 ? null : (
              <p>
                {(phone ? t.aMonthShort : t.divided)(
                  money(perMonth(v.minor, pack.days), v.currency),
                )}
              </p>
            )}
            <p>
              {(phone ? t.lifterShort : t.lifterGets)(
                money(lifters(v), v.currency),
                pct(v.bp),
              )}
            </p>
            <div className="pk-inside">
              <h2>{t.gets}</h2>
              {mine.trim() ? (
                <Gets l={l} text={mine} />
              ) : (
                <p>{l === 'ar' ? t.noAr : t.noEn}</p>
              )}
            </div>
          </Steps>
        </div>
        {looks && pack.onSale ? (
          <div className="pk-ahead">
            <label>
              <span>{t.slide}</span>
              <span
                className="pk-days"
                style={{ ['--p' as string]: days / reach }}
              >
                <span aria-hidden>
                  {[...new Set(running.map((x) => x.end!))].map((end) => {
                    const at = (time(end) - time(shop.today)) / DAY + 1;
                    return (
                      <i
                        key={end}
                        data-past={at <= days || undefined}
                        style={{ ['--at' as string]: at / reach }}
                      />
                    );
                  })}
                </span>
                <input
                  type="range"
                  min={0}
                  max={reach}
                  value={days}
                  aria-valuetext={d.full(day)}
                  onChange={(e) => setDays(Number(e.target.value))}
                />
                <output aria-hidden data-on={days ? '' : undefined}>
                  {d.day(day)}
                </output>
              </span>
            </label>
            <div
              className="pk-if"
              aria-live="polite"
              data-on={days ? '' : undefined}
            >
              <p>
                {days ? <b>{t.whatIf}</b> : null}
                {days
                  ? `${t.slideSay(d.full(day), moved, running.length, money(target.minor, target.currency))}${people.length > running.length ? ` ${t.slideRest(people.length - running.length)}` : ''}`
                  : t.slideNow}
              </p>
              {days ? <small>{t.whatIfNote}</small> : null}
            </div>
          </div>
        ) : !pack.onSale ? (
          <p className="pk-ahead pk-ahead-off">{t.offNote(people.length)}</p>
        ) : null}
      </div>
      {editing ? (
        <div className="pk-edit">
          <Affected
            pack={pack}
            next={next}
            newPrice={newPrice}
            ok={!wrong.price}
          />
          <div className="pk-form">
            <h2>{t.editing}</h2>
            <TermsFields
              draft={draft}
              set={set}
              base={base}
              wrong={tried ? wrong : {}}
              shop={shop}
            />
          </div>
        </div>
      ) : (
        <div className="pk-under">
          <People pack={pack} lit={lit} onLit={setLit} link={link} />
          <div>
            <About v={v} />
            <History pack={pack} onAgain={onAgain} lit={lit} onLit={setLit} />
          </div>
        </div>
      )}
      {editing ? <Foot>{actions}</Foot> : null}
      <Sheet
        open={far}
        title={t.farQ(money(next.minor, next.currency))}
        onClose={() => setFar(false)}
      >
        <p className="pk-dbody">
          {t.farBody(
            money(next.minor, next.currency),
            money(v.minor, v.currency),
            pct(
              Math.round((Math.abs(next.minor - v.minor) / v.minor) * 100) *
                100,
            ),
            next.minor > v.minor,
          )}
        </p>
        <footer className="pk-dend">
          <Btn data-first="" onClick={() => setFar(false)}>
            {t.stay}
          </Btn>
          <Btn main onClick={publish}>
            {t.publishAt(money(next.minor, next.currency))}
          </Btn>
        </footer>
      </Sheet>
    </div>
  );
}

function About({ v }: { v: Version }) {
  const { l, t } = useSay();
  const [read, setRead] = useState(l);
  const text = read === 'ar' ? v.getsAr : v.getsEn;
  return (
    <section className="pk-about">
      <header className="pk-sec">
        <h2>{t.gets}</h2>
        <Seg
          label={t.textIn}
          value={read}
          onChange={setRead}
          options={[
            { key: 'en', text: 'English' },
            { key: 'ar', text: 'عربي' },
          ]}
        />
      </header>
      {text.trim() ? (
        <Gets l={read} text={text} />
      ) : (
        <p className="pk-soft">{read === 'ar' ? t.noAr : t.noEn}</p>
      )}
      {read === 'ar' ? (
        <p className="pk-soft" lang="ar" dir="rtl">
          {v.ar}
        </p>
      ) : null}
    </section>
  );
}

function People({
  pack,
  lit,
  onLit,
  link,
}: {
  pack: Pack;
  lit: string | null;
  onLit: (id: string | null) => void;
  link?: (p: Person) => string | null;
}) {
  const { t, d } = useSay();
  const [all, setAll] = useState(false);
  const list = [...pack.people].sort(
    (a, b) =>
      ORDER.indexOf(a.is) - ORDER.indexOf(b.is) ||
      ((a.end ?? '9') < (b.end ?? '9') ? -1 : 1),
  );
  const cur = now(pack);
  const at_ = (x: Person) => link?.(x) ?? null;
  const n = (is: Person['is']) => of(pack, is).length;
  const when = (x: Person) =>
    x.is === 'link'
      ? t.until(d.hour(x.end!))
      : x.is === 'ended'
        ? t.endedOn(d.day(x.end!))
        : x.end
          ? t.ends(d.full(x.end))
          : x.is === 'ready'
            ? t.noEnd
            : '';
  return (
    <section className="pk-people">
      <header className="pk-sec">
        <h2>{t.subscribers}</h2>
        <span className="pk-soft">
          {t.sums(n('on') + n('ready'), n('waiting'), n('link'), n('ended'))}
        </span>
      </header>
      {list.length ? null : <p className="pk-soft">{t.peopleNone}</p>}
      <ul>
        {list.slice(0, all ? undefined : 8).map((x) => {
          const at = version(pack, x.v);
          const then =
            x.is === 'on' || x.is === 'ready'
              ? !pack.onSale
                ? t.noRenew
                : samePrice(at, cur)
                  ? null
                  : t.then(money(cur.minor, cur.currency))
              : null;
          return (
            <li
              key={x.id}
              data-lit={lit === x.id || lit === `v${x.v}` || undefined}
              data-dim={(lit && lit !== x.id && lit !== `v${x.v}`) || undefined}
              data-is={x.is}
              onPointerEnter={(e) => e.pointerType === 'mouse' && onLit(x.id)}
              onPointerLeave={(e) => e.pointerType === 'mouse' && onLit(null)}
              onClick={() => onLit(lit === x.id ? null : x.id)}
            >
              {x.is === 'link' ? (
                <span className="pk-face" aria-hidden>
                  <Link2 size={15} />
                </span>
              ) : (
                <Face name={x.name} />
              )}
              <span>
                <b>
                  <bdi>
                    {x.is === 'link' ? (
                      t.linkBy(x.name)
                    ) : at_(x) ? (
                      <Link href={at_(x)!}>{x.name || t.noPersonName}</Link>
                    ) : (
                      x.name || t.noPersonName
                    )}
                  </bdi>
                </b>
                <small>
                  {[x.frozen ? t.frozen : t.is[x.is], when(x)]
                    .filter(Boolean)
                    .join(t.comma)}
                </small>
              </span>
              <span className="pk-pays">
                <Money minor={at.minor} currency={at.currency} />
                {then ? <small>{then}</small> : null}
              </span>
            </li>
          );
        })}
      </ul>
      {list.length > 8 ? (
        <button type="button" className="pk-link" onClick={() => setAll(!all)}>
          {all ? t.seeLess : t.seeAll(list.length)}
        </button>
      ) : null}
    </section>
  );
}

function History({
  pack,
  onAgain,
  lit,
  onLit,
}: {
  pack: Pack;
  onAgain: (v: Version) => void;
  lit: string | null;
  onLit: (id: string | null) => void;
}) {
  const { t, d } = useSay();
  return (
    <section className="pk-history">
      <header className="pk-sec">
        <h2>{t.history}</h2>
      </header>
      <ol>
        {pack.versions.map((v, i) => {
          const was = pack.versions[i + 1];
          const what = was
            ? [
                samePrice(v, was)
                  ? null
                  : t.wasPrice(
                      money(was.minor, was.currency),
                      money(v.minor, v.currency),
                    ),
                v.en !== was.en || v.ar !== was.ar ? t.wasName : null,
                v.getsEn !== was.getsEn || v.getsAr !== was.getsAr
                  ? t.wasGets
                  : null,
                v.bp !== was.bp ? t.wasShare(pct(was.bp), pct(v.bp)) : null,
              ].filter(Boolean)
            : [t.first, money(v.minor, v.currency)];
          return (
            <li
              key={v.n}
              data-lit={lit === `v${v.n}` || undefined}
              onPointerEnter={(e) =>
                e.pointerType === 'mouse' && onLit(`v${v.n}`)
              }
              onPointerLeave={(e) => e.pointerType === 'mouse' && onLit(null)}
            >
              <span>
                <b>{what.join(t.comma)}</b>
                <small>{d.full(v.at)}</small>
              </span>
              {i ? (
                <button
                  type="button"
                  className="pk-link"
                  onClick={() => onAgain(v)}
                >
                  {t.again}
                </button>
              ) : (
                <small>{t.current}</small>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Who pays what if this goes out, said as sentences. */
function Affected({
  pack,
  next,
  newPrice,
  ok,
}: {
  pack: Pack;
  next: Terms;
  newPrice: boolean;
  ok: boolean;
}) {
  const { t, d } = useSay();
  const v = now(pack);
  const off = !pack.onSale;
  const [links, wait, on, back] = [
    of(pack, 'link'),
    of(pack, 'waiting'),
    renewing(pack),
    of(pack, 'ended'),
  ];
  const price = (list: Person[]) => {
    const all = [
      ...new Map(
        list
          .map((x) => version(pack, x.v))
          .map((k) => [`${k.currency}${k.minor}`, k]),
      ).values(),
    ].sort((a, b) => a.minor - b.minor);
    return all.map((k) => money(k.minor, k.currency)).join(' / ');
  };
  const fresh = ok ? money(next.minor, next.currency) : '…';
  const rows: { who: string; when: string; pays: string; new?: boolean }[] = [
    {
      who: t.toNew,
      when: off ? t.toNewOff : t.toNewWhen,
      pays: fresh,
      new: newPrice,
    },
    ...(links.length
      ? [
          {
            who: t.toLinks(links.length),
            when: t.toLinksWhen(d.hour(links[0]!.end!)),
            pays: price(links),
          },
        ]
      : []),
    ...(wait.length
      ? [{ who: t.toWait(wait.length), when: t.toWaitWhen, pays: price(wait) }]
      : []),
    ...(on.length
      ? [
          { who: t.toOn(on.length), when: t.toOnWhen, pays: price(on) },
          {
            who: t.toRenew(on.length),
            when: off
              ? t.toRenewOff
              : t.toRenewWhen(nextEnd(pack) && d.full(nextEnd(pack)!)),
            pays: fresh,
            new: newPrice,
          },
        ]
      : []),
    ...(back.length
      ? [
          {
            who: t.toBack(back.length),
            when: off ? t.toRenewOff : t.toBackWhen,
            pays: fresh,
            new: newPrice,
          },
        ]
      : []),
  ];
  return (
    <section className="pk-affect" id="pk-affect">
      <h2>{t.affects}</h2>
      {newPrice ? null : <p className="pk-soft">{t.affectsSame}</p>}
      <ul>
        {rows.map((r) => (
          <li key={r.who} data-new={r.new || undefined}>
            <span>
              <b>{r.who}</b>
              <small>{r.when}</small>
            </span>
            <strong>{r.pays}</strong>
          </li>
        ))}
      </ul>
      {on.length && (next.en !== v.en || next.ar !== v.ar) ? (
        <p className="pk-soft">{t.nameNote}</p>
      ) : null}
      {next.bp !== v.bp ? (
        <p className="pk-soft">{t.shareNote(pct(v.bp), pct(next.bp))}</p>
      ) : null}
    </section>
  );
}
