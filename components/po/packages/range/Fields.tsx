'use client';

import {
  useId,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  CURRENCIES,
  bpOf,
  check,
  draftOf,
  grouped,
  inGroup,
  lengths,
  minorOf,
  now,
  type Currency,
  type Draft,
  type Level,
  type Locale,
  type Pack,
  type Place,
  type Shop,
} from './model';
import { Scrub, usePull } from './Scrub';
import { Light, Seg, useSay } from './ui';
import { money, pct } from './words';

export type SetDraft = <K extends keyof Draft>(k: K) => (v: Draft[K]) => void;
export const setter =
  (setDraft: Dispatch<SetStateAction<Draft>>): SetDraft =>
  (k) =>
  (v) =>
    setDraft((x) => ({ ...x, [k]: v }));
/** One step of a price: small enough to be exact, large enough to be round. */
export const stepOf = (c: Currency) => (c === 'EGP' ? 5000 : 500);
export const TOP = 999_999_900;
export const written = (minor: number) =>
  draftOf({
    en: '',
    ar: '',
    getsEn: '',
    getsAr: '',
    minor,
    currency: 'EGP',
    bp: 0,
  }).price;

/** Parts the thousands while a price is typed. The caret stays after the digit it was after, whatever commas come and go. */
export function caret(v: string) {
  const el = document.activeElement as HTMLInputElement | null;
  const left = v
    .slice(0, el?.selectionStart ?? v.length)
    .replace(/,/g, '').length;
  const to = grouped(v);
  requestAnimationFrame(() => {
    if (el?.dataset.field !== 'price') return;
    let i = 0;
    for (let n = 0; i < to.length && n < left; i++) if (to[i] !== ',') n++;
    el.setSelectionRange(i, i);
  });
  return to;
}

/** Why it was refused, opening its own room so nothing jumps. */
export function Why({
  id,
  text,
}: {
  id?: string;
  text: string | false | null | undefined;
}) {
  const [held, setHeld] = useState(text);
  if (text && text !== held) setHeld(text);
  return (
    <div className="pk-why" data-on={text ? '' : undefined}>
      <p id={id} className="pk-err" role={text ? 'alert' : undefined}>
        {text || held}
      </p>
    </div>
  );
}

/** The price of a new package: the figure, and a strip of light as long as it is dear, among the prices already in this group. */
export function PriceField({
  place,
  level,
  days,
  shop,
  draft,
  set,
  wrong,
}: {
  place: Place;
  level: Level | null;
  days: number;
  shop: Shop;
  draft: Draft;
  set: SetDraft;
  wrong: string | false;
}) {
  const { t } = useSay();
  const id = useId();
  const bar = useRef<HTMLDivElement>(null);
  const list = CURRENCIES[place.market];
  const minor = minorOf(draft.price);
  const others = inGroup(shop.packs, place)
    .filter((p) => now(p).currency === draft.currency)
    .sort((a, b) => now(a).minor - now(b).minor);
  const step = stepOf(draft.currency);
  const near =
    others.find((p) => p.level === level && p.days >= days) ??
    others.find((p) => p.days === days) ??
    others[Math.floor(others.length / 2)];
  const start = near ? now(near).minor : step * 20;
  /* The strip holds still while it is being pulled, or the price would run away from the hand. */
  const [held, setHeld] = useState<number | null>(null);
  const [width, setWidth] = useState(600);
  const wants = Math.max(
    others.length ? now(others.at(-1)!).minor * 1.14 : step * 60,
    (minor ?? 0) * 1.14,
  );
  const top = held ?? wants;
  const put = (n: number) => set('price')(written(n));
  const hold = (on: boolean) => {
    if (on) setWidth(bar.current!.clientWidth);
    setHeld(on ? wants : null);
  };
  /* The light keeps up with the finger whatever the strip stands for. */
  const per = Math.max(1, (width * step) / top);
  const pull = usePull({
    now: minor,
    start,
    step,
    min: step,
    max: Math.min(TOP, Math.round(wants / step) * step * (held ? 1 : 4)),
    per,
    onChange: put,
    onHold: hold,
  });
  const under = minor
    ? others.filter((p) => now(p).minor < minor).at(-1)
    : null;
  const over = minor ? others.find((p) => now(p).minor > minor) : null;
  const even = minor ? others.find((p) => now(p).minor === minor) : null;
  const say = (p: Pack) =>
    `\u2068${now(p).en}\u2069${t.comma}${t.length(p.months, p.days)}${t.comma}${money(now(p).minor, now(p).currency)}`;
  return (
    <section className="pk-ask">
      <header className="pk-sec">
        <h2 id={`${id}-h`}>{t.price}</h2>
        {list.length > 1 ? (
          <Seg<Currency>
            label={t.currency}
            value={draft.currency}
            onChange={set('currency')}
            options={list.map((c) => ({ key: c, text: c }))}
          />
        ) : null}
      </header>
      <Scrub
        name="price"
        label={t.price}
        value={draft.price}
        onText={(v) => set('price')(caret(v))}
        now={minor}
        start={start}
        step={step}
        min={step}
        max={TOP}
        onNumber={put}
        wrong={!!wrong}
        note={`${id}-w`}
        empty="0"
        after={<small>{draft.currency}</small>}
      />
      <div
        ref={bar}
        className="pk-reach"
        data-lv={level ?? undefined}
        data-hue=""
        data-water=""
        data-pulling={pull.pulling || undefined}
        data-empty={minor ? undefined : ''}
        style={{ ['--p' as string]: Math.min(1, (minor ?? 0) / top) }}
        aria-hidden
        {...pull.hand}
      >
        <div>
          <Light />
        </div>
        {others.map((p) => (
          <i
            key={p.id}
            data-near={p === under || p === over || p === even || undefined}
            style={{ ['--p' as string]: Math.min(1, now(p).minor / top) }}
          />
        ))}
        <b />
      </div>
      <Why id={`${id}-w`} text={wrong} />
      <p className="pk-soft pk-between">
        {!minor
          ? t.pullSay
          : even
            ? t.evenWith(say(even))
            : [under && t.above(say(under)), over && t.below(say(over))]
                .filter(Boolean)
                .join(' ')}
      </p>
    </section>
  );
}

/** The same words in both languages, side by side in one piece, each in its own direction. */
export function Both({
  names,
  labels,
  value,
  onChange,
  area,
  wrong,
  note,
  was,
  onReset,
  hint,
  most = 120,
  first,
}: {
  names: Record<Locale, string>;
  labels: Record<Locale, string>;
  value: Record<Locale, string>;
  onChange: (l: Locale, v: string) => void;
  area?: boolean;
  wrong?: Partial<Record<Locale, string | false>>;
  note?: Partial<Record<Locale, string | null>>;
  was?: Partial<Record<Locale, string | null>>;
  onReset?: (l: Locale) => void;
  hint?: Record<Locale, string>;
  most?: number;
  first?: boolean;
}) {
  const { l, t } = useSay();
  const id = useId();
  return (
    <div className="pk-both" data-area={area || undefined}>
      {(l === 'ar' ? (['ar', 'en'] as const) : (['en', 'ar'] as const)).map(
        (k, i) => {
          const long = [...value[k]].length;
          const bad = wrong?.[k];
          const shared = {
            id: id + k,
            'data-field': names[k],
            'data-first': first && !i ? '' : undefined,
            'aria-invalid': bad ? (true as const) : undefined,
            'aria-describedby': `${id}${k}-w`,
            lang: k,
            dir: k === 'ar' ? 'rtl' : 'ltr',
            value: value[k],
            placeholder: hint?.[k],
          };
          return (
            <div className="pk-side" key={k} data-wrong={bad ? '' : undefined}>
              <label htmlFor={id + k}>
                <span>{labels[k]}</span>
                {long > most * 0.75 ? (
                  <small
                    data-over={long > most || undefined}
                  >{`${long} / ${most}`}</small>
                ) : null}
              </label>
              {area ? (
                <textarea
                  rows={4}
                  {...shared}
                  onChange={(e) => onChange(k, e.target.value)}
                />
              ) : (
                <input
                  autoComplete="off"
                  {...shared}
                  onChange={(e) => onChange(k, e.target.value)}
                />
              )}
              <div id={`${id}${k}-w`}>
                <Why text={bad} />
                {!bad && was?.[k] ? (
                  <p className="pk-was">
                    <span>{t.was(was[k])}</span>
                    <button
                      type="button"
                      onClick={() => onReset?.(k)}
                      aria-label={`${t.reset}: ${labels[k]}`}
                    >
                      {t.reset}
                    </button>
                  </p>
                ) : !bad && note?.[k] ? (
                  <p className="pk-was">{note[k]}</p>
                ) : null}
              </div>
            </div>
          );
        },
      )}
    </div>
  );
}

export function TermsFields({
  draft,
  set,
  base,
  wrong,
  shop,
}: {
  draft: Draft;
  set: SetDraft;
  base: Draft | null;
  wrong: ReturnType<typeof check>;
  shop: Shop;
}) {
  const { t } = useSay();
  const id = useId();
  const bp = bpOf(draft.share);
  const away = bp !== null && bp !== shop.bp;
  const oops = (k: 'en' | 'ar' | 'getsEn' | 'getsAr') =>
    wrong[k]
      ? !k.startsWith('gets') && !draft[k].trim()
        ? t.nameEmpty
        : t.wrong[k]
      : false;
  return (
    <>
      <Both
        names={{ en: 'en', ar: 'ar' }}
        labels={t.nameIn}
        value={{ en: draft.en, ar: draft.ar }}
        onChange={(k, v) => set(k)(v)}
        hint={base ? undefined : t.nameHint}
        wrong={{ en: oops('en'), ar: oops('ar') }}
        was={
          base
            ? {
                en: draft.en.trim() !== base.en ? base.en : null,
                ar: draft.ar.trim() !== base.ar ? base.ar : null,
              }
            : undefined
        }
        onReset={(k) => set(k)(base![k])}
      />
      <Both
        area
        names={{ en: 'getsEn', ar: 'getsAr' }}
        labels={t.getsIn}
        value={{ en: draft.getsEn, ar: draft.getsAr }}
        onChange={(k, v) => set(k === 'en' ? 'getsEn' : 'getsAr')(v)}
        hint={{ en: t.getsHints.en, ar: t.getsHints.ar }}
        most={1000}
        wrong={{ en: oops('getsEn'), ar: oops('getsAr') }}
        note={{
          en:
            !draft.getsEn.trim() && draft.getsAr.trim() ? t.oneTongue.en : null,
          ar:
            !draft.getsAr.trim() && draft.getsEn.trim() ? t.oneTongue.ar : null,
        }}
      />
      <div className="pk-share">
        <div>
          <h3>{t.share}</h3>
          <p className="pk-soft">
            {away ? t.shareOther(pct(shop.bp)) : t.shareSame}
          </p>
        </div>
        <Scrub
          name="share"
          label={t.share}
          value={draft.share}
          onText={set('share')}
          now={bp}
          start={shop.bp}
          step={50}
          max={10_000}
          per={8}
          onNumber={(n) => set('share')(String(n / 100))}
          wrong={!!wrong.share}
          note={`${id}-w`}
          after={<small>%</small>}
        />
        <Why id={`${id}-w`} text={wrong.share ? t.wrong.share : false} />
        {base && draft.share !== base.share ? (
          <p className="pk-was">
            <span>{t.was(`${base.share}%`)}</span>
            <button
              type="button"
              onClick={() => set('share')(base.share)}
              aria-label={`${t.reset}: ${t.share}`}
            >
              {t.reset}
            </button>
          </p>
        ) : null}
      </div>
    </>
  );
}
/** The columns of a group, for the picture a new package is placed in. */
export const columns = (shop: Shop, g: Place) =>
  lengths(inGroup(shop.packs, g));
