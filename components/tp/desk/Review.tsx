'use client';
/** One check-in, read beside the last one. */
import { Check, CircleAlert, RotateCw, X } from 'lucide-react';
import { type Ref } from 'react';
import { read, type Line, type Read, type Sheet } from './answers';
import type { Row } from './port';
import { useSay, type Say } from './say';
import { context, times, which } from './Threads';
import { Again, Contact, css, Name, Who } from './ui';

export type Act =
  | 'idle'
  | 'busy'
  | 'done'
  | 'lost'
  | 'checking'
  | 'taken'
  | 'gone'
  | 'failed'
  | 'denied';
const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;

/** Ten places, five and five. The upper row is this week, the lower one last week: two lengths that can be counted.
 *  Only where both weeks have a real ten-point answer; a weight or an hour is never made a part of something. */
function Ranks({ now, was }: { now: number; was: number }) {
  const row = (n: number, old?: boolean) => (
    <span data-old={old || undefined}>
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} data-on={i < n || undefined} />
      ))}
    </span>
  );
  return (
    <span className="tdk-ranks" aria-hidden>
      {row(now)}
      {row(was, true)}
    </span>
  );
}
/** The one before, named by its week or by its day. */
const named = (was: Read['was'], { t, date }: Say) =>
  was?.week
    ? {
        it: t(`أسبوع ${was.week}`, `Week ${was.week}`),
        in: t(`أسبوع ${was.week}`, `week ${was.week}`),
      }
    : was?.on
      ? {
          it: t(`يوم ${date(was.on)}`, date(was.on)),
          in: t(`يوم ${date(was.on)}`, date(was.on)),
        }
      : {
          it: t('المرة اللي فاتت', 'Last time'),
          in: t('المرة اللي فاتت', 'last time'),
        };
/** What the same question had last time, right under the answer it belongs to. */
function Before({ x, was, s }: { x: Line; was: Read['was']; s: Say }) {
  const { t } = s,
    then = named(was, s);
  if (x.no === 'first') return null;
  const why =
    x.no === 'newQuestion'
      ? t('سؤال جديد في الفورم', 'New question in the form')
      : x.no === 'notAsked'
        ? t(`${then.it}: السؤال ده ما اتسألش`, `${then.it}: this was not asked`)
        : x.no === 'blank'
          ? t(
              `ما جاوبش عليه ${then.in}`,
              `Left blank ${was?.week ? 'in ' : was?.on ? 'on ' : ''}${then.in}`,
            )
          : null;
  if (why)
    return (
      <dd className="tdk-was" data-none>
        {why}
      </dd>
    );
  return (
    <dd className="tdk-was" data-same={x.same || undefined}>
      <span className="tdk-sr">
        {x.same
          ? t(
              `زي ${then.in}:`,
              `As ${was?.week ? 'in ' : was?.on ? 'on ' : ''}${then.in}:`,
            )
          : `${then.it}:`}
      </span>
      <span aria-hidden>
        {x.kind === 'number' ? t('كان', 'was') : `${then.it}:`}
      </span>{' '}
      <span dir={/\p{L}/u.test(x.was ?? '') ? 'auto' : undefined}>
        {x.was}
        {x.unit && ` ${x.unit}`}
      </span>
      {!!x.delta && (
        <bdi className="tdk-delta" dir="ltr">
          {signed(x.delta)}
        </bdi>
      )}
    </dd>
  );
}
function Answer({ x, was, s }: { x: Line; was: Read['was']; s: Say }) {
  const { t } = s,
    ten = x.scale && x.scale.lo === 0 && x.scale.hi === 10 ? x.scale : null;
  return (
    <div
      className="tdk-a"
      data-kind={x.kind}
      data-gone={x.gone || undefined}
      data-long={
        (x.kind !== 'number' && (x.now ?? '').length > 160) || undefined
      }
    >
      <dt>{x.q}</dt>
      <dd className="tdk-now" data-none={x.now === null || undefined}>
        {/* A long answer reads from its own side; a word or a figure stands under its question. */}
        <span dir={(x.now ?? '').length > 40 ? 'auto' : undefined}>
          {(x.now && <bdi>{x.now}</bdi>) ??
            (x.gone
              ? t('مش في الفورم الجديد', 'Not in the new form')
              : t('ما جاوبش عليه', 'Left blank'))}
          {x.now && x.unit && <em> {x.unit}</em>}
          {x.now && x.scale && (
            <em> {t(`من ${x.scale.hi}`, `of ${x.scale.hi}`)}</em>
          )}
        </span>
        {ten && ten.now !== null && ten.was !== null && (
          <Ranks now={ten.now} was={ten.was} />
        )}
      </dd>
      <Before x={x} was={was} s={s} />
    </div>
  );
}
/** Three to a line at most, never one left alone: neighbours in the form stay neighbours here. */
function lines(all: Line[]): Line[][] {
  const out: Line[][] = [];
  let run: Line[] = [];
  const flush = () => {
    const rows = Math.ceil(run.length / 3);
    for (let r = 0, at = 0; r < rows; r++) {
      const n = Math.ceil((run.length - at) / (rows - r));
      out.push(run.slice(at, at + n));
      at += n;
    }
    run = [];
  };
  for (const x of all) {
    /* An answer that needs the width gets it, in its own place in the form. */
    if (
      x.kind !== 'number' &&
      Math.max((x.now ?? '').length, (x.was ?? '').length) > 60
    ) {
      flush();
      out.push([x]);
    } else run.push(x);
  }
  flush();
  return out;
}

export function Review({
  r,
  sheet,
  again,
  act,
  next,
  from,
  finish,
  check,
  go,
  close,
  note,
  file,
  headRef,
}: {
  r: Row;
  sheet: Sheet | 'busy' | 'unread';
  again: () => void;
  act: Act;
  next: Row | null;
  from: boolean;
  finish: () => void;
  check: () => void;
  go: () => void;
  close: () => void;
  note: (say: string) => void;
  file: string;
  headRef?: Ref<HTMLHeadingElement>;
}) {
  const s = useSay(),
    { t, first, moment } = s,
    got = typeof sheet === 'string' ? null : read(sheet, s.ar),
    when = times(r, s),
    about = context(r, s),
    words = got?.lines.filter((x) => x.kind === 'words') ?? [],
    rest = got?.lines.filter((x) => x.kind !== 'words') ?? [],
    /* The big words are always about the client on the screen; who comes after is said smaller. */
    name = first(r.name),
    after = from
      ? t('وترجع للنهارده', 'then back to Today')
      : next
        ? t(`وبعدها ${first(next.name)}`, `then ${first(next.name)}`)
        : null,
    goOn = from
      ? t('ارجع للنهارده', 'Back to Today')
      : next
        ? t(`افتح ${first(next.name)}`, `Open ${first(next.name)}`)
        : t('ارجع للقايمة', 'Back to the list');
  return (
    <article
      className="tdk-rev"
      data-act={act}
      data-alone={got?.was === null || undefined}
      aria-busy={sheet === 'busy' || undefined}
      aria-labelledby="tdk-rev-h"
    >
      <header className="tdk-rev-top">
        <Who look={r.look} mine={r.mine} size={56} />
        <div>
          <h2 id="tdk-rev-h" ref={headRef} tabIndex={-1}>
            <Name>{r.name}</Name>
          </h2>
          <p>
            {which(r, s)}
            {r.mine && !r.left && (
              <>
                {' '}
                · <em>{t('من عملائك', 'your client')}</em>
              </>
            )}
            {about && <> · {about}</>}
            {got && got.was === null && !r.first && (
              <>
                {' '}
                ·{' '}
                {t(
                  'مفيش متابعة قبلها تتقارن بيها',
                  'nothing earlier to compare with',
                )}
              </>
            )}
            {got?.newForm && (
              <> · {t('الفورم اتغير', 'the form has changed')}</>
            )}
          </p>
        </div>
        <p className="tdk-limit">
          <b data-heat={when.heat}>{when.main}</b>
          {r.due !== null && (
            <span>
              {t('الميعاد', 'due')} <bdi>{moment(r.due)}</bdi>
            </span>
          )}
          <span data-less={r.began <= r.sent + 1 || undefined}>
            {t('اتبعتت', 'sent')} <bdi>{moment(r.sent)}</bdi>
          </span>
        </p>
        <button
          type="button"
          className="tdk-icon tdk-close"
          onClick={close}
          data-tip={
            from
              ? t('ارجع للنهارده', 'Back to Today')
              : t('ارجع للقايمة', 'Back to the list')
          }
          data-tip-key="Esc"
          aria-label={
            from
              ? t('ارجع للنهارده', 'Back to Today')
              : t('ارجع للقايمة', 'Back to the list')
          }
        >
          <X size={18} aria-hidden />
        </button>
      </header>
      {r.refused && (
        <p className="tdk-say" data-tone="late">
          <CircleAlert size={18} aria-hidden />
          <span>
            <b>
              {r.refused.mine
                ? t(
                    'مراجعتك اترفضت، واتخصم 0.5.',
                    'Your review was refused, 0.5 taken off.',
                  )
                : t('المراجعة اترفضت.', 'The review was refused.')}
            </b>{' '}
            {s.say(r.refused.reason)}.{' '}
            {t(
              'رد على العميل وراجعها تاني.',
              'Reply to the client and review it again.',
            )}
          </span>
        </p>
      )}
      {sheet === 'unread' ? (
        <div className="tdk-say" data-tone="late" role="alert">
          <CircleAlert size={18} aria-hidden />
          <span>
            <b>{t('الإجابات ما اتفتحتش.', 'The answers did not open.')}</b>{' '}
            {t(
              'المتابعة لسه مستنية زي ما هي.',
              'The check-in is still waiting, nothing changed.',
            )}
          </span>
          <Again go={again}>{t('جرّب تاني', 'Try again')}</Again>
        </div>
      ) : !got ? (
        <div
          className="tdk-bones"
          role="status"
          aria-label={t('بنفتح الإجابات', 'Opening the answers')}
        >
          {[70, 34, 92, 88, 92, 86, 92, 88, 90].map((w, i) => (
            <i key={i} style={css({ '--w': `${w}%` })} />
          ))}
        </div>
      ) : (
        <div className="tdk-sheet">
          {words.map((x) => (
            <dl key={x.id} className="tdk-words">
              <Answer x={x} was={got.was} s={s} />
            </dl>
          ))}
          {lines(rest).map((line) => (
            <dl key={line[0]!.id} className="tdk-line" data-n={line.length}>
              {line.map((x) => (
                <Answer key={x.id} x={x} was={got.was} s={s} />
              ))}
            </dl>
          ))}
        </div>
      )}
      <footer className="tdk-foot" aria-live="polite">
        {act === 'lost' || act === 'checking' ? (
          <div className="tdk-say" data-tone="late" role="alert">
            <CircleAlert size={18} aria-hidden />
            <span>
              <b>{t('الرد ما وصلش.', 'No reply came back.')}</b>{' '}
              {t(
                'ممكن تكون اتسجلت. اتأكد قبل ما تكمل، مش هتتسجل مرتين.',
                'It may be recorded. Check before going on, it is never counted twice.',
              )}
            </span>
            <button
              type="button"
              className="tdk-btn tdk-go"
              aria-disabled={act === 'checking' || undefined}
              onClick={() => act === 'lost' && check()}
            >
              <RotateCw
                size={18}
                aria-hidden
                data-spin={act === 'checking' || undefined}
              />
              {act === 'checking'
                ? t('بنتأكد', 'Checking')
                : t('اتأكد', 'Check')}
            </button>
          </div>
        ) : act === 'denied' ? (
          <div className="tdk-say" data-tone="late" role="alert">
            <CircleAlert size={18} aria-hidden />
            <span>
              <b>
                {t(
                  'ما اتسجلتش، مبقاش ليك صلاحية هنا.',
                  'Not recorded: you no longer have access here.',
                )}
              </b>{' '}
              {t(
                'ممكن يكون دورك في الجيم ده اتغير.',
                'Your role in this gym may have changed.',
              )}
            </span>
          </div>
        ) : act === 'taken' || act === 'gone' ? (
          <div className="tdk-say" role="alert">
            <Check size={18} aria-hidden />
            <span>
              <b>
                {act === 'taken'
                  ? t(
                      'مدرب تاني راجعها قبلك.',
                      'Another coach reviewed it first.',
                    )
                  : t(
                      'المتابعة دي مش مستنية مراجعة دلوقتي.',
                      'This check-in is not waiting for a review any more.',
                    )}
              </b>{' '}
              {t(
                'مفيش حاجة مطلوبة منك هنا.',
                'Nothing is left for you to do here.',
              )}
            </span>
            <button type="button" className="tdk-btn tdk-go" onClick={go}>
              {goOn}
            </button>
          </div>
        ) : (
          <>
            {act === 'failed' && (
              <p className="tdk-say" data-tone="late" role="alert">
                <CircleAlert size={18} aria-hidden />
                <span>
                  <b>{t('ما اتسجلتش.', 'It was not recorded.')}</b>{' '}
                  {t('جرّب تاني.', 'Try again.')}
                </span>
              </p>
            )}
            <button
              type="button"
              className="tdk-btn tdk-go tdk-main"
              data-tip={t(
                'بتتسجل عندكم بس. مفيش رسالة بتروح للعميل',
                'Recorded for the team only. No message goes to the client',
              )}
              data-done={act === 'done' || undefined}
              aria-disabled={
                (act !== 'idle' && act !== 'failed') || !got || undefined
              }
              onClick={() =>
                (act === 'idle' || act === 'failed') && got && finish()
              }
            >
              {act === 'busy' ? (
                <RotateCw size={18} data-spin aria-hidden />
              ) : (
                <Check size={18} strokeWidth={2.6} aria-hidden />
              )}
              <span>
                {act === 'busy'
                  ? t('بنسجلها', 'Recording')
                  : act === 'done'
                    ? r.cover
                      ? t('اتسجلت، تغطية', 'Recorded, cover')
                      : t('اتسجلت', 'Recorded')
                    : t(`راجعت ${name}`, `Reviewed ${name}`)}
                {act === 'done' ? (
                  <small>{t(`متابعة ${name}`, `${name}’s check-in`)}</small>
                ) : (
                  after && <small>{after}</small>
                )}
              </span>
            </button>
            <Contact
              who={{
                ...r,
                phone:
                  typeof sheet === 'string' || sheet.phone === undefined
                    ? r.phone
                    : sheet.phone,
              }}
              waiting={sheet === 'busy'}
              wide
              file={file}
              note={note}
            />
            {r.cover && act !== 'done' && (
              <p className="tdk-cover">
                {t(
                  'عميل مدرب تاني. دي تغطية، 0.5 نقطة لو اتقبلت.',
                  'Another coach’s client. This is cover, 0.5 point if accepted.',
                )}
              </p>
            )}
          </>
        )}
      </footer>
    </article>
  );
}
