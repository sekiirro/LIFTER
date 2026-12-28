'use client';

/* The last look before an update goes out, and the truth about whether it did. */
import {
  BellOff,
  CalendarClock,
  Check,
  CloudOff,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import {
  VERSION,
  type Portal,
  type Release,
  type Tour,
} from '../../../lib/platform-owner/releases';
import {
  nextVersion,
  troubles,
  usedVersions,
  type Lang,
  type Row,
  type Trouble,
} from '../../../lib/releases/model';
import { Cover } from '../../releases/message/Cover';
import { HowClause, setPortals, WhoClause } from './Clauses';
import {
  APP,
  BLOCK,
  cap,
  count,
  deskCopy,
  fill,
  people,
  whenText,
  type DeskCopy,
} from './copy';
import { useDesk, type Audience, type Why } from './port';
import { Btn, Tray } from './ui';

export function troubleText(t: Trouble, lang: Lang, c: DeskCopy): string {
  const ar = lang === 'ar';
  const inL = (l: Lang) =>
    ar
      ? l === 'ar'
        ? 'بالعربي'
        : 'بالإنجليزي'
      : l === 'ar'
        ? 'in Arabic'
        : 'in English';
  const place = (at: Extract<Trouble, { at: unknown }>['at']) =>
    `${at.portal ? (ar ? `، ${APP[at.portal].ar}` : `, ${APP[at.portal].en}`) : ''}${at.screen > 0 ? `, ${fill(c.partN, { n: at.screen + 1 })}` : ''}`.replaceAll(
      ', ',
      ar ? '، ' : ', ',
    );
  switch (t.kind) {
    case 'title':
      return ar ? `العنوان ${inL(t.lang)}` : `The title ${inL(t.lang)}`;
    case 'summary':
      return ar
        ? `السطر اللي في القايمة ${inL(t.lang)}`
        : `The line for the list ${inL(t.lang)}`;
    case 'version':
      return ar ? 'رقم الإصدار' : 'The version number';
    case 'version_used':
      return ar
        ? 'رقم الإصدار مستخدم قبل كده'
        : 'The version number is already used';
    case 'version_form':
      return ar
        ? 'رقم الإصدار مكتوب غلط'
        : 'The version number isn’t written right';
    case 'nobody':
      return ar ? 'هيوصل لمين' : 'Who gets it';
    case 'nowhere':
      return ar ? 'أنهي مساحات' : 'Which workspaces';
    case 'past':
      return ar ? 'المعاد ده عدّى' : 'That time has passed';
    case 'no_screen':
      return ar ? 'لسه مفيش كلام' : 'There is nothing in it yet';
    case 'words':
      return `${BLOCK[t.type][lang]} ${inL(t.lang)}${place(t.at)}`;
    case 'media':
      return `${BLOCK[t.type][lang]}${place(t.at)}`;
    case 'page':
      return t.reason === 'none'
        ? ar
          ? 'زرار من غير صفحة'
          : 'A button without a page'
        : ar
          ? `زرار بيفتح صفحة مش عند ${APP[t.portal].ar}`
          : `A button opens a page ${people([t.portal], 'en')} don’t have`;
    case 'tour':
      return t.reason === 'none'
        ? ar
          ? 'زرار من غير جولة'
          : 'A button without a tour'
        : ar
          ? `زرار بيبدأ جولة مش بتاعة ${APP[t.portal].ar}`
          : `A button starts a tour ${people([t.portal], 'en')} can’t take`;
  }
}

type Step = 'look' | 'sending' | 'checking' | 'no' | 'unknown' | 'was';

const inCairo = (local: string): Date | null => {
  if (!local) return null;
  // The clock of this computer may be anywhere: read the time as Cairo's.
  const guess = new Date(`${local}:00Z`);
  const shown = new Date(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Africa/Cairo',
      dateStyle: 'short',
      timeStyle: 'medium',
    })
      .format(guess)
      .replace(' ', 'T') + 'Z',
  );
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime()));
};

/** A time as Cairo's clock writes it, for the field that asks for one. */
const cairoField = (iso: string) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Cairo',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(iso))
    .replace(' ', 'T');

/** The workspaces whose clients will not get it, read again whenever who gets it changes. `undefined` while asking. */
function useAudience(row: Row) {
  const { audience } = useDesk();
  const clients = row.portals.includes('client');
  const ids =
    row.audience.scope === 'workspaces' ? row.audience.workspaceIds : null;
  const key = clients && ids?.length !== 0 ? JSON.stringify(ids) : '';
  const [got, setGot] = useState<{ key: string; is: Audience | null } | null>(
    null,
  );
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!key) return;
    let on = true;
    void audience(JSON.parse(key) as string[] | null).then(
      (is) => on && setGot({ key, is }),
    );
    return () => {
      on = false;
    };
  }, [key, turn, audience]);
  return {
    needed: key !== '',
    is: got?.key === key ? got.is : undefined,
    again: () => {
      setGot(null);
      setTurn((n) => n + 1);
    },
  };
}

export function SendPanel({
  row,
  rows,
  tours,
  lang,
  view,
  onChange,
  onGo,
  onBusy,
  onClose,
  onSent,
  onArrived,
  onClash,
}: {
  row: Row;
  rows: readonly Row[];
  tours: readonly Tour[];
  lang: Lang;
  view: Portal;
  onChange: (r: Row) => void;
  onGo: (t: Trouble) => void;
  onBusy: (b: boolean) => void;
  onClose: () => void;
  onSent: () => void;
  /** It went out: the page shows it going. */ onArrived: (
    how: 'out' | 'planned',
    sent: Row,
  ) => void;
  /** Another window was first: the page asks what to do. */ onClash: (
    why: Extract<Why, 'elsewhere' | 'not_draft' | 'gone'>,
  ) => void;
}) {
  const c = deskCopy(lang);
  const desk = useDesk();
  const [step, setStep] = useState<Step>(
    row.attempt
      ? row.attempt.result === 'unknown'
        ? 'checking'
        : 'no'
      : 'look',
  );
  const [later, setLater] = useState(false);
  const [local, setLocal] = useState('');
  const [now] = useState(() => Date.now());
  const [who, setWho] = useState(false);
  const [ack, setAck] = useState(false);
  const [asked, setAsked] = useState(false);
  const [taken, setTaken] = useState<{
    title: { en: string; ar: string };
  } | null>(null);
  /** Said on top of the last look: what changed since the page was opened. */
  const [word, setWord] = useState('');
  const who2 = useAudience(row);
  const everyOff = Boolean(
    who2.is && who2.is.total > 0 && who2.is.off === who2.is.total,
  );
  const nobody = everyOff && row.portals.length === 1;
  const box = useRef<HTMLDivElement>(null);
  const auto = row.delivery === 'automatic';
  const sendAt = later ? inCairo(local) : null;
  const stops = troubles(row, tours, {
    sendAt,
    used: usedVersions(rows, row.id),
  });
  /** Apps where a button would lead nowhere. The others can still get it. */
  const dead = [
    ...new Set(
      stops.flatMap((t) =>
        (t.kind === 'page' || t.kind === 'tour') && t.reason !== 'none'
          ? [t.portal]
          : [],
      ),
    ),
  ];
  const canDrop = dead.length > 0 && dead.length < row.portals.length;
  const hadTime = row.plannedAt ?? null;
  const timeOk = hadTime !== null && Date.parse(hadTime) > now;
  const list = people(row.portals, lang);
  const to = lang === 'ar' ? people(row.portals, 'ar', true) : list;
  const busy = step === 'sending' || step === 'checking';
  const goTo = (t: Trouble) =>
    t.kind === 'nobody' || t.kind === 'nowhere'
      ? setWho(true)
      : t.kind === 'past'
        ? box.current
            ?.querySelector<HTMLElement>('[type="datetime-local"]')
            ?.focus()
        : onGo(t);

  const look = async () => {
    setStep('checking');
    const fate = await desk.check(row.id);
    if (fate === 'out' || fate === 'planned') return setStep('was');
    if (fate === null) {
      onChange({
        ...row,
        attempt: {
          at: row.attempt?.at ?? new Date().toISOString(),
          result: 'unknown',
          key: row.attempt?.key ?? '',
        },
      });
      return setStep('unknown');
    }
    onBusy(false);
    if (fate === 'gone') return onClash('gone');
    onChange({
      ...row,
      attempt: {
        at: row.attempt?.at ?? new Date().toISOString(),
        result: 'not_sent',
        key: '',
      },
    });
    setStep('no');
  };
  // Opened on an open question: it asks at once, and never repeats an old answer.
  const [reopened] = useState(row.attempt?.result === 'unknown');
  const once = useRef(false);
  useEffect(() => {
    if (once.current || !reopened) return;
    once.current = true;
    void look();
    // Only when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const going = useRef(false);
  const send = async () => {
    setAsked(true);
    setWord('');
    if (stops.length) return goTo(stops[0]!);
    // Who is left out has to be known, and seen, before it goes.
    if (
      (auto && !ack) ||
      (later && !sendAt) ||
      nobody ||
      (who2.needed && !who2.is)
    ) {
      window.setTimeout(
        () => box.current?.querySelector<HTMLElement>('[data-stop]')?.focus(),
        0,
      );
      return;
    }
    // Two presses at once are one press.
    if (going.current) return;
    going.current = true;
    setStep('sending');
    onBusy(true);
    const answer = await desk.send(row, sendAt?.toISOString() ?? null);
    going.current = false;
    if (answer.ok) return onArrived(later ? 'planned' : 'out', answer.row);
    // No answer: it may have arrived. That is asked, never guessed.
    if (answer.code === 'unknown') return void (await look());
    onBusy(false);
    if (
      answer.code === 'elsewhere' ||
      answer.code === 'not_draft' ||
      answer.code === 'gone'
    )
      return onClash(answer.code);
    if (answer.code === 'connection') {
      onChange({
        ...row,
        attempt: { at: new Date().toISOString(), result: 'not_sent', key: '' },
      });
      return setStep('no');
    }
    if (answer.code === 'version')
      setTaken(answer.taken ?? { title: { en: '', ar: '' } });
    setWord(
      answer.code === 'signed_out'
        ? c.signedOut
        : answer.code === 'blocked' || answer.code === 'refused'
          ? c.blockedNow
          : '',
    );
    setStep('look');
  };
  // The panel's words change under the reader: the new heading is read out and holds the focus.
  const head = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else head.current?.focus();
  }, [step]);

  const over = step === 'was';
  const close = () => (over ? onSent() : onClose());
  const free = nextVersion(rows);
  // Something people must finish opens before anything ordinary does.
  const ahead =
    auto && row.dismissal === 'once'
      ? rows.find(
          (r) =>
            r.id !== row.id &&
            r.status === 'published' &&
            r.delivery === 'automatic' &&
            r.dismissal === 'until_finished' &&
            r.portals.some((p) => row.portals.includes(p)),
        )
      : undefined;
  return (
    <Dialog.Root open onOpenChange={(o) => (o || busy ? undefined : close())}>
      <Dialog.Portal>
        <Dialog.Overlay className="rd-veil" />
        <Dialog.Content
          ref={box}
          className="rd rd-send"
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          lang={lang}
          aria-describedby={undefined}
          onInteractOutside={(e) => busy && e.preventDefault()}
        >
          {step === 'look' ? (
            <>
              <div className="rd-send-top">
                <Cover release={row} lang={lang} />
                <div>
                  <Dialog.Title ref={head} tabIndex={-1}>
                    {c.before}
                  </Dialog.Title>
                  <p>
                    {row.title[lang].trim() ||
                      row.title[lang === 'ar' ? 'en' : 'ar'].trim() ||
                      c.untitled}
                  </p>
                </div>
              </div>
              <div className="rd-say">
                <WhoClause
                  release={row}
                  onChange={(r) => onChange(r as Row)}
                  lang={lang}
                  view={view}
                  open={who}
                  onOpen={setWho}
                  big
                />
                <HowClause
                  release={row}
                  onChange={(r: Release) => {
                    setAck(false);
                    onChange(r as Row);
                  }}
                  lang={lang}
                  big
                />
              </div>
              {word ? (
                <p className="rd-word" role="alert">
                  {word}
                </p>
              ) : null}
              {who2.needed ? (
                who2.is === undefined ? (
                  <p className="rd-off" data-wait role="status">
                    {c.offWait}
                  </p>
                ) : who2.is === null ? (
                  <p className="rd-off" data-bad role="alert">
                    <span>{c.offFail}</span>
                    <button type="button" data-stop onClick={who2.again}>
                      {c.again}
                    </button>
                  </p>
                ) : nobody ? (
                  <div className="rd-stop" role="alert">
                    <b>{c.offAll}</b>
                    <Btn look="soft" data-stop onClick={() => setWho(true)}>
                      {c.changeWho}
                    </Btn>
                  </div>
                ) : who2.is.off ? (
                  <p className="rd-off">
                    <BellOff size={18} aria-hidden />
                    <span>
                      {fill(who2.is.off === 1 ? c.off1 : c.offN, {
                        off: who2.is.off,
                        total: who2.is.total,
                        names: named(who2.is, lang, c),
                      })}
                    </span>
                  </p>
                ) : null
              ) : null}
              {taken ? (
                <div className="rd-stop" role="alert">
                  <b>
                    {taken.title.en
                      ? fill(c.takenV, {
                          v: row.version,
                          title: taken.title[lang],
                        })
                      : troubleText({ kind: 'version_used' }, lang, c)}
                  </b>
                  <p>{c.takenBody}</p>
                  <Btn
                    look="soft"
                    data-stop
                    onClick={() => {
                      onChange({ ...row, version: free });
                      setTaken(null);
                    }}
                  >
                    {fill(c.versionUse, { v: free })}
                  </Btn>
                </div>
              ) : null}
              {stops.length ? (
                <div className="rd-stop">
                  <b>{count(stops.length, c.stop1, c.stopN, lang)}</b>
                  <ul>
                    {stops.map((t, i) => (
                      <li key={i}>
                        <button type="button" data-stop onClick={() => goTo(t)}>
                          <span>{troubleText(t, lang, c)}</span>
                          <span>{c.go}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {canDrop ? (
                    <Btn
                      look="soft"
                      data-stop
                      onClick={() =>
                        onChange(
                          setPortals(
                            row,
                            row.portals.filter((p) => !dead.includes(p)),
                          ) as Row,
                        )
                      }
                    >
                      {fill(c.without, {
                        who:
                          lang === 'ar'
                            ? people(dead, 'ar')
                            : people(dead, 'en'),
                      })}
                    </Btn>
                  ) : null}
                </div>
              ) : null}
              <div className="rd-when">
                <Tray
                  label={c.at}
                  value={later ? 'later' : 'now'}
                  onChange={(v) => setLater(v === 'later')}
                  options={[
                    { value: 'now', label: c.now },
                    { value: 'later', label: c.later },
                  ]}
                />
                {later ? (
                  <label>
                    {c.at}
                    <input
                      className="rd-input"
                      type="datetime-local"
                      min={cairoField(new Date(now).toISOString())}
                      value={local}
                      data-stop={asked && !sendAt ? '' : undefined}
                      aria-invalid={(asked && !sendAt) || undefined}
                      onChange={(e) => setLocal(e.target.value)}
                    />
                  </label>
                ) : null}
                {hadTime ? (
                  timeOk ? (
                    <button
                      type="button"
                      className="rd-had"
                      aria-pressed={later && local === cairoField(hadTime)}
                      onClick={() => {
                        setLater(true);
                        setLocal(cairoField(hadTime));
                      }}
                    >
                      <CalendarClock size={17} aria-hidden />
                      {fill(c.sameTime, { t: whenText(hadTime, lang) })}
                    </button>
                  ) : (
                    <p className="rd-soft">{c.timeGone}</p>
                  )
                ) : null}
              </div>
              {ahead ? (
                <p className="rd-soft">
                  {fill(c.firstOther, { title: ahead.title[lang] })}
                </p>
              ) : null}
              {auto ? (
                <div className="rd-ack" data-bad={(asked && !ack) || undefined}>
                  <label className="rd-pick" data-on={ack || undefined}>
                    <input
                      type="checkbox"
                      checked={ack}
                      data-stop={!ack ? '' : undefined}
                      onChange={(e) => setAck(e.target.checked)}
                      aria-describedby={
                        asked && !ack ? 'rd-ack-why' : undefined
                      }
                    />
                    <span>{c.ack}</span>
                  </label>
                  {asked && !ack ? (
                    <p id="rd-ack-why" className="rd-bad" role="alert">
                      {c.ackNeeded}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <footer>
                <Btn look="main" onClick={() => void send()}>
                  {stops.length
                    ? c.fixFirst
                    : fill(later ? c.sendLater : c.sendNow, { who: to || '…' })}
                </Btn>
                <Btn look="quiet" onClick={onClose}>
                  {c.cancel}
                </Btn>
              </footer>
            </>
          ) : (
            <div className="rd-fate" data-step={step}>
              {busy ? (
                <LoaderCircle className="rd-spin" size={28} aria-hidden />
              ) : over ? (
                <Check size={28} aria-hidden />
              ) : step === 'no' ? (
                <CloudOff size={28} aria-hidden />
              ) : (
                <TriangleAlert size={28} aria-hidden />
              )}
              <Dialog.Title ref={head} tabIndex={-1}>
                {step === 'sending'
                  ? c.sending
                  : step === 'checking'
                    ? reopened
                      ? c.asking
                      : c.checking
                    : step === 'no'
                      ? c.noGo
                      : step === 'unknown'
                        ? c.still
                        : c.wasOut}
              </Dialog.Title>
              {step === 'no' ? (
                <>
                  {row.attempt ? (
                    <p className="rd-soft">
                      {cap(whenText(row.attempt.at, lang))}
                    </p>
                  ) : null}
                  <p>{c.noGoBody}</p>
                  <p>{c.noGoSafe}</p>
                </>
              ) : step === 'unknown' ? (
                <p>{c.stillBody}</p>
              ) : step === 'was' ? (
                <p>{c.wasOutBody}</p>
              ) : null}
              {busy ? null : (
                <footer>
                  {step === 'no' ? (
                    <>
                      <Btn
                        look="main"
                        onClick={() => {
                          desk.forget(row.id);
                          onChange({ ...row, attempt: null });
                          setStep('look');
                        }}
                      >
                        {c.again}
                      </Btn>
                      <Btn look="quiet" onClick={onClose}>
                        {c.cancel}
                      </Btn>
                    </>
                  ) : step === 'unknown' ? (
                    <>
                      <Btn look="main" onClick={() => void look()}>
                        {c.check}
                      </Btn>
                      <Btn look="quiet" onClick={onClose}>
                        {c.close}
                      </Btn>
                    </>
                  ) : (
                    <Btn look="main" onClick={onSent}>
                      {c.done}
                    </Btn>
                  )}
                </footer>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
/** The names of those that switched it off; more than three are counted. */
function named(a: Audience, lang: Lang, c: DeskCopy): string {
  const list = a.names.slice(0, 3).map((n) => `\u2068${n}\u2069`);
  const more = a.off - list.length;
  const joined = list.join(lang === 'ar' ? '، ' : ', ');
  return more > 0 ? `${joined} ${fill(c.others, { n: more })}` : joined;
}
export const goodVersion = (v: string) => VERSION.test(v.trim());
