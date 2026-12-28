'use client';

/** A new package: the range itself, in small. An empty place is picked, it opens and fills with light, and the package takes shape in it. */
import { AlertCircle, ArrowLeft, Check, Plus } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { PriceField, TermsFields, Why, columns, setter } from './Fields';
import {
  CURRENCIES,
  KINDS,
  LEVELS,
  MARKETS,
  MONTHS,
  check,
  lifters,
  lines,
  major,
  minorOf,
  now,
  perMonth,
  periodOn,
  placeOf,
  plain,
  termsOf,
  type Draft,
  type Kind,
  type Level,
  type Market,
  type Pack,
  type Shop,
  type Terms,
} from './model';
import { figure, pane } from './motion';
import { Scrub } from './Scrub';
import { Btn, Foot, Keys, Light, Price, Seg, Switch, useSay } from './ui';
import { water } from './water';
import { money, pct, words } from './words';

/** Until a place is picked there is none: it cannot be changed later, so it is not guessed. */
export type Fixed = {
  picked: boolean;
  market: Market;
  kind: Kind;
  level: Level;
  months: number | null;
  days: string;
  sale: boolean;
};
export function freePlace(
  shop: Shop,
  g: { market: Market; kind: Kind },
): Fixed {
  const has = new Set(shop.packs.map(placeOf));
  for (const months of MONTHS)
    for (const level of LEVELS) {
      const f = { ...g, picked: false, level, months, days: '', sale: false };
      if (!has.has(placeOf({ ...f, days: months * 30 }))) return f;
    }
  return { ...g, picked: false, level: 1, months: null, days: '', sale: false };
}
export function Make({
  shop,
  fixed: f,
  setFixed,
  draft,
  setDraft,
  onBack,
  onOpen,
  onSave,
  busy,
  failed,
}: {
  shop: Shop;
  fixed: Fixed;
  setFixed: Dispatch<SetStateAction<Fixed>>;
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  onBack: () => void;
  onOpen: (id: string) => void;
  onSave: (p: Omit<Pack, 'id' | 'versions' | 'people'>, t: Terms) => void;
  busy: boolean;
  failed: string | null;
}) {
  const { l, t, d } = useSay();
  const [tried, setTried] = useState(false);
  const [read, setRead] = useState(l);
  const root = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const days = f.months ? f.months * 30 : Number(plain(f.days));
  const wrong = check(draft);
  if (
    f.picked &&
    f.months === null &&
    !(Number.isInteger(days) && days >= 1 && days <= 3650)
  )
    wrong.days = true;
  const at = (level: Level, n: number) =>
    shop.packs.find((p) => placeOf(p) === placeOf({ ...f, level, days: n }));
  const taken = wrong.days || !f.picked ? undefined : at(f.level, days);
  if (taken || !f.picked) wrong.place = true;
  const set = setter(setDraft);
  const fix = (x: Partial<Fixed>) => setFixed((g) => ({ ...g, ...x }));
  const save = () => {
    setTried(true);
    if (Object.keys(wrong).length) {
      requestAnimationFrame(() => {
        const el = root.current?.querySelector<HTMLElement>(
          '[data-taken] button, .pk-place[aria-invalid], [aria-invalid]',
        );
        el?.focus();
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
      return;
    }
    onSave(
      {
        market: f.market,
        kind: f.kind,
        level: f.level,
        months: f.months,
        days,
        onSale: f.sale,
      },
      termsOf(draft),
    );
  };
  const cols = columns(shop, f);
  /* A length of its own stands last, until it is one the group already has. */
  const other =
    f.picked && f.months === null && !cols.some((c) => c.days === days);
  const pick = (level: Level, x: Partial<Fixed>, el: HTMLElement) => {
    fix({ picked: true, level, ...x });
    const r = el.getBoundingClientRect();
    water().drop(map.current, r.x + r.width / 2, r.y + r.height / 2, 0.9);
    const v = live.current!.getBoundingClientRect();
    water().drop(live.current, v.x + v.width * 0.3, v.y + v.height * 0.4, 0.8);
  };
  const promo = f.kind === 'Promotional' ? shop.periods[f.market] : null;
  const minor = minorOf(draft.price);
  const bp = termsOf(draft).bp;
  const name = (read === 'ar' ? draft.ar : draft.en).trim();
  const gets = lines(read === 'ar' ? draft.getsAr : draft.getsEn);
  const track = [
    ...cols.map((c) =>
      f.picked && !other && c.days === days
        ? 'minmax(0, 2.3fr)'
        : 'minmax(0, 1fr)',
    ),
    other ? 'minmax(0, 2.3fr)' : 'minmax(0, 1fr)',
  ].join(' ');
  const cell = (
    level: Level,
    key: string,
    p: Pack | undefined,
    mine: boolean,
    len: string,
    go: Partial<Fixed>,
  ) => (
    <div
      className="pk-spot"
      key={key}
      data-mine={mine || undefined}
      data-full={p ? '' : undefined}
    >
      {p ? (
        <span
          className="pk-has"
          title={`${now(p).en}${t.comma}${money(now(p).minor, now(p).currency)}`}
        >
          <b
            data-k={
              now(p).minor >= 1_000_000
                ? `${+(now(p).minor / 100_000).toFixed(1)}K`
                : undefined
            }
          >
            {major(now(p).minor)}
          </b>
          {p.market === 'International' ? (
            <small>{now(p).currency}</small>
          ) : null}
          <span className="pk-sr">{`${shop.levels[level][l]}, ${len}, ${t.takenTag}`}</span>
        </span>
      ) : (
        <button
          type="button"
          className="pk-place"
          aria-pressed={mine}
          aria-invalid={(tried && !f.picked) || undefined}
          aria-label={`${shop.levels[level][l]}, ${len}`}
          onClick={(e) => pick(level, go, e.currentTarget)}
        >
          <Plus size={17} aria-hidden />
          <span aria-hidden>
            {minor ? (
              <b dir="ltr">{major(minor)}</b>
            ) : (
              <Check size={18} strokeWidth={2.6} />
            )}
            <small>{draft.en.trim() || len}</small>
          </span>
        </button>
      )}
    </div>
  );
  const actions = (
    <>
      <Btn onClick={onBack} disabled={busy}>
        {t.cancel}
      </Btn>
      <Btn main busy={busy} onClick={save} data-save="">
        {busy ? t.saving : f.sale ? t.saveOn : t.save}
        <Keys k="mod Enter" />
      </Btn>
    </>
  );
  return (
    <div className="pk-make" ref={root} data-editing="">
      <header className="pk-bar-top">
        <button
          type="button"
          className="pk-back"
          aria-label={t.back}
          onClick={onBack}
        >
          <ArrowLeft size={20} aria-hidden />
        </button>
        <h1 ref={title} tabIndex={-1}>
          {t.newTitle}
        </h1>
      </header>
      <div className="pk-make-in">
        <div className="pk-form">
          <p className="pk-said" role="alert" data-on={failed || undefined}>
            {failed ? (
              <>
                <AlertCircle size={17} aria-hidden />
                {failed}
              </>
            ) : null}
          </p>
          <section className="pk-ask">
            <header className="pk-sec">
              <h2>{t.where}</h2>
              <div className="pk-segs">
                <Seg
                  label={t.newWhere}
                  value={f.market}
                  onChange={(market) => {
                    fix({ market });
                    /* The money of that market: what its packages are sold in here, or dollars if it has none yet. */
                    const there = shop.packs
                      .filter((p) => p.market === market)
                      .map((p) => now(p).currency);
                    const most = [...new Set(there)].sort(
                      (x, y) =>
                        there.filter((c) => c === y).length -
                        there.filter((c) => c === x).length,
                    )[0];
                    if (market !== f.market)
                      set('currency')(
                        CURRENCIES[market].length === 1
                          ? CURRENCIES[market][0]!
                          : (most ?? 'USD'),
                      );
                  }}
                  options={MARKETS.map((m) => ({ key: m, text: t.market[m] }))}
                />
                <Seg
                  label={t.newWhen}
                  value={f.kind}
                  onChange={(kind) => fix({ kind })}
                  options={KINDS.map((m) => ({ key: m, text: t.kind[m] }))}
                />
              </div>
            </header>
            <div
              className="pk-map"
              ref={map}
              role="group"
              aria-label={t.where}
              data-water=""
              data-promo={promo ? '' : undefined}
              style={{ ['--track' as string]: track } as CSSProperties}
            >
              <div className="pk-map-top" aria-hidden>
                <span />
                {cols.map((c) => (
                  <b
                    key={c.days}
                    data-on={
                      (f.picked && !other && c.days === days) || undefined
                    }
                  >
                    {c.months ?? c.days}{' '}
                    <small>{t.unit(c.months, c.days)}</small>
                  </b>
                ))}
                <b data-on={other || undefined}>
                  <small>{t.otherDays}</small>
                </b>
              </div>
              {LEVELS.map((level) => (
                <div key={level} className="pk-map-row" data-lv={level}>
                  <Light />
                  <span>{shop.levels[level][l]}</span>
                  {cols.map((c) =>
                    cell(
                      level,
                      String(c.days),
                      at(level, c.days),
                      f.picked &&
                        !other &&
                        f.level === level &&
                        c.days === days,
                      t.length(c.months, c.days),
                      {
                        months: c.months,
                        days: c.months ? '' : String(c.days),
                      },
                    ),
                  )}
                  {cell(
                    level,
                    'other',
                    undefined,
                    other && f.level === level,
                    t.otherLength,
                    { months: null, days: other ? f.days : '' },
                  )}
                </div>
              ))}
            </div>
            <div
              className="pk-room"
              data-on={f.picked && f.months === null ? '' : undefined}
              inert={!(f.picked && f.months === null)}
            >
              <div className="pk-other">
                <h3>{t.otherLength}</h3>
                <Scrub
                  name="days"
                  label={t.days}
                  value={f.days}
                  onText={(x) => fix({ days: x, months: null })}
                  now={Number(plain(f.days)) || null}
                  start={45}
                  step={1}
                  min={1}
                  max={3650}
                  per={6}
                  onNumber={(n) => fix({ days: String(n), months: null })}
                  wrong={tried && wrong.days}
                  empty="45"
                  after={<small>{t.unit(null, days || 45)}</small>}
                />
                <Why text={tried && wrong.days ? t.wrong.days : false} />
              </div>
            </div>
            {taken ? (
              <p className="pk-note" data-taken="" role="status">
                <AlertCircle size={16} aria-hidden />
                <span>{`${t.taken(now(taken).en)} ${t.wrong.place}.`}</span>
                <button
                  type="button"
                  className="pk-link"
                  onClick={() => onOpen(taken.id)}
                >
                  {t.takenGo}
                </button>
              </p>
            ) : tried && !f.picked ? (
              <Why text={t.pickPlace} />
            ) : (
              <p className="pk-soft">{f.picked ? t.fixed : t.whereHint}</p>
            )}
          </section>
          <PriceField
            place={f}
            level={f.picked ? f.level : null}
            days={days || 90}
            shop={shop}
            draft={draft}
            set={set}
            wrong={tried && wrong.price ? t.wrong.price : false}
          />
          <section className="pk-ask">
            <header className="pk-sec">
              <h2>{t.words}</h2>
            </header>
            <TermsFields
              draft={draft}
              set={set}
              base={null}
              wrong={tried ? wrong : {}}
              shop={shop}
            />
          </section>
        </div>
        <aside className="pk-view">
          <header className="pk-sec">
            <h2>{t.previewAs}</h2>
            <Seg
              label={t.previewAs}
              value={read}
              onChange={setRead}
              options={[
                { key: 'en', text: 'English' },
                { key: 'ar', text: 'عربي' },
              ]}
            />
          </header>
          <div
            className="pk-live"
            ref={live}
            data-hue=""
            data-water=""
            data-lv={f.picked ? f.level : undefined}
            lang={read}
            dir={read === 'ar' ? 'rtl' : 'ltr'}
            style={pane('new')}
          >
            <Light />
            <span
              className="pk-tag"
              key={`${f.picked}${f.level}${days}${read}`}
            >
              {f.picked
                ? [
                    shop.levels[f.level][read],
                    days ? words(read).length(f.months, days) : null,
                  ]
                    .filter(Boolean)
                    .join(words(read).comma)
                : t.noPlace}
            </span>
            <h3 data-none={!name || undefined}>{name || t.noName}</h3>
            {gets.length ? (
              <ul key={read}>
                {gets.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            ) : null}
            <p
              className="pk-fig"
              data-none={!minor || undefined}
              style={{
                ['--fit' as string]: Math.min(1, 7 / major(minor ?? 0).length),
                ...(minor ? figure('new') : null),
              }}
            >
              {minor ? (
                <Price minor={minor} currency={draft.currency} />
              ) : (
                t.noPrice
              )}
            </p>
          </div>
          <div
            className="pk-room"
            data-on={minor && days && f.picked ? '' : undefined}
          >
            <p className="pk-soft">
              {days === 30 || !days
                ? null
                : `${t.divided(money(perMonth(minor ?? 0, days), draft.currency))}. `}
              {t.lifterGets(
                money(lifters({ minor: minor ?? 0, bp }), draft.currency),
                pct(bp),
              )}
              .
            </p>
          </div>
          <div className="pk-put">
            <Switch
              label={t.putOn}
              on={f.sale}
              onChange={(sale) => fix({ sale })}
            />
            <p className="pk-soft">
              {!f.sale
                ? t.putOnNo
                : promo && !periodOn(promo, shop.today)
                  ? t.promoShut
                  : t.putOnYes}
            </p>
            {promo ? (
              <p className="pk-soft">
                {t.promoWhen(
                  t.period(
                    promo.from && d.day(promo.from),
                    promo.to && d.day(promo.to),
                  ),
                )}
              </p>
            ) : null}
          </div>
          <div className="pk-form-end">{actions}</div>
        </aside>
      </div>
      <Foot>{actions}</Foot>
    </div>
  );
}
