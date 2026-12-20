/**
 * Concept B — SPECTRUM Workout Digital Book.
 * Stacked muscle-coloured working-set tiles on cover, stacked columns + ranked
 * horizontal muscle bars on overview, and muscle-coded exercise badges.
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
  SpectrumPageBg,
  SpectrumWorkoutCoverBg,
  spectrumMuscleColor,
} from '../../charts/SpectrumCharts';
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

export function SpectrumWorkoutBook({
  data,
  brand,
  locale,
  showCover = true,
  idScope = 'spectrum-w',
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
  const maxDaySets = Math.max(1, ...sessions.map((s) => s.workingSets));
  const maxMuscleSets = Math.max(1, ...data.muscleSets.map((m) => m.sets));

  return (
    <article
      className="bk spectrum"
      lang={locale}
      dir={isRtl ? 'rtl' : 'ltr'}
      style={brandCssVars(brand.tokens) as CSSProperties}
    >
      {showCover && (
        <section className="pg cv cv-w" id={`${docId}-cover`}>
          <SpectrumWorkoutCoverBg
            tokens={brand.tokens}
            sessions={sessions}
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
              {data.muscleSets.length > 0 && (
                <p className="cv-key cv-key-w">
                  <span>{c.workingSetsByDay}</span>
                  {data.muscleSets.map((m) => (
                    <em key={m.code}>
                      <i style={{ background: spectrumMuscleColor(m.code) }} />
                      {muscleLabel(m.code, locale)}
                    </em>
                  ))}
                </p>
              )}
            </div>
            {sessions.slice(0, 5).map((s, idx) => (
              <div
                key={s.dayNumber}
                className="cv-cl"
                style={{
                  [isRtl ? 'left' : 'right']:
                    `${(sessions.length - 1 - idx) * 23 - 5}mm`,
                }}
              >
                <b>
                  <BdiNum>{s.workingSets}</BdiNum>
                </b>
                {s.title[locale] || s.title.en}
              </div>
            ))}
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

      <section className="pg" id={`${docId}-overview`}>
        <SpectrumPageBg tokens={brand.tokens} />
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
              {sessions.map((s) => {
                const idx = sessionSlices.findIndex(
                  (sl) => sl.day.dayNumber === s.dayNumber && !sl.continuation,
                );
                return (
                  <a key={s.dayNumber} href={`#${docId}-d${s.dayNumber}`}>
                    <span>{s.title[locale] || s.title.en}</span>
                    <b>
                      <BdiNum>
                        {fmtPad2(
                          idx >= 0 ? coverCount + 2 + idx : coverCount + 2,
                        )}
                      </BdiNum>
                    </b>
                  </a>
                );
              })}
            </nav>
          </header>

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

          <div className="ov-w-grid">
            <section className="pnl">
              <h4>{c.workingSetsByDay}</h4>
              <div className="sb">
                {sessions.map((session) => {
                  let bottom = 0;
                  return (
                    <div key={session.dayNumber} className="sb-c">
                      <b>
                        <BdiNum>{session.workingSets}</BdiNum>
                      </b>
                      <span className="sb-t sb-st">
                        {session.exercises.map((ex) => {
                          if (ex.workingSetsCount <= 0) return null;
                          const h = (ex.workingSetsCount / maxDaySets) * 100;
                          const cur = bottom;
                          bottom += h;
                          return (
                            <i
                              key={ex.id}
                              style={{
                                bottom: `${cur}%`,
                                height: `${h}%`,
                                background: spectrumMuscleColor(
                                  ex.primaryMuscle,
                                ),
                              }}
                            />
                          );
                        })}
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
                <table className="hb">
                  <tbody>
                    {data.muscleSets.map((m) => (
                      <tr key={m.code}>
                        <th>{muscleLabel(m.code, locale)}</th>
                        <td>
                          <span className="hb-t">
                            <i
                              style={{
                                width: `${Math.round((m.sets / maxMuscleSets) * 100)}%`,
                                background: spectrumMuscleColor(m.code),
                              }}
                            />
                          </span>
                        </td>
                        <td className="hb-v">
                          <BdiNum>{m.sets}</BdiNum>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="hb-tot">
                  <BdiNum>{data.totalWorkingSets}</BdiNum> {c.sets}
                </p>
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

      {sessionSlices.map((slice, idx) => {
        const pageNumber = coverCount + 2 + idx;
        const day = slice.day;
        return (
          <section
            key={slice.id}
            className="pg pg-day"
            id={!slice.continuation ? `${docId}-d${day.dayNumber}` : undefined}
          >
            <SpectrumPageBg tokens={brand.tokens} />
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
                  const pColor = spectrumMuscleColor(exercise.primaryMuscle);
                  const meta = [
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
                        <em style={{ background: pColor }}>
                          <BdiNum>{fmtPad2(index)}</BdiNum>
                        </em>
                      </span>
                      <div className="ex-m">
                        <h3>
                          <bdi dir="ltr">{exercise.name}</bdi>
                        </h3>
                        {locale === 'ar' && exercise.subtitle?.ar && (
                          <span className="ex-ar">{exercise.subtitle.ar}</span>
                        )}
                        <div className="ex-mu">
                          {exercise.primaryMuscle && (
                            <span
                              className="mu-p"
                              style={{ background: pColor }}
                            >
                              {muscleLabel(exercise.primaryMuscle, locale)}
                            </span>
                          )}
                          {exercise.secondaryMuscles.map((sm) => {
                            const sc = spectrumMuscleColor(sm);
                            return (
                              <span
                                key={sm}
                                className="mu-s"
                                style={{ borderColor: sc, color: sc }}
                              >
                                {muscleLabel(sm, locale)}
                              </span>
                            );
                          })}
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
                        {meta.length > 0 && (
                          <span>
                            <BdiNum>{meta.join(' · ')}</BdiNum>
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
