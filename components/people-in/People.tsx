'use client';

/** A sheet, read through one of its people. A correction says how far it reaches; what helps most rows comes first. */
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Locale } from '../../lib/design/preferences';
import type { LinkOffer } from '../../lib/registration-links/list-model';
import { Money } from '../po/links/logic';
import { lengthOf } from './Deal';
import { Initials } from './Facts';
import { useKeys } from './keys';
import { firstName, newPassword, spoken } from './model';
import { COLS, dayFrom, type Col } from './read';
import {
  cell,
  judge,
  onlyThese,
  questions,
  type Judged,
  type Sheet,
} from './sheet';
import { dayText, num, wordsFor } from './words';

export type Many = {
  /** Saves a few at a time. A row without an answer is unknown, never failed. */
  save: (rows: Judged[]) => Promise<('in' | 'no')[] | null>;
  /** Which of these are in the gym already. */
  find: (rows: Judged[]) => Promise<boolean[]>;
  waiting: string;
};
const GROUP = 12;
const give = (name: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), {
    href: url,
    download: name,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

export function People({
  sheet,
  onSheet,
  offers,
  port,
  l,
}: {
  sheet: Sheet;
  onSheet: (s: Sheet) => void;
  offers: LinkOffer[];
  port: Many;
  l: Locale;
}) {
  const t = wordsFor(l);
  const all = useMemo(() => judge(sheet, offers), [sheet, offers]);
  const ask = useMemo(() => questions(sheet, all), [sheet, all]);
  const [at, setAt] = useState(0);
  const [picking, setPicking] = useState<Col | null>(null);
  const [pack, setPack] = useState<string | null>(null);
  const [ins, setIns] = useState<ReadonlySet<number>>(new Set());
  const [run, setRun] = useState<{
    name: 'idle' | 'going' | 'cut' | 'done';
    unknown: number[];
  }>({ name: 'idle', unknown: [] });
  const words = useRef(new Map<number, string>());
  const me = all[at]!;
  const good = all.filter((j) => !j.issues.length && j.repeatOf === null);
  const need = all.filter((j) => j.issues.length);
  const same = all.filter((j) => j.repeatOf !== null);
  const inPacks = new Set(ask.packs.flatMap((p) => p.rows));
  const single = need.filter(
    (j) => !(inPacks.has(j.i) && j.issues.length === 1),
  );
  const Prev = l === 'ar' ? ChevronRight : ChevronLeft,
    Next = l === 'ar' ? ChevronLeft : ChevronRight;
  const first = firstName(me.person.name) || t.row(num(me.row));
  const box = useRef<HTMLDivElement>(null);
  const show = (i: number, col?: Col) => {
    setAt(i);
    setPicking(null);
    requestAnimationFrame(() => {
      const el = box.current?.querySelector<HTMLElement>(
        col ? `[data-col="${col}"] input` : '[data-col="name"] :is(h2, input)',
      );
      el?.focus({ preventScroll: true });
      /* What is typed takes the place of what is wrong. */
      if (el instanceof HTMLInputElement) el.select();
      if (matchMedia('(max-width: 1239px)').matches)
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };
  useEffect(() => {
    if (!picking && !pack) return;
    const out = (e: Event) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === 'Escape'
          : !(e.target as Element).closest('.pi-menu, [aria-expanded="true"]')
      ) {
        setPicking(null);
        setPack(null);
      }
    };
    addEventListener('pointerdown', out);
    addEventListener('keydown', out);
    return () => {
      removeEventListener('pointerdown', out);
      removeEventListener('keydown', out);
    };
  }, [picking, pack]);

  const go = async (rows: Judged[], already: ReadonlySet<number> = ins) => {
    setRun({ name: 'going', unknown: [] });
    const done = new Set(already);
    for (let k = 0; k < rows.length; k += GROUP) {
      const part = rows.slice(k, k + GROUP).filter((j) => !done.has(j.i));
      if (!part.length) continue;
      for (const j of part)
        if (!words.current.has(j.i)) words.current.set(j.i, newPassword());
      const got = await port.save(part).catch(() => null);
      if (!got) {
        setRun({ name: 'cut', unknown: part.map((j) => j.i) });
        return;
      }
      part.forEach((j, n) => got[n] === 'in' && done.add(j.i));
      setIns(new Set(done));
    }
    setRun({ name: 'done', unknown: [] });
  };
  useKeys(
    t.titleMany,
    [
      [t.next, ['J']],
      [t.prev, ['K']],
    ],
    {
      next: () => at < all.length - 1 && show(at + 1),
      prev: () => at && show(at - 1),
    },
  );
  const again = async () => {
    const lost = all.filter((j) => run.unknown.includes(j.i));
    setRun({ name: 'going', unknown: [] });
    const there = await port.find(lost);
    const next = new Set(ins);
    lost.forEach((j, n) => there[n] && next.add(j.i));
    setIns(next);
    await go(
      good.filter((j) => !next.has(j.i)),
      next,
    );
  };
  const value = (j: Judged, c: Col) => {
    const raw = cell(sheet, j.i, c);
    if (c === 'phone') return raw ? spoken('EG', raw, '20') : '';
    if (c === 'birth')
      return j.person.birth &&
        !j.issues.some((x) => x.col === c && x.issue !== 'future')
        ? dayText(j.person.birth, l)
        : raw;
    if (c === 'package')
      return j.offer ? (
        <span>
          <bdi>{j.offer.nameEn}</bdi>
          {t.comma}
          {lengthOf(j.offer, l)}
        </span>
      ) : (
        <bdi>{raw}</bdi>
      );
    return raw;
  };
  const why = (j: Judged) =>
    j.repeatOf !== null
      ? t.repeatOf(num(j.repeatOf))
      : j.issues
          .map((x) => `${t.col[x.col]}: ${t.issue[x.issue]}`)
          .join(t.comma);
  const line = (c: Col) => {
    const bad = me.issues.find((x) => x.col === c);
    const from = sheet.map[c];
    const mine = sheet.edits[me.i]?.[c] !== undefined;
    return (
      <div
        key={c}
        className="pi-line"
        data-col={c}
        data-bad={!!bad || undefined}
      >
        {c === 'name' ? null : <span className="pi-label">{t.col[c]}</span>}
        {bad && c !== 'package' ? (
          <input
            dir={c === 'name' ? 'auto' : 'ltr'}
            aria-label={`${t.col[c]}, ${t.onlyOne(first)}`}
            defaultValue={cell(sheet, me.i, c)}
            key={`${me.i}${c}`}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v !== cell(sheet, me.i, c))
                onSheet({
                  ...sheet,
                  edits: {
                    ...sheet.edits,
                    [me.i]: { ...sheet.edits[me.i], [c]: v },
                  },
                });
            }}
          />
        ) : c === 'name' ? (
          <h2 dir="auto" tabIndex={-1}>
            {me.person.name || t.row(num(me.row))}
          </h2>
        ) : (
          <b dir={c === 'phone' || c === 'email' ? 'ltr' : undefined}>
            {value(me, c) || '\u00a0'}
          </b>
        )}
        <div className="pi-say" data-bad={!!bad || undefined}>
          {bad ? (
            <span className="pi-why">
              <CircleAlert size={16} aria-hidden />
              {t.issue[bad.issue]}
            </span>
          ) : null}
          {mine ? (
            <span>{t.onlyOne(first)}</span>
          ) : bad && c !== 'package' ? (
            <span className="pi-here">{t.fixOne(first)}</span>
          ) : (
            <button
              type="button"
              className="pi-col"
              aria-expanded={picking === c}
              onClick={() => setPicking(picking === c ? null : c)}
            >
              <span>
                {from === null ? (
                  t.noColumn
                ) : (
                  <>
                    {t.from} <bdi>{sheet.head[from]}</bdi>
                  </>
                )}
              </span>
              <ChevronDown size={15} aria-hidden />
            </button>
          )}
        </div>
        {picking === c ? (
          <div
            className="pi-menu"
            role="listbox"
            aria-label={`${t.col[c]}, ${t.forAll}`}
          >
            <small>{t.forAll}</small>
            {sheet.head.map((h, k) => (
              <button
                key={k}
                type="button"
                role="option"
                aria-selected={k === from}
                onClick={() => {
                  onSheet({ ...sheet, map: { ...sheet.map, [c]: k } });
                  setPicking(null);
                }}
              >
                <span dir="auto">{h}</span>
                <b dir="auto">{sheet.rows[me.i]![k] || '…'}</b>
                {k === from ? <Check size={16} aria-hidden /> : <i />}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  };
  const n = all.length;
  const started = run.name !== 'idle';
  return (
    <div className="pi-sheet">
      <div ref={box} className="pi-person">
        <div className="pi-reader">
          <p>
            <b>{t.reading(first)}</b>
            <small>{t.row(num(me.row))}</small>
          </p>
          <button
            type="button"
            aria-label={t.prev}
            disabled={!at}
            onClick={() => show(at - 1)}
          >
            <Prev size={20} aria-hidden />
          </button>
          <bdi className="pi-at">{t.of(num(at + 1), num(n))}</bdi>
          <button
            type="button"
            aria-label={t.next}
            disabled={at === n - 1}
            onClick={() => show(at + 1)}
          >
            <Next size={20} aria-hidden />
          </button>
        </div>
        <div className="pi-name" data-sheet>
          <Initials
            name={
              me.issues.some((x) => x.issue === 'broken') ? '' : me.person.name
            }
          />
          {line('name')}
        </div>
        <div className="pi-facts" data-solid>
          {COLS.filter((c) => c !== 'name').map(line)}
        </div>
      </div>

      <section className="pi-file" aria-label={t.sheet}>
        <header>
          <FileSpreadsheet size={20} aria-hidden />
          <bdi>{sheet.file}</bdi>
        </header>
        <p className="pi-count" aria-live="polite">
          <b>{num(started ? ins.size : good.length)}</b>
          <span>{started ? t.inNow : t.ready}</span>
        </p>
        <div
          className="pi-bar"
          role="img"
          aria-label={`${t.ready} ${good.length}, ${t.need} ${need.length}, ${t.repeat} ${same.length}`}
        >
          <i
            data-part="good"
            style={{ flexGrow: good.length }}
            data-going={started || undefined}
          >
            <i
              style={{
                inlineSize: `${(ins.size / Math.max(1, good.length)) * 100}%`,
              }}
            />
            {run.unknown.length ? (
              <i
                data-unknown
                style={{
                  inlineSize: `${(run.unknown.length / Math.max(1, good.length)) * 100}%`,
                }}
              />
            ) : null}
          </i>
          {need.length ? (
            <i
              data-part="need"
              style={{ flexGrow: Math.max(need.length, n * 0.03) }}
            />
          ) : null}
          {same.length ? (
            <i
              data-part="same"
              style={{ flexGrow: Math.max(same.length, n * 0.02) }}
            />
          ) : null}
        </div>
        <ul className="pi-parts">
          {need.length ? (
            <li data-part="need">
              <b>{num(need.length)}</b> {t.need}
            </li>
          ) : null}
          {same.length ? (
            <li data-part="same">
              <b>{num(same.length)}</b> {t.repeat}
            </li>
          ) : null}
        </ul>
        <div className="pi-todo">
          {!started && (ask.day || ask.packs.length) ? (
            <div className="pi-group">
              <h3>{t.settle}</h3>
              {ask.day ? (
                <div className="pi-quest">
                  <p>
                    {t.whichDay('')}
                    <bdi>{ask.day}</bdi>
                  </p>
                  <div>
                    {(['dmy', 'mdy'] as const).map((o) => (
                      <button
                        key={o}
                        type="button"
                        onClick={() => onSheet({ ...sheet, order: o })}
                      >
                        {dayText(dayFrom(ask.day!, o)!, l)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {ask.packs.map((q) => (
                <div key={q.key} className="pi-quest">
                  <p>
                    {t.whichPack(q.words)}{' '}
                    <small>{t.inRows(q.rows.length)}</small>
                  </p>
                  <button
                    type="button"
                    className="pi-col"
                    aria-expanded={pack === q.key}
                    onClick={() => setPack(pack === q.key ? null : q.key)}
                  >
                    <span>{t.choosePack}</span>
                    <ChevronDown size={15} aria-hidden />
                  </button>
                  {pack === q.key ? (
                    <div className="pi-menu" role="listbox">
                      {offers.map((o) => (
                        <button
                          key={o.versionId}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => {
                            onSheet({
                              ...sheet,
                              means: { ...sheet.means, [q.key]: o.versionId },
                            });
                            setPack(null);
                          }}
                        >
                          <span>
                            <bdi>{o.nameEn}</bdi>
                            {t.comma}
                            {lengthOf(o, l)}
                          </span>
                          <b>
                            <Money minor={o.priceMinor} currency={o.currency} />
                          </b>
                          <i />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          {single.length || same.length ? (
            <div className="pi-group">
              <h3>{t.oneByOne}</h3>
              <ul className="pi-wrong">
                {[...single, ...same].map((j) => (
                  <li key={j.i}>
                    <button
                      type="button"
                      aria-current={j.i === me.i || undefined}
                      data-same={j.repeatOf !== null || undefined}
                      onClick={() => show(j.i, j.issues[0]?.col)}
                    >
                      <small>{num(j.row)}</small>
                      <span dir="auto">
                        {j.issues.some((x) => x.issue === 'broken')
                          ? t.row(num(j.row))
                          : j.person.name || t.row(num(j.row))}
                      </span>
                      <em>{why(j)}</em>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <footer>
          {run.name === 'cut' ? (
            <>
              <p className="pi-trouble" role="alert">
                <CircleAlert size={18} aria-hidden />
                <span>{t.cut(num(ins.size), num(run.unknown.length))}</span>
              </p>
              <button
                type="button"
                className="pi-go"
                onClick={() => void again()}
              >
                <RefreshCw size={20} aria-hidden />
                <span>{t.askAgain}</span>
              </button>
            </>
          ) : run.name === 'done' ? (
            <>
              <p className="pi-wait" role="status">
                <Check size={20} aria-hidden />
                <b>{t.allIn(num(ins.size))}</b>
                <span>{t.nothingYet}</span>
              </p>
              <a className="pi-go" href={port.waiting}>
                <span>{t.openWaiting}</span>
              </a>
              <button
                type="button"
                className="pi-more"
                onClick={() =>
                  give(
                    'sign-in.csv',
                    `\uFEFFname,email,password\r\n${all
                      .filter((j) => ins.has(j.i))
                      .map(
                        (j) =>
                          `"${j.person.name.replaceAll('"', '""')}",${j.person.email},${words.current.get(j.i)}`,
                      )
                      .join('\r\n')}`,
                  )
                }
              >
                <Download size={18} aria-hidden />
                {t.signFile}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="pi-go"
                disabled={!good.length}
                aria-busy={run.name === 'going' || undefined}
                onClick={() => run.name === 'idle' && void go(good)}
              >
                {run.name === 'going' ? (
                  <LoaderCircle className="pi-spin" size={20} aria-hidden />
                ) : (
                  <UserPlus size={20} aria-hidden />
                )}
                <span>
                  {run.name === 'going'
                    ? t.addingMany(num(ins.size), num(good.length))
                    : t.addMany(num(good.length))}
                </span>
              </button>
              <p className="pi-then">{t.passAll}</p>
            </>
          )}
          {need.length + same.length ? (
            <button
              type="button"
              className="pi-more"
              onClick={() =>
                give('not-added.csv', onlyThese(sheet, [...need, ...same], why))
              }
            >
              <Download size={18} aria-hidden />
              <span>
                {t.stay(need.length + same.length)} <b>{t.download}</b>
              </span>
            </button>
          ) : null}
        </footer>
      </section>
    </div>
  );
}
