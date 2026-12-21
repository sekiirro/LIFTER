/**
 * Concept A — PULSE Workout Digital Book.
 * Pure, database-free renderer driven strictly by `WorkoutBookData`.
 * Never invents tempo, RPE, supersets, dropsets, or exercise images.
 */
import type { CSSProperties } from 'react';
import { brandCssVars } from '../../../../lib/documents/branding';
import {
  DOC_COPY,
  fmtPad2,
  muscleLabel,
} from '../../../../lib/documents/localization';
import {
  PULSE_BUDGETS,
  paginateWorkoutBook,
} from '../../../../lib/documents/pagination';
import type {
  DocumentBrandInfo,
  DocumentLocale,
  WorkoutBookData,
} from '../../../../lib/documents/types';
import {
  PulseInnerPageBg,
  PulseRestWave,
  PulseRoseChart,
  PulseWorkoutCoverBg,
} from '../../charts/PulseCharts';
import {
  BdiNum,
  BoltIcon,
  BookFooter,
  MoonIcon,
  NoteIcon,
  PlayIcon,
  SwapIcon,
  WorkspaceMark,
} from '../../core/BookPrimitives';

export function PulseWorkoutBook({
  data,
  brand,
  locale,
  showCover = true,
  idScope = 'pulse-w',
}: {
  data: WorkoutBookData;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover?: boolean;
  idScope?: string;
}) {
  const c = DOC_COPY[locale];
  const isRtl = locale === 'ar';
  const docId = `${idScope}-${locale}`;
  const sessions = data.days.filter((d) => d.kind === 'session');
  const sessionSlices = paginateWorkoutBook(data.days, PULSE_BUDGETS);
  const coverCount = showCover ? 1 : 0;
  const totalPages = coverCount + 1 + sessionSlices.length;
  const workingSetsList = sessions.map((s) => s.workingSets);
  const maxSets = Math.max(1, ...workingSetsList);

  const tocEntries = sessions.map((session) => {
    const idx = sessionSlices.findIndex(
      (sl) => sl.day.dayNumber === session.dayNumber && !sl.continuation,
    );
    return {
      label: session.title[locale] || session.title.en,
      pageNumber: idx >= 0 ? coverCount + 2 + idx : coverCount + 2,
      href: `#${docId}-d${session.dayNumber}`,
    };
  });

  return (
    <article
      className="bk pulse"
      lang={locale}
      dir={isRtl ? 'rtl' : 'ltr'}
      style={brandCssVars(brand.tokens) as CSSProperties}
    >
      {/* PAGE 1: COVER */}
      {showCover && (
        <section className="pg cv cv-w" id={`${docId}-cover`}>
          <PulseWorkoutCoverBg
            idPrefix={`${docId}-cv`}
            tokens={brand.tokens}
            workingSetsByDay={workingSetsList}
            isRtl={isRtl}
          />
          <div className="pg-in cv-in">
            <div className="cv-top">
              <span className="wm">LIFTER</span>
              <WorkspaceMark brand={brand} />
            </div>
            <div className="cv-mid cv-mid-w">
              <p className="kick">
                {c.trainingProgram}
                {data.weeksLabel
                  ? ` · ${data.weeksLabel[locale] || data.weeksLabel.en}`
                  : ''}
              </p>
              <h1>{data.title[locale] || data.title.en}</h1>
              {data.clientName && (
                <p className="cv-for">
                  {c.preparedFor} <b>{data.clientName}</b>
                </p>
              )}
              {workingSetsList.length > 0 && (
                <div className="cv-art-lab cv-art-w">
                  <span>{c.workingSetsByDay}</span>
                  <b>
                    <BdiNum>{workingSetsList.join(' · ')}</BdiNum>
                  </b>
                </div>
              )}
            </div>
            <div className="cv-bottom">
              <dl className="cv-meta">
                {data.coachName && (
                  <div>
                    <dt>{c.coach}</dt>
                    <dd>{data.coachName}</dd>
                  </div>
                )}
                <div>
                  <dt>{c.revision}</dt>
                  <dd>
                    <BdiNum>{data.revisionLabel}</BdiNum>
                  </dd>
                </div>
                {data.issuedDate && (
                  <div>
                    <dt>{c.issued}</dt>
                    <dd>
                      <BdiNum>{data.issuedDate}</BdiNum>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>{c.sessions}</dt>
                  <dd>
                    <BdiNum>{sessions.length}</BdiNum>
                  </dd>
                </div>
              </dl>
              {data.isSample && (
                <p className="cv-sample">{c.sampleWorkoutNotice}</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* PAGE 2: OVERVIEW */}
      <section className="pg" id={`${docId}-overview`}>
        <PulseInnerPageBg idPrefix={`${docId}-ov`} tokens={brand.tokens} />
        <div className="pg-in">
          <header className="sec-h">
            <span className="sec-no">
              <BdiNum>01</BdiNum>
            </span>
            <div>
              <p className="kick">{c.overview}</p>
              <h2>{c.yourWeek}</h2>
            </div>
            <nav className="toc" aria-label="Contents">
              {tocEntries.map((entry) => (
                <a key={entry.href} href={entry.href}>
                  <span>{entry.label}</span>
                  <b>
                    <BdiNum>{fmtPad2(entry.pageNumber)}</BdiNum>
                  </b>
                </a>
              ))}
            </nav>
          </header>

          {data.days.length > 0 && (
            <div className="ov-week-w">
              <ol className="wk">
                {data.days.slice(0, 7).map((day) => (
                  <li
                    key={day.dayNumber}
                    className={day.kind === 'rest' ? 'wk-rest' : 'wk-training'}
                  >
                    <span className="wk-dot">
                      {day.kind === 'rest' ? <MoonIcon /> : <BoltIcon />}
                    </span>
                    <span className="wk-d">
                      {c.day} <BdiNum>{day.dayNumber}</BdiNum>
                    </span>
                    <b>{day.title[locale] || day.title.en}</b>
                    {day.kind === 'session' && (
                      <em>
                        <BdiNum>{day.workingSets}</BdiNum> {c.sets}
                      </em>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="ov-w-grid">
            <section className="pnl">
              <h4>{c.workingSetsByDay}</h4>
              <div className="sb">
                {sessions.map((session) => {
                  const pct = Math.max(
                    8,
                    (session.workingSets / maxSets) * 100,
                  );
                  return (
                    <div key={session.dayNumber} className="sb-c">
                      <b>
                        <BdiNum>{session.workingSets}</BdiNum>
                      </b>
                      <span className="sb-t">
                        <i style={{ height: `${Math.round(pct)}%` }} />
                      </span>
                      <strong>
                        {session.title[locale] || session.title.en}
                      </strong>
                      <em>
                        <BdiNum>{session.exerciseCount}</BdiNum>{' '}
                        {session.exerciseCount === 1 ? c.exercise : c.exercises}
                      </em>
                    </div>
                  );
                })}
              </div>
            </section>

            {data.muscleSets.length > 0 && (
              <section className="pnl">
                <h4>{c.prescribedSetsByMuscle}</h4>
                <PulseRoseChart
                  entries={data.muscleSets}
                  totalSets={data.totalWorkingSets}
                  setsWord={c.sets}
                  tokens={brand.tokens}
                  locale={locale}
                />
              </section>
            )}
          </div>

          {data.programNotes.length > 0 && (
            <section className="cn-ov">
              <h3>
                <NoteIcon /> {c.programNotes}
              </h3>
              <table className="cn-t">
                <tbody>
                  {Array.from(
                    { length: Math.ceil(data.programNotes.length / 3) },
                    (_, rowIdx) => (
                      <tr key={rowIdx}>
                        {[0, 1, 2].map((col) => {
                          const note = data.programNotes[rowIdx * 3 + col];
                          return (
                            <td key={col}>
                              {note && (
                                <>
                                  <i>
                                    <BdiNum>
                                      {fmtPad2(rowIdx * 3 + col + 1)}
                                    </BdiNum>
                                  </i>
                                  <b>{note.title[locale] || note.title.en}</b>
                                  <p>{note.body[locale] || note.body.en}</p>
                                </>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </section>
          )}

          <p className="fine">{c.workoutFootnote}</p>
        </div>
        <BookFooter
          brand={brand}
          programLabel={c.trainingProgram}
          pageNumber={coverCount + 1}
          totalPages={totalPages}
        />
      </section>

      {/* SESSION PAGES */}
      {sessionSlices.map((slice, idx) => {
        const pageNumber = coverCount + 2 + idx;
        const day = slice.day;
        const primaryMuscles = [
          ...new Set(
            day.exercises
              .map((ex) => ex.primaryMuscle)
              .filter((m): m is string => Boolean(m)),
          ),
        ]
          .slice(0, 4)
          .map((m) => muscleLabel(m, locale))
          .join(' · ');

        return (
          <section
            key={slice.id}
            className="pg pg-day"
            id={!slice.continuation ? `${docId}-d${day.dayNumber}` : undefined}
          >
            <PulseInnerPageBg
              idPrefix={`${docId}-p${pageNumber}`}
              tokens={brand.tokens}
              withHeaderWave
            />
            <div className="pg-in">
              <header className={slice.continuation ? 'dh dh-c' : 'dh dh-w'}>
                <span className="dh-no">
                  <BdiNum>{fmtPad2(day.dayNumber)}</BdiNum>
                </span>
                <div>
                  <p className="kick">
                    <BoltIcon /> {c.day} <BdiNum>{day.dayNumber}</BdiNum>
                    {slice.continuation ? ` · ${c.continued}` : ''}
                  </p>
                  <h2>{day.title[locale] || day.title.en}</h2>
                  {!slice.continuation && primaryMuscles && (
                    <p className="dh-sub">{primaryMuscles}</p>
                  )}
                </div>
                {!slice.continuation && (
                  <dl className="dh-stats">
                    <div>
                      <dd>
                        <BdiNum>{day.exerciseCount}</BdiNum>
                      </dd>
                      <dt>{c.exercises}</dt>
                    </div>
                    <div>
                      <dd>
                        <BdiNum>{day.workingSets}</BdiNum>
                      </dd>
                      <dt>{c.sets}</dt>
                    </div>
                  </dl>
                )}
              </header>

              <div className="exl">
                {slice.exercises.map(({ exercise, index }) => {
                  const sub =
                    locale === 'ar' && exercise.subtitle?.ar
                      ? exercise.subtitle.ar
                      : null;
                  const metaParts = [
                    exercise.rir !== null && exercise.rir !== undefined
                      ? `${c.rir} ${exercise.rir}`
                      : null,
                    exercise.restSec !== null && exercise.restSec !== undefined
                      ? `${exercise.restSec} ${c.sec}`
                      : null,
                  ].filter(Boolean);

                  return (
                    <article key={exercise.id} className="ex">
                      <span className="ex-i">
                        <BdiNum>{fmtPad2(index)}</BdiNum>
                      </span>
                      <div className="ex-m">
                        <h3>
                          <bdi dir="ltr">{exercise.name}</bdi>
                        </h3>
                        {sub && <span className="ex-ar">{sub}</span>}
                        {(exercise.primaryMuscle ||
                          exercise.secondaryMuscles.length > 0 ||
                          exercise.videoUrl) && (
                          <div className="ex-mu">
                            {exercise.primaryMuscle && (
                              <span className="mu-p">
                                {muscleLabel(exercise.primaryMuscle, locale)}
                              </span>
                            )}
                            {exercise.secondaryMuscles.map((sm) => (
                              <span key={sm} className="mu-s">
                                {muscleLabel(sm, locale)}
                              </span>
                            ))}
                            {exercise.videoUrl &&
                              (exercise.videoUrl.startsWith('http') ? (
                                <a
                                  href={exercise.videoUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="vid"
                                >
                                  <PlayIcon /> {c.watchTechnique}
                                </a>
                              ) : (
                                <span className="vid">
                                  <PlayIcon /> {c.watchTechnique}
                                </span>
                              ))}
                          </div>
                        )}
                        {exercise.description && (
                          <p className="ex-ar" style={{ marginTop: '1mm' }}>
                            {exercise.description}
                          </p>
                        )}
                        {exercise.coachingNote && (
                          <p className="ex-cue">
                            <b>{c.coachLabel}</b>{' '}
                            <bdi dir="auto">{exercise.coachingNote}</bdi>
                          </p>
                        )}
                        {exercise.alternatives.map((alt, ai) => (
                          <p key={ai} className="ex-alt">
                            <span className="sw">
                              <SwapIcon /> {c.or}
                            </span>
                            <bdi dir="ltr">{alt.name}</bdi>
                            {alt.note && (
                              <small>
                                {' '}
                                — {alt.note[locale] || alt.note.en}
                              </small>
                            )}
                          </p>
                        ))}
                      </div>
                      <div className="ex-rx">
                        <b>
                          <BdiNum>
                            {exercise.workingSetsCount} × {exercise.repsLabel}
                          </BdiNum>
                        </b>
                        {metaParts.length > 0 && (
                          <span>
                            <BdiNum>{metaParts.join(' · ')}</BdiNum>
                          </span>
                        )}
                      </div>
                      <div className="ex-sets" aria-hidden="true">
                        {Array.from(
                          { length: exercise.workingSetsCount },
                          (_, si) => (
                            <i key={si} />
                          ),
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {slice.trailingRestDays.length > 0 && (
                <div className="rb">
                  <MoonIcon />
                  <b>
                    {slice.trailingRestDays
                      .map((r) => `${c.day} ${r.dayNumber}`)
                      .join(' · ')}
                  </b>
                  <span>
                    {c.restBandTitle} — {c.restBandSub}
                  </span>
                  <PulseRestWave />
                </div>
              )}
            </div>
            <BookFooter
              brand={brand}
              programLabel={c.trainingProgram}
              pageNumber={pageNumber}
              totalPages={totalPages}
              backHref={`#${docId}-overview`}
            />
          </section>
        );
      })}
    </article>
  );
}
