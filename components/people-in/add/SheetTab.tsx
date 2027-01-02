'use client';

/** A sheet of up to 500 people. It is read here, in the browser; what is wrong is corrected where it stands; then the
    right ones are saved a few at a time, and nobody goes in twice. */
import {
  Check,
  CircleAlert,
  Columns3,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react';
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import type { Locale } from '../../../lib/design/preferences';
import type { Added, InUse } from '../../../lib/client-accounts/add';
import type { LinkOffer } from '../../../lib/registration-links/list-model';
import { calm, Money } from '../../po/links/logic';
import { play } from '../../po/links/motion';
import { newPassword, spoken } from '../model';
import { COLS, dayFrom, letters, type Col } from '../read';
import {
  cell,
  judge,
  MAX_BYTES,
  onlyThese,
  open,
  questions,
  usedKeys,
  type Judged,
  type Refused,
  type Sheet,
  type Used,
} from '../sheet';
import { dayText, num, wordsFor } from '../words';
import type { Lost } from './AddPeople';
import { lengthOf, Ring } from './Agree';
import type { Hold } from './LinkTab';
import { NoOffers } from './Manual';
import { Moments } from './Moments';
import { GLIDE, turn } from './motion';
import { Choose } from './Pop';

/** What the modal knows of the sheet: whether it needs room, and whether the sign-ins are still to be taken along. */
export type Many2 = Hold & { wide: boolean; signs?: boolean; over?: boolean };
export type Many = {
  /** Saves a few at a time. The key makes a row one client however often it is asked; null: no answer at all. */
  save: (
    rows: { key: string; row: Judged; password: string }[],
  ) => Promise<Added[] | null>;
  /** Which numbers, e-mails and usernames of these are in use. null: it couldn't be asked. */
  known: (rows: Judged[]) => Promise<InUse[] | null>;
  /** Somebody is in: the list behind may ask again. */
  came: () => void;
  waiting: string;
};
type Which = 'need' | 'ready' | 'same' | 'all';
const GROUP = 12;
const KEPT = { some: true, wide: false, ask: () => true, back: null };
const give = (name: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), {
    href: url,
    download: name,
  }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
/** The rows that stay close up when one of them has gone. */
const closeUp = (home: HTMLElement | null, change: () => void) => {
  const all = () =>
    [...(home?.querySelectorAll<HTMLElement>('.ad-row[data-row]') ?? [])].slice(
      0,
      24,
    );
  if (calm()) return flushSync(change);
  const was = new Map(
    all().map((el) => [el.dataset.row, el.getBoundingClientRect().top]),
  );
  flushSync(change);
  for (const el of all()) {
    const a = was.get(el.dataset.row),
      b = el.getBoundingClientRect().top;
    if (a !== undefined && Math.abs(a - b) > 1)
      play(
        el,
        [{ transform: `translateY(${a - b}px)` }, { transform: 'none' }],
        { duration: 240, easing: GLIDE },
      );
  }
};

/** A cell nobody has to touch. */
function plainly(s: Sheet, j: Judged, c: Col, l: Locale): ReactNode {
  const raw = cell(s, j.i, c);
  if (c === 'package')
    return j.offer ? (
      <span>
        <bdi>{j.offer.nameEn}</bdi>
        {wordsFor(l).comma}
        {lengthOf(j.offer, l)}
        <small className="ad-cost">
          <Money minor={j.offer.priceMinor} currency={j.offer.currency} />
          {j.parts ? (
            <span>
              {wordsFor(l).comma}
              {wordsFor(l).m.inParts(j.parts.length)}
            </span>
          ) : null}
        </small>
      </span>
    ) : (
      <bdi>{raw}</bdi>
    );
  if (c === 'phone')
    return (
      <bdi dir="ltr">
        {raw
          ? /^(EG)?$/.test(j.person.country)
            ? spoken(j.person.country, j.person.phone, '20')
            : `${j.person.country} ${j.person.phone}`
          : ''}
      </bdi>
    );
  if (c === 'birth') return j.person.birth ? dayText(j.person.birth, l) : raw;
  return <bdi dir={c === 'email' ? 'ltr' : 'auto'}>{raw}</bdi>;
}
/** A row on its way in. Hundreds of them stand there while a few at a time change. */
const Going = memo(function Going({
  s,
  j,
  l,
  isIn,
  asked,
}: {
  s: Sheet;
  j: Judged;
  l: Locale;
  isIn: boolean;
  asked: boolean;
}) {
  const t = wordsFor(l);
  return (
    <div
      className="ad-row"
      role="row"
      data-row={j.i}
      data-in={isIn || undefined}
      data-ask={asked || undefined}
    >
      <span role="cell">
        {isIn ? (
          <Check size={18} strokeWidth={2.8} aria-label={t.inNow} />
        ) : (
          num(j.row)
        )}
      </span>
      {COLS.map((c) => (
        <span key={c} role="cell" data-col={c} data-label={t.col[c]}>
          {plainly(s, j, c, l)}
        </span>
      ))}
    </div>
  );
});

export function SheetTab({
  offers,
  lost,
  many,
  packages,
  l,
  home,
  active,
  given,
  sample,
  onHold,
  onAgain,
}: {
  offers: LinkOffer[] | null;
  lost: Lost;
  many: Many;
  /** Where packages are put on sale. */
  packages: () => void;
  l: Locale;
  home: RefObject<HTMLElement | null>;
  active: boolean;
  /** What was dropped or pasted anywhere on the modal. */
  given: { file?: File; text?: string; n: number } | null;
  sample?: () => File;
  onHold: (h: Many2) => void;
  onAgain: () => void;
}) {
  const t = wordsFor(l);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [no, setNo] = useState<Refused | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [which, setWhich] = useState<Which>('need');
  const [ins, setIns] = useState<ReadonlySet<number>>(new Set());
  /** Who stayed out at the last moment, and why. */
  const [refused, setRefused] = useState<ReadonlyMap<number, string>>(
    new Map(),
  );
  const [used, setUsed] = useState<Used>(new Map());
  const [looking, setLooking] = useState(false);
  const [run, setRun] = useState<{
    name: 'idle' | 'going' | 'checking' | 'cut' | 'done';
    unknown: number[];
  }>({ name: 'idle', unknown: [] });
  const [got, setGot] = useState(false);
  const [sure, setSure] = useState(false);
  const [cols, setCols] = useState(false);
  /** The password and the key of each row, from its first try on. */
  const words = useRef(new Map<number, string>());
  const keys = useRef(new Map<number, string>());
  const names = useRef(new Map<number, string>());
  const tries = useRef(new Map<number, number>());
  const pick = useRef<HTMLInputElement>(null);
  const list = useMemo(() => offers ?? [], [offers]);
  const all = useMemo(
    () => (sheet ? judge(sheet, list, used) : []),
    [sheet, list, used],
  );
  const ask = useMemo(
    () => (sheet ? questions(sheet, all, list) : null),
    [sheet, all, list],
  );
  const good = all.filter(
    (j) => !j.issues.length && j.repeatOf === null && !j.already,
  );
  const need = all.filter((j) => j.issues.length);
  const same = all.filter((j) => j.repeatOf !== null || j.already);
  const odd = all.filter(
    (j) => j.odd && !j.already && j.repeatOf === null,
  ).length;
  const inside = same.filter((j) => j.already).length;
  const started = run.name !== 'idle';
  const busy = run.name === 'going' || run.name === 'checking';

  /* Who is on LIFTER already is asked while the list is being looked at, and again for what is corrected. */
  const { known, came } = many;
  const heard = useRef(new Set<string>());
  useEffect(() => {
    if (started) return;
    const ask = all.filter((j) => {
      if (j.issues.length || j.repeatOf !== null || j.already) return false;
      const k = usedKeys(j.person);
      return !heard.current.has(k.phone) || !heard.current.has(k.email);
    });
    if (!ask.length) return;
    let off = false;
    const id = setTimeout(async () => {
      setLooking(true);
      const got = await known(ask).catch(() => null);
      if (off) return;
      setLooking(false);
      /* Not heard: nothing is claimed. Whoever is on LIFTER is refused when it is saved. */
      ask.forEach((j) => {
        const k = usedKeys(j.person);
        heard.current.add(k.phone).add(k.email);
      });
      if (!got) return;
      setUsed((was) => {
        const now = new Map(was);
        got.forEach((g, i) => {
          const k = usedKeys(ask[i]!.person);
          if (g.phone) now.set(k.phone, g.phone);
          if (g.email) now.set(k.email, g.email);
          if (g.username && ask[i]!.person.username)
            now.set(k.username, g.username);
        });
        return now.size === was.size ? was : now;
      });
    }, 250);
    return () => {
      off = true;
      clearTimeout(id);
    };
  }, [all, known, started]);
  /* Passwords are kept only while they are still to be handed over. */
  useEffect(() => {
    const [w, k] = [words.current, keys.current];
    return () => {
      w.clear();
      k.clear();
    };
  }, []);

  const enter = (s: Sheet) => {
    const first = judge(s, list);
    setReading(null);
    turn(
      home.current,
      () => {
        setNo(null);
        setSheet(s);
        setWhich(first.some((j) => j.issues.length) ? 'need' : 'ready');
        hold.current(true, true);
      },
      { wide: true },
    );
    requestAnimationFrame(() =>
      home.current
        ?.querySelector<HTMLElement>(
          '.ad-method:not([hidden]) .ad-row :is(input, .ad-choose)',
        )
        ?.focus({ preventScroll: true }),
    );
  };
  const take = async (f: File | undefined) => {
    if (!f || started || offers?.length === 0) return;
    setNo(null);
    if (f.size > MAX_BYTES) return setNo('big');
    if (/\.(xlsx?|numbers|pdf|jpe?g|png|zip)$/i.test(f.name))
      return setNo('kind');
    setReading(f.name);
    const s = open(f.name, letters(await f.arrayBuffer()));
    if (typeof s === 'string') {
      setReading(null);
      setNo(s);
    } else enter(s);
  };
  const latest = useRef({ take, enter });
  useEffect(() => {
    latest.current = { take, enter };
  });
  useEffect(() => {
    if (!given) return;
    const go = requestAnimationFrame(() => {
      if (given.file) void latest.current.take(given.file);
      else if (given.text) {
        const s = open(t.sheet, given.text);
        if (typeof s === 'string') setNo(s);
        else latest.current.enter(s);
      }
    });
    return () => cancelAnimationFrame(go);
  }, [given, t.sheet]);

  const hold = useRef((some: boolean, wide: boolean) => {
    onHold({ some, wide, ask: () => !going.current, back: null });
  });
  const going = useRef(false);
  const pressed = useRef(false);
  useEffect(() => {
    going.current = busy;
    if (!busy) pressed.current = false;
  });

  const edit = (
    i: number,
    c: Col,
    v: string,
    means?: Record<string, string>,
  ) => {
    setNo(null);
    setSheet(
      (s) =>
        s && {
          ...s,
          means: { ...s.means, ...means },
          edits: { ...s.edits, [i]: { ...s.edits[i], [c]: v } },
        },
    );
  };
  const settle = (change: () => void) => closeUp(home.current, change);

  /* The list goes along with the ones that have just gone in. */
  const follow = (i: number) =>
    requestAnimationFrame(() =>
      home.current?.querySelector(`.ad-row[data-row="${i}"]`)?.scrollIntoView({
        block: 'center',
        behavior: calm() ? 'auto' : 'smooth',
      }),
    );
  const whyNot = (a: Added): string => {
    if (a.status === 'taken')
      return (['phone', 'email'] as const)
        .flatMap((c) =>
          a.taken[c] ? [`${t.col[c]}: ${t.issue[a.taken[c]!]}`] : [],
        )
        .join(t.comma);
    return a.status === 'gone' || a.status === 'denied'
      ? t.m.why[a.status]
      : a.status === 'unsure'
        ? t.m.why.lost
        : t.m.why.refused;
  };
  const go = async (rows: Judged[], already: ReadonlySet<number>) => {
    setRun({ name: 'going', unknown: [] });
    const done = new Set(already),
      out = new Map(refused),
      unsure: number[] = [];
    for (let k = 0; k < rows.length; k += GROUP) {
      const part = rows
        .slice(k, k + GROUP)
        .filter((j) => !done.has(j.i) && !out.has(j.i));
      if (!part.length) continue;
      const answer = await many
        .save(
          part.map((j) => {
            if (!words.current.has(j.i)) {
              words.current.set(j.i, j.password ?? newPassword());
              keys.current.set(j.i, crypto.randomUUID());
            }
            return {
              key: keys.current.get(j.i)!,
              row: j,
              password: words.current.get(j.i)!,
            };
          }),
        )
        .catch(() => null);
      if (!answer) {
        if (done.size) came();
        setRun({ name: 'cut', unknown: [...unsure, ...part.map((j) => j.i)] });
        follow(part[0]!.i);
        return;
      }
      let stop = false;
      part.forEach((j, n) => {
        const a = answer[n] ?? { status: 'unsure' as const };
        if (a.status === 'in') {
          done.add(j.i);
          names.current.set(j.i, a.username);
          /* Saved before with another password: this one would open nothing. */
          if (!a.kept) words.current.delete(j.i);
          return;
        }
        if (a.status === 'unsure') {
          const times = (tries.current.get(j.i) ?? 0) + 1;
          tries.current.set(j.i, times);
          if (times < 3) return void unsure.push(j.i);
        }
        if (a.status === 'denied') stop = true;
        out.set(j.i, whyNot(a));
      });
      if (stop)
        for (const j of rows)
          if (!done.has(j.i) && !out.has(j.i)) out.set(j.i, t.m.why.denied);
      setIns(new Set(done));
      setRefused(new Map(out));
      follow(part[part.length - 1]!.i);
      if (stop) break;
    }
    if (done.size) came();
    if (unsure.length) {
      setRun({ name: 'cut', unknown: unsure });
      follow(unsure[0]!);
      return;
    }
    /* What needed the room is over: it comes back to its size. */
    turn(
      home.current,
      () => {
        setRun({ name: 'done', unknown: [] });
        /* Nobody got in: there is nothing to take along. */
        setGot(!done.size);
        onHold(
          done.size
            ? { ...KEPT, signs: true }
            : { ...KEPT, some: false, over: true },
        );
      },
      { x: 1 },
    );
    requestAnimationFrame(() =>
      home.current
        ?.querySelector<HTMLElement>('.ad-method:not([hidden]) .ad-go')
        ?.focus({ preventScroll: true }),
    );
  };
  /* The same keys again: whoever was saved is found, whoever wasn't is saved now. */
  const again = () => {
    setRun((r) => ({ ...r, name: 'checking' }));
    return go(good, ins);
  };

  const wrong = (x: Judged['issues'][number]) =>
    x.of ? t.sharedWith(num(x.of)) : t.issue[x.issue];
  const why = (j: Judged) =>
    refused.has(j.i)
      ? refused.get(j.i)!
      : j.already
        ? t.m.already
        : j.repeatOf !== null
          ? t.repeatOf(num(j.repeatOf))
          : j.issues.map((x) => `${t.col[x.col]}: ${wrong(x)}`).join(t.comma);
  const shown: Record<Which, Judged[]> = { all, need, ready: good, same };
  const nextWrong = (from: HTMLElement) => {
    const wrong = [
      ...(home.current?.querySelectorAll<HTMLElement>('.ad-row [data-wrong]') ??
        []),
    ];
    const at = wrong.indexOf(from);
    return wrong[at + 1] ?? wrong[at - 1] ?? null;
  };
  const options = list.map((o) => ({
    id: o.versionId,
    name: o.nameEn,
    find: `${o.nameEn} ${lengthOf(o, l)}`,
    text: (
      <>
        <bdi>{o.nameEn}</bdi>
        {t.comma}
        {lengthOf(o, l)}
      </>
    ),
    end: (
      <em>
        <Money minor={o.priceMinor} currency={o.currency} />
      </em>
    ),
  }));

  const optionsOf = (name: string | null) => [
    ...options.filter((x) => x.name === name),
    ...options.filter((x) => x.name !== name),
  ];
  const box = (j: Judged, c: Col): ReactNode => {
    const bad = j.issues.find((x) => x.col === c);
    const raw = cell(sheet!, j.i, c);
    if (c === 'package')
      return bad && !started ? (
        <Choose
          className="ad-cell-in"
          describedBy={`ad-why-${j.i}-package`}
          label={`${t.col.package}, ${j.person.name}`}
          value={null}
          empty
          invalid
          shown={
            j.offer ? (
              /* Known, but its payments don't add up: its name, whatever the sheet calls it. */
              <span dir="ltr">{j.offer.nameEn}</span>
            ) : raw ? (
              <span dir="auto">{raw}</span>
            ) : (
              t.choosePack
            )
          }
          options={options}
          wide={280}
          onPick={(id) =>
            settle(() =>
              edit(j.i, 'package', `#${id}`, { [`#${id}`.toLowerCase()]: id }),
            )
          }
        />
      ) : (
        plainly(sheet!, j, c, l)
      );
    if (bad && !started)
      return (
        <input
          key={raw}
          data-wrong
          className="ad-cell-in"
          dir={c === 'name' ? 'auto' : 'ltr'}
          defaultValue={raw}
          aria-label={`${t.col[c]}, ${t.row(num(j.row))}`}
          aria-invalid
          aria-describedby={`ad-why-${j.i}-${c}`}
          autoComplete="off"
          spellCheck={false}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            /* Escape gives the cell back what it had; only the next one is about the modal. */
            if (e.key === 'Escape' && e.currentTarget.value !== raw) {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.value = raw;
              e.currentTarget.select();
              return;
            }
            if (e.key !== 'Enter' || e.repeat) return;
            e.preventDefault();
            const el = e.currentTarget,
              v = el.value.trim();
            const next = nextWrong(el);
            const key = next && [
              next.closest<HTMLElement>('.ad-row')!.dataset.row,
              next.closest<HTMLElement>('[data-col]')!.dataset.col,
            ];
            if (v !== raw) settle(() => edit(j.i, c, v));
            const again = home.current?.querySelector<HTMLElement>(
              `.ad-row[data-row="${j.i}"] [data-col="${c}"] input`,
            );
            /* Still wrong: it stays here. Right: on to the next one. */
            const to =
              v !== raw && again
                ? again
                : key
                  ? home.current?.querySelector<HTMLElement>(
                      `.ad-row[data-row="${key[0]}"] [data-col="${key[1]}"] :is(input, button)`,
                    )
                  : null;
            to?.focus({ preventScroll: true });
            to?.scrollIntoView({ block: 'nearest' });
          }}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v !== raw && e.target.isConnected)
              requestAnimationFrame(() => settle(() => edit(j.i, c, v)));
          }}
        />
      );
    return plainly(sheet!, j, c, l);
  };

  const n = all.length;
  const counts = (
    [
      ['need', need.length, t.m.need2],
      ['ready', good.length, t.m.ready2],
      [
        'same',
        same.length,
        !inside ? t.m.same2 : inside === same.length ? t.m.inside2 : t.m.both2,
      ],
      ['all', n, t.m.all],
    ] as const
  ).filter(([k, x]) => x || k === 'ready' || k === which);
  const out = need.length + same.length + refused.size;
  const rest = () =>
    give(
      'not-added.csv',
      onlyThese(
        sheet!,
        [...need, ...same, ...all.filter((j) => refused.has(j.i))],
        why,
      ),
    );

  const giveSigns = () =>
    give(
      'sign-in.csv',
      `\uFEFFname,email,username,password\r\n${all
        .filter((j) => ins.has(j.i))
        .map(
          (j) =>
            /* A name that begins like a sum would be worked out by Excel. */
            `"${j.person.name.replace(/^[=+\-@]+/, '').replaceAll('"', '""')}",${j.person.email},${names.current.get(j.i) ?? ''},${words.current.get(j.i) ?? ''}`,
        )
        .join('\r\n')}`,
    );
  let body: ReactNode, tells: ReactNode, act: ReactNode;
  const none = offers?.length === 0 && !sheet;
  if (lost && !offers) {
    body = <NoOffers lost={lost} l={l} />;
  } else if (none) {
    body = (
      <div className="ad-empty">
        <b>{t.m.noPacks}</b>
        <p>{t.m.noPacksSub}</p>
        <button type="button" className="ad-soft" onClick={packages}>
          {t.openPackages}
        </button>
      </div>
    );
  } else if (!sheet) {
    body = (
      <div
        className="ad-drop"
        data-no={no ?? undefined}
        data-reading={reading ? true : undefined}
      >
        {/* What is expected, as it will stand once it is here: the headings go on to the table. */}
        <div className="ad-shape" aria-hidden>
          {COLS.map((c, i) => (
            <span
              key={c}
              data-col={c}
              style={{ '--i': i } as React.CSSProperties}
            >
              <b data-carry={`col-${c}`}>{t.col[c]}</b>
              <bdi
                dir={c === 'package' ? (l === 'ar' ? 'rtl' : 'ltr') : undefined}
              >
                {t.m.example[c]}
              </bdi>
              <u />
              <u />
            </span>
          ))}
        </div>
        <h3
          data-carry="file"
          role={no ? 'alert' : reading ? 'status' : undefined}
        >
          {reading ??
            (no ? (
              t.bad[no]
            ) : (
              <>
                <span className="ad-only-wide">{t.m.sheetLead}</span>
                <span className="ad-only-phone">{t.m.bring}</span>
              </>
            ))}
        </h3>
        <p>{reading ? t.m.reading : no ? t.m.limits : t.m.sheetOr}</p>
        <button
          type="button"
          className="ad-go"
          data-start
          onClick={() => pick.current!.click()}
        >
          {no ? t.m.tryAnother : t.m.chooseFile}
        </button>
        {no ? null : (
          <small>
            <span className="sr-only">{t.m.needs}. </span>
            <span className="ad-only-phone">{t.m.needs}</span>
            <span className="ad-only-wide">{t.m.anyOrder}</span>
            <span>{t.m.limits}</span>
          </small>
        )}
      </div>
    );
    tells = null;
  } else if (run.name === 'done') {
    body = (
      <div className="ad-results">
        <strong role="status">{t.m.results(num(ins.size))}</strong>
        <Moments
          at={1}
          way={
            got ? null : (
              <a className="ad-way" href={many.waiting}>
                {t.openWaiting}
              </a>
            )
          }
          of={[
            [t.m.saved, t.m.savedSub],
            [t.m.waitsYou, t.m.thenSub],
            [t.m.money, t.m.onApproval],
          ]}
        />
        {out ? (
          <p className="ad-rest">
            <span>
              {t.m.stayOut(out)}
              {refused.size ? `${t.comma}${t.m.refused(refused.size)}` : ''}
            </span>
            <button type="button" className="ad-text" onClick={rest}>
              <Download size={18} aria-hidden />
              {t.m.getThem}
            </button>
          </p>
        ) : null}
      </div>
    );
    tells = (
      <p aria-live="polite" data-bad={(sure && !got) || undefined}>
        {!ins.size
          ? null
          : got
            ? t.m.gotSigns
            : sure
              ? t.m.notGot
              : t.m.signsWhy}
        {/* It can't be known whether a file was kept: until this is closed it can be had again. */}
        {got && ins.size ? (
          <button type="button" className="ad-text" onClick={giveSigns}>
            {t.m.downloadAgain}
          </button>
        ) : null}
      </p>
    );
    act = got ? (
      <a className="ad-go" href={many.waiting}>
        {t.openWaiting}
      </a>
    ) : (
      <button
        type="button"
        className="ad-go"
        onClick={() => {
          giveSigns();
          setGot(true);
          onHold({ ...KEPT, some: false, over: true });
        }}
      >
        <Download size={18} aria-hidden />
        {t.m.getSigns}
      </button>
    );
  } else {
    const rows = shown[which];
    body = (
      <div className="ad-sheet" data-busy={busy || undefined}>
        <header className="ad-file">
          <FileSpreadsheet size={18} aria-hidden />
          <b dir="auto" data-carry="file">
            {sheet.file}
          </b>
          <button
            type="button"
            className="ad-text ad-cols-open"
            aria-expanded={cols}
            onClick={() => setCols((v) => !v)}
          >
            <Columns3 size={18} aria-hidden />
            {t.m.columns}
          </button>
          {started ? null : (
            <button
              type="button"
              className="ad-text"
              onClick={() => pick.current!.click()}
            >
              {t.m.other}
            </button>
          )}
        </header>
        <div className="ad-bar" aria-hidden>
          <i data-part="ready" style={{ flexGrow: good.length }}>
            <i
              style={{
                transform: `scaleX(${good.length ? ins.size / good.length : 0})`,
              }}
            />
          </i>
          {need.length ? (
            <i
              data-part="need"
              style={{ flexGrow: Math.max(need.length, n * 0.02) }}
            />
          ) : null}
          {same.length ? (
            <i
              data-part="same"
              style={{ flexGrow: Math.max(same.length, n * 0.014) }}
            />
          ) : null}
        </div>
        {started ? null : (
          <div className="ad-counts" role="radiogroup" aria-label={t.sheet}>
            {counts.map(([k, x, w]) => (
              <label key={k} data-part={k}>
                <input
                  type="radio"
                  name="ad-which"
                  checked={which === k}
                  onChange={() => {
                    setNo(null);
                    setWhich(k);
                  }}
                />
                <b>{num(x)}</b>
                <span>{w}</span>
              </label>
            ))}
            <Ring on={`${which}${counts.map((x) => x[1]).join()}`} />
          </div>
        )}
        {!started && odd ? <p className="ad-odd">{t.m.odd(odd)}</p> : null}
        {!started && ask?.day ? (
          <div className="ad-quest">
            <p>
              {t.m.whichDate} <bdi dir="ltr">{ask.day}</bdi>
            </p>
            {(['dmy', 'mdy'] as const).map((o) => (
              <button
                key={o}
                type="button"
                className="ad-soft"
                onClick={() => settle(() => setSheet({ ...sheet, order: o }))}
              >
                {dayText(dayFrom(ask.day!, o)!, l)}
              </button>
            ))}
          </div>
        ) : null}
        {started
          ? null
          : ask?.packs.map((q) => (
              <div key={q.key} className="ad-quest">
                <p>
                  {(q.name ? t.m.howLong : t.m.whatIs)(q.words, q.rows.length)}
                </p>
                <Choose
                  className="ad-soft"
                  label={(q.name ? t.m.howLong : t.m.whatIs)(
                    q.words,
                    q.rows.length,
                  )}
                  value={null}
                  shown={t.choosePack}
                  options={optionsOf(q.name)}
                  wide={280}
                  onPick={(id) =>
                    settle(() =>
                      setSheet({
                        ...sheet,
                        means: { ...sheet.means, [q.key]: id },
                      }),
                    )
                  }
                />
              </div>
            ))}
        <div
          className="ad-table"
          role="table"
          aria-label={sheet.file}
          aria-rowcount={rows.length + 1}
          data-which={which}
          data-cols={
            cols || COLS.some((c) => sheet.map[c] === null) || undefined
          }
        >
          <div className="ad-row ad-th" role="row">
            <span role="columnheader">{t.m.row}</span>
            {COLS.map((c) => (
              <span key={c} role="columnheader">
                {started ? (
                  t.col[c]
                ) : (
                  <Choose
                    className="ad-th-in"
                    label={`${t.col[c]}, ${t.m.column}`}
                    value={sheet.map[c] === null ? null : String(sheet.map[c])}
                    empty={sheet.map[c] === null}
                    invalid={sheet.map[c] === null}
                    wide={260}
                    shown={
                      <>
                        <span data-carry={`col-${c}`}>{t.col[c]}</span>
                        {sheet.map[c] === null ? (
                          <small>{t.noColumn}</small>
                        ) : sheet.head[sheet.map[c]!] === t.col[c] ? null : (
                          <small dir="auto">{sheet.head[sheet.map[c]!]}</small>
                        )}
                      </>
                    }
                    options={sheet.head.map((h, k) => ({
                      id: String(k),
                      find: h,
                      text: <bdi>{h}</bdi>,
                      sub: <bdi>{sheet.rows[0]![k] || '…'}</bdi>,
                    }))}
                    onPick={(k) =>
                      settle(() =>
                        setSheet({
                          ...sheet,
                          map: { ...sheet.map, [c]: Number(k) },
                        }),
                      )
                    }
                  />
                )}
              </span>
            ))}
          </div>
          {rows.length ? (
            started ? (
              rows.map((j) => (
                <Going
                  key={j.i}
                  s={sheet}
                  j={j}
                  l={l}
                  isIn={ins.has(j.i)}
                  asked={run.unknown.includes(j.i)}
                />
              ))
            ) : (
              rows.map((j) => (
                <div key={j.i} className="ad-row" role="row" data-row={j.i}>
                  <span role="cell">{num(j.row)}</span>
                  {COLS.map((c) => {
                    const bad = j.issues.find((x) => x.col === c);
                    return (
                      <span
                        key={c}
                        role="cell"
                        data-col={c}
                        data-label={t.col[c]}
                        data-bad={bad ? true : undefined}
                      >
                        {box(j, c)}
                        {bad ? (
                          <>
                            <small id={`ad-why-${j.i}-${c}`}>
                              {wrong(bad)}
                            </small>
                            {bad.issue === 'parts' ? (
                              <button
                                type="button"
                                className="ad-text ad-whole"
                                aria-describedby={`ad-why-${j.i}-${c}`}
                                onClick={() =>
                                  settle(() =>
                                    setSheet({
                                      ...sheet,
                                      whole: { ...sheet.whole, [j.i]: true },
                                    }),
                                  )
                                }
                              >
                                {t.m.payWhole}
                              </button>
                            ) : null}
                          </>
                        ) : c === 'name' &&
                          (j.already || j.repeatOf !== null) ? (
                          <small>
                            {j.already
                              ? t.m.already
                              : t.repeatOf(num(j.repeatOf!))}
                          </small>
                        ) : null}
                      </span>
                    );
                  })}
                </div>
              ))
            )
          ) : (
            <div className="ad-none" role="status">
              <Check size={22} strokeWidth={2.4} aria-hidden />
              <b>
                {which === 'same'
                  ? t.m.noneSame
                  : which === 'ready'
                    ? t.m.noneReady
                    : t.m.noneNeed}
              </b>
              {which === 'need' ? <p>{t.m.noneNeedSub}</p> : null}
            </div>
          )}
        </div>
      </div>
    );
    tells =
      run.name === 'cut' ? (
        <p className="ad-cut" role="alert">
          <CircleAlert size={18} aria-hidden />
          {t.cut(num(ins.size), num(run.unknown.length))}
        </p>
      ) : busy ? (
        <p role="status">
          {run.name === 'checking' ? t.m.asking : t.m.going}
          {/* Heard at every quarter, not at every few. */}
          <span className="sr-only">
            {' '}
            {Math.floor((ins.size / Math.max(1, good.length)) * 4) * 25}%
          </span>
        </p>
      ) : no ? (
        <p role="alert" data-bad>
          {t.bad[no]} {t.m.kept}
        </p>
      ) : looking ? (
        <p role="status">{t.m.checkingAll}</p>
      ) : out ? (
        <p>
          {t.m.stayOut(out)}
          <button type="button" className="ad-text" onClick={rest}>
            <Download size={18} aria-hidden />
            {t.m.getThem}
          </button>
        </p>
      ) : (
        <p>{t.passAll}</p>
      );
    act = (
      <button
        type="button"
        className="ad-go"
        aria-busy={busy || undefined}
        aria-disabled={(!good.length && !need.length) || undefined}
        onKeyDown={(e) => e.repeat && e.preventDefault()}
        onClick={() => {
          if (busy || pressed.current) return;
          if (run.name !== 'cut' && !good.length) {
            if (!need.length) return;
            settle(() => setWhich('need'));
            const first = home.current?.querySelector<HTMLElement>(
              '.ad-row :is(input, .ad-cell-in)',
            );
            first?.focus({ preventScroll: true });
            first?.scrollIntoView({ block: 'nearest' });
            return;
          }
          /* Two presses in one moment are one. */
          pressed.current = true;
          if (run.name === 'cut') return void again();
          setWhich('ready');
          void go(good, ins);
        }}
      >
        {run.name === 'cut' ? <RefreshCw size={18} aria-hidden /> : null}
        <span>
          {busy
            ? t.addingMany(num(ins.size), num(good.length))
            : run.name === 'cut'
              ? t.askAgain
              : good.length
                ? t.addMany(num(good.length))
                : need.length
                  ? t.m.reviewRows(need.length)
                  : t.m.nobody}
        </span>
        {busy ? (
          <LoaderCircle className="ad-spin" size={18} aria-hidden />
        ) : null}
      </button>
    );
  }
  return (
    <section
      className="ad-method"
      role="tabpanel"
      id="ad-panel-sheet"
      aria-labelledby="ad-tab-sheet"
      hidden={!active}
      data-sheet={sheet ? run.name : 'none'}
    >
      <input
        ref={pick}
        type="file"
        accept=".csv,.txt,.tsv,text/csv"
        hidden
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className="ad-scroll">
        <div className={active ? 'ad-now' : undefined}>{body}</div>
      </div>
      <footer className="ad-foot">
        {sheet ? (
          run.name === 'done' ? (
            <button
              type="button"
              className="ad-soft"
              onClick={() => (got || sure ? onAgain() : setSure(true))}
            >
              {sure && !got ? t.m.without : t.m.other}
            </button>
          ) : null
        ) : (
          <>
            <button
              type="button"
              className="ad-text"
              onClick={() =>
                give(
                  'clients.csv',
                  '\uFEFFname,mobile,email,birthday,package,username,password,telegram,installments\r\nمريم عادل السيد,01001234567,mariam@example.com,1998-04-03,Plus 3 months,,,,\r\n',
                )
              }
            >
              <Download size={18} aria-hidden />
              {t.m.template}
            </button>
            {sample && !none ? (
              <button
                type="button"
                className="ad-text"
                data-sample
                onClick={() => void take(sample())}
              >
                {t.sample}
              </button>
            ) : null}
          </>
        )}
        <div className="ad-tells">{tells}</div>
        {act}
      </footer>
    </section>
  );
}
