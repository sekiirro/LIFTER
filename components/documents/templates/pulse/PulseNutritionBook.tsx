/**
 * Concept A — PULSE Nutrition Digital Book.
 * Pure, database-free renderer driven strictly by `NutritionBookData`.
 * Pixel-faithful to `design-references/document-engine/LIFTER-Digital-Books.html`.
 */
import type { CSSProperties } from 'react';
import { brandCssVars } from '../../../../lib/documents/branding';
import {
  DOC_COPY,
  energySplit449,
  fmtDelta,
  fmtInt,
  fmtPad2,
  formatDayNumbers,
} from '../../../../lib/documents/localization';
import {
  PULSE_BUDGETS,
  paginateNutritionBook,
} from '../../../../lib/documents/pagination';
import type {
  DocumentBrandInfo,
  DocumentLocale,
  MacroTargets,
  NutritionBookData,
  NutritionMealData,
} from '../../../../lib/documents/types';
import {
  PulseEnergyDonut,
  PulseInnerPageBg,
  PulseNutritionCoverBg,
} from '../../charts/PulseCharts';
import {
  BdiNum,
  BoltIcon,
  BookFooter,
  ClockIcon,
  MoonIcon,
  NoteIcon,
  WorkspaceMark,
} from '../../core/BookPrimitives';

const P_COLOR = 'var(--doc-color-36e2c9)';
const C_COLOR = 'var(--doc-color-5b8cff)';
const F_COLOR = 'var(--doc-color-b48cff)';
const MEAL_BAR_COLORS = (tokens: DocumentBrandInfo['tokens']) => [
  tokens.brandHi,
  tokens.brand,
  'var(--doc-color-7c6bff)',
  'var(--doc-color-36e2c9)',
  'var(--doc-color-5b8cff)',
  'var(--doc-color-b48cff)',
];

function MacroInline({
  macros,
  locale,
}: {
  macros: MacroTargets;
  locale: DocumentLocale;
}) {
  const s = DOC_COPY[locale].macroShort;
  return (
    <span className="mc">
      <i style={{ color: P_COLOR }}>{s.p}</i>
      <BdiNum>{fmtInt(macros.protein)}</BdiNum>{' '}
      <i style={{ color: C_COLOR }}>{s.c}</i>
      <BdiNum>{fmtInt(macros.carbs)}</BdiNum>{' '}
      <i style={{ color: F_COLOR }}>{s.f}</i>
      <BdiNum>{fmtInt(macros.fat)}</BdiNum>
    </span>
  );
}

function TargetVsPlannedBars({
  planned,
  targets,
  brandHi,
  locale,
}: {
  planned: MacroTargets;
  targets: MacroTargets;
  brandHi: string;
  locale: DocumentLocale;
}) {
  const c = DOC_COPY[locale];
  const rows: {
    key: string;
    label: string;
    actual: number;
    target: number;
    unit: string;
    color: string;
  }[] = [
    {
      key: 'kcal',
      label: c.energy,
      actual: planned.kcal,
      target: targets.kcal,
      unit: c.kcal,
      color: brandHi,
    },
    {
      key: 'p',
      label: c.protein,
      actual: planned.protein,
      target: targets.protein,
      unit: c.grams,
      color: P_COLOR,
    },
    {
      key: 'c',
      label: c.carbs,
      actual: planned.carbs,
      target: targets.carbs,
      unit: c.grams,
      color: C_COLOR,
    },
    {
      key: 'f',
      label: c.fat,
      actual: planned.fat,
      target: targets.fat,
      unit: c.grams,
      color: F_COLOR,
    },
  ];

  return (
    <ul className="bl">
      {rows.map((row) => {
        const maxVal = Math.max(1, row.actual, row.target) * 1.12;
        const pct = Math.min(
          100,
          Math.round((row.actual / maxVal) * 10000) / 100,
        );
        const tick = Math.min(
          100,
          Math.round((row.target / maxVal) * 10000) / 100,
        );
        return (
          <li key={row.key}>
            <span className="bl-n">{row.label}</span>
            <span className="bl-t">
              <i
                className="bl-p"
                style={{ width: `${pct}%`, background: row.color }}
              />
              <i
                className="bl-g"
                style={{ '--x': `${tick}%` } as CSSProperties}
              />
            </span>
            <span className="bl-v">
              <b>
                <BdiNum>{fmtInt(row.actual)}</BdiNum>
              </b>
              <em>
                / <BdiNum>{fmtInt(row.target)}</BdiNum>
              </em>
              {'\u00A0'}
              <small>{row.unit}</small>
              <small className="bl-d">
                <BdiNum>{fmtDelta(row.actual, row.target)}</BdiNum>
              </small>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function MealCard({
  meal,
  mealNumber,
  dayTypeName,
  locale,
}: {
  meal: NutritionMealData;
  mealNumber: number;
  dayTypeName: string;
  locale: DocumentLocale;
}) {
  const c = DOC_COPY[locale];
  const title = meal.name[locale] || meal.name.en;
  const timing = meal.timing ? meal.timing[locale] || meal.timing.en : null;

  return (
    <article className="ml">
      <header>
        <span className="ml-i">
          <BdiNum>{fmtPad2(mealNumber)}</BdiNum>
        </span>
        <div className="ml-h">
          <span className="ml-ctx">{dayTypeName}</span>
          <h3>{title}</h3>
        </div>
        {timing && (
          <span className="ml-when">
            <ClockIcon />
            {timing}
          </span>
        )}
        <span className="ml-tot">
          <b>
            <BdiNum>{fmtInt(meal.totals.kcal)}</BdiNum>
          </b>
          <small>{c.kcal}</small>
          <MacroInline macros={meal.totals} locale={locale} />
        </span>
      </header>

      {meal.note && meal.note.trim().length > 0 && (
        <p className="ml-note">
          <NoteIcon />
          <span>
            <b>{c.prep}</b> {meal.note}
          </span>
        </p>
      )}

      {meal.recipeUrl && (
        <p className="ml-note">
          <a href={meal.recipeUrl} target="_blank" rel="noreferrer">
            <b>{c.recipe}</b> ↗
          </a>
        </p>
      )}

      <ul className="fl">
        {meal.items.flatMap((item) => {
          const name = item.name[locale] || item.name.en;
          const unit = item.unit[locale] || item.unit.en;
          const prep = item.prepNote
            ? item.prepNote[locale] || item.prepNote.en
            : null;
          const primaryRow = (
            <li key={item.id} className="f">
              <span className="q">
                <BdiNum>{item.quantityValue}</BdiNum>
                {'\u00A0'}
                {unit}
              </span>
              <span className="fn">
                {name}
                {prep && <small>{prep}</small>}
                {item.originalNote && (
                  <small className="an">
                    {c.originalCoachPick}: {item.originalNote}
                  </small>
                )}
              </span>
              <span className="fk">
                <BdiNum>{fmtInt(item.macros.kcal)}</BdiNum>
                <small>{c.kcal}</small>
              </span>
              <MacroInline macros={item.macros} locale={locale} />
            </li>
          );
          if (item.alternatives.length === 0) return [primaryRow];
          const altRow = (
            <li key={`${item.id}-alts`} className="alts">
              <ul>
                {item.alternatives.map((alt) => {
                  const altName = alt.name[locale] || alt.name.en;
                  const altUnit = alt.unit[locale] || alt.unit.en;
                  const altNote = alt.note
                    ? alt.note[locale] || alt.note.en
                    : null;
                  return (
                    <li key={alt.id} className="f-alt">
                      <span className="or-c">
                        <span className="or">{c.or}</span>
                      </span>
                      <span className="q">
                        <BdiNum>{alt.quantityValue}</BdiNum>
                        {'\u00A0'}
                        {altUnit}
                      </span>
                      <span className="fn">
                        {altName}
                        {altNote && (
                          <small
                            className={altNote.length > 14 ? 'an' : undefined}
                          >
                            {altNote}
                          </small>
                        )}
                      </span>
                      <span className="fk">
                        (<BdiNum>{fmtInt(alt.macros.kcal)}</BdiNum>)
                        <small>{c.kcal}</small>
                      </span>
                      <MacroInline macros={alt.macros} locale={locale} />
                    </li>
                  );
                })}
              </ul>
            </li>
          );
          return [primaryRow, altRow];
        })}
      </ul>
    </article>
  );
}

export function PulseNutritionBook({
  data,
  brand,
  locale,
  showCover = true,
  idScope = 'pulse-n',
}: {
  data: NutritionBookData;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover?: boolean;
  idScope?: string;
}) {
  const c = DOC_COPY[locale];
  const isRtl = locale === 'ar';
  const docId = `${idScope}-${locale}`;
  const daySlices = paginateNutritionBook(
    data.dayTypes,
    data.coachNotes.length > 0,
    PULSE_BUDGETS,
  );
  const coverCount = showCover ? 1 : 0;
  const totalPages = coverCount + 1 + daySlices.length;
  const primaryDayType = data.dayTypes[0];
  const coverSplit = primaryDayType
    ? energySplit449(primaryDayType.planned)
    : { p: 0, c: 0, f: 0 };
  const barColors = MEAL_BAR_COLORS(brand.tokens);

  // Build TOC entries pointing to the first page of each dayType + coach notes
  const tocEntries = [
    ...data.dayTypes.map((dt) => {
      const idx = daySlices.findIndex(
        (s) => s.dayType.id === dt.id && !s.continuation,
      );
      const pgNum = idx >= 0 ? coverCount + 2 + idx : coverCount + 2;
      return {
        label: dt.name[locale] || dt.name.en,
        pageNumber: pgNum,
        href: `#${docId}-day-${dt.id}`,
      };
    }),
    ...(data.coachNotes.length > 0
      ? [
          {
            label: c.coachNotes,
            pageNumber: totalPages,
            href: `#${docId}-notes`,
          },
        ]
      : []),
  ];

  return (
    <article
      className="bk pulse"
      lang={locale}
      dir={isRtl ? 'rtl' : 'ltr'}
      style={brandCssVars(brand.tokens) as CSSProperties}
    >
      {/* PAGE 1: COVER */}
      {showCover && (
        <section className="pg cv" id={`${docId}-cover`}>
          <PulseNutritionCoverBg
            idPrefix={`${docId}-cv`}
            tokens={brand.tokens}
            macros={
              primaryDayType?.planned ?? {
                kcal: 0,
                protein: 0,
                carbs: 0,
                fat: 0,
              }
            }
            isRtl={isRtl}
          />
          <div className="pg-in cv-in">
            <div className="cv-top">
              <span className="wm">LIFTER</span>
              <WorkspaceMark brand={brand} />
            </div>
            <div className="cv-mid">
              <p className="kick">{c.nutritionProgram}</p>
              <h1>{data.title[locale] || data.title.en}</h1>
              {data.clientName && (
                <p className="cv-for">
                  {c.preparedFor} <b>{data.clientName}</b>
                </p>
              )}
              {primaryDayType && (
                <div className="cv-art-lab">
                  <span>
                    {primaryDayType.name[locale] || primaryDayType.name.en} ·{' '}
                    {c.energySplit}
                  </span>
                  <b>
                    <BdiNum>{coverSplit.p}%</BdiNum>{' '}
                    <i style={{ color: P_COLOR }}>{c.macroShort.p}</i> ·{' '}
                    <BdiNum>{coverSplit.c}%</BdiNum>{' '}
                    <i style={{ color: C_COLOR }}>{c.macroShort.c}</i> ·{' '}
                    <BdiNum>{coverSplit.f}%</BdiNum>{' '}
                    <i style={{ color: F_COLOR }}>{c.macroShort.f}</i>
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
                  <dt>{c.dayTypes}</dt>
                  <dd>
                    <BdiNum>{data.dayTypes.length}</BdiNum>
                  </dd>
                </div>
              </dl>
              {data.isSample && <p className="cv-sample">{c.sampleNotice}</p>}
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
              <h2>{c.nutritionValues}</h2>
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

          <div className="ov-grid">
            {data.dayTypes.slice(0, 2).map((dt) => {
              const split = energySplit449(dt.planned);
              const isRest = dt.kind === 'rest';
              return (
                <article
                  key={dt.id}
                  className={`ov-day ${isRest ? 'ov-rest' : 'ov-training'}`}
                >
                  <header>
                    <span
                      className={`pill ${isRest ? 'pill-rest' : 'pill-training'}`}
                    >
                      {isRest ? <MoonIcon /> : <BoltIcon />}
                      {dt.name[locale] || dt.name.en}
                    </span>
                    <span className="ov-use">
                      {formatDayNumbers(dt.dayNumbers, locale)}
                    </span>
                  </header>
                  <div className="ov-ring">
                    <PulseEnergyDonut
                      macros={dt.planned}
                      kcalLabel={fmtInt(dt.planned.kcal)}
                      subLabel={c.kcalPlanned}
                    />
                    <ul className="sl">
                      <li>
                        <i style={{ background: P_COLOR }} />
                        <span>{c.protein}</span>
                        <b>
                          <BdiNum>{split.p}%</BdiNum>
                        </b>
                        <em>
                          <BdiNum>{fmtInt(dt.planned.protein)}</BdiNum>
                          {'\u00A0'}
                          {c.grams}
                        </em>
                      </li>
                      <li>
                        <i style={{ background: C_COLOR }} />
                        <span>{c.carbs}</span>
                        <b>
                          <BdiNum>{split.c}%</BdiNum>
                        </b>
                        <em>
                          <BdiNum>{fmtInt(dt.planned.carbs)}</BdiNum>
                          {'\u00A0'}
                          {c.grams}
                        </em>
                      </li>
                      <li>
                        <i style={{ background: F_COLOR }} />
                        <span>{c.fat}</span>
                        <b>
                          <BdiNum>{split.f}%</BdiNum>
                        </b>
                        <em>
                          <BdiNum>{fmtInt(dt.planned.fat)}</BdiNum>
                          {'\u00A0'}
                          {c.grams}
                        </em>
                      </li>
                    </ul>
                  </div>
                  {dt.targets && (
                    <>
                      <h4>{c.targetPlanned}</h4>
                      <TargetVsPlannedBars
                        planned={dt.planned}
                        targets={dt.targets}
                        brandHi={brand.tokens.brandHi}
                        locale={locale}
                      />
                    </>
                  )}
                </article>
              );
            })}
          </div>

          {data.weekSchedule.length > 0 && (
            <div className="ov-week">
              <h4>{c.yourWeek}</h4>
              <ol className="wk">
                {data.weekSchedule.slice(0, 7).map((slot) => (
                  <li
                    key={slot.dayNumber}
                    className={slot.kind === 'rest' ? 'wk-rest' : 'wk-training'}
                  >
                    <span className="wk-dot">
                      {slot.kind === 'rest' ? <MoonIcon /> : <BoltIcon />}
                    </span>
                    <span className="wk-d">
                      {c.day} <BdiNum>{slot.dayNumber}</BdiNum>
                    </span>
                    <b>{slot.label[locale] || slot.label.en}</b>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <p className="fine">{c.nutritionFootnote}</p>
        </div>
        <BookFooter
          brand={brand}
          programLabel={c.nutritionProgram}
          pageNumber={coverCount + 1}
          totalPages={totalPages}
        />
      </section>

      {/* DAY PAGES + CONTINUATIONS + COACH NOTES */}
      {daySlices.map((slice, idx) => {
        const pageNumber = coverCount + 2 + idx;
        const dt = slice.dayType;
        const dtName = dt.name[locale] || dt.name.en;
        const dayAnchorId = slice.includeCoachNotes
          ? `${docId}-notes`
          : !slice.continuation
            ? `${docId}-day-${dt.id}`
            : undefined;
        const totalDayKcal = Math.max(
          1,
          dt.meals.reduce((acc, m) => acc + m.totals.kcal, 0),
        );

        return (
          <section
            key={slice.id}
            className={`pg ${slice.continuation ? '' : 'pg-day'}`}
            id={dayAnchorId}
          >
            <PulseInnerPageBg
              idPrefix={`${docId}-p${pageNumber}`}
              tokens={brand.tokens}
              withHeaderWave={!slice.continuation || slice.includeCoachNotes}
            />
            <div className="pg-in">
              {slice.continuation ? (
                <header className="dh dh-c">
                  <span className="dh-no">
                    <BdiNum>{fmtPad2(slice.sectionNumber)}</BdiNum>
                  </span>
                  <div>
                    <p className="kick">
                      {dtName} · {c.continued}
                    </p>
                  </div>
                </header>
              ) : (
                <>
                  <header className="dh">
                    <span className="dh-no">
                      <BdiNum>{fmtPad2(slice.sectionNumber)}</BdiNum>
                    </span>
                    <div>
                      <p className="kick">
                        {dt.kind === 'rest' ? <MoonIcon /> : <BoltIcon />}{' '}
                        {formatDayNumbers(dt.dayNumbers, locale)}
                      </p>
                      <h2>{dtName}</h2>
                      <p className="dh-sub">
                        <BdiNum>{dt.meals.length}</BdiNum>{' '}
                        {dt.meals.length === 1 ? c.meal : c.meals} · {c.planned}{' '}
                        <BdiNum>{fmtInt(dt.planned.kcal)}</BdiNum> {c.kcal}
                        {dt.targets && (
                          <>
                            {' '}
                            · {c.target}{' '}
                            <BdiNum>{fmtInt(dt.targets.kcal)}</BdiNum>
                          </>
                        )}
                      </p>
                    </div>
                  </header>

                  {dt.meals.length > 0 && (
                    <div className="md">
                      <h4>{c.energyByMeal}</h4>
                      <div className="md-bar">
                        {dt.meals.map((meal, mi) => {
                          const w = Math.max(
                            2,
                            (meal.totals.kcal / totalDayKcal) * 100,
                          );
                          return (
                            <span
                              key={meal.id}
                              style={{
                                width: `${Math.round(w * 100) / 100}%`,
                                background: barColors[mi % barColors.length],
                              }}
                            />
                          );
                        })}
                      </div>
                      <ol className="md-l">
                        {dt.meals.map((meal, mi) => {
                          const pct = Math.round(
                            (meal.totals.kcal / totalDayKcal) * 100,
                          );
                          return (
                            <li key={meal.id}>
                              <b>
                                <i
                                  style={{
                                    background:
                                      barColors[mi % barColors.length],
                                  }}
                                />
                                <BdiNum>{pct}%</BdiNum>
                              </b>
                              <span>{meal.name[locale] || meal.name.en}</span>
                              <em>
                                <BdiNum>{fmtInt(meal.totals.kcal)}</BdiNum>{' '}
                                {c.kcal}
                              </em>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}
                </>
              )}

              {slice.meals.map(({ meal, index }) => (
                <MealCard
                  key={meal.id}
                  meal={meal}
                  mealNumber={index}
                  dayTypeName={dtName}
                  locale={locale}
                />
              ))}

              {slice.includeCoachNotes && data.coachNotes.length > 0 && (
                <section className="cn">
                  <h3>
                    <span className="cn-mark">
                      <NoteIcon />
                    </span>
                    {c.coachNotes}
                  </h3>
                  <table className="cn-t cn-t2">
                    <tbody>
                      {Array.from(
                        { length: Math.ceil(data.coachNotes.length / 2) },
                        (_, rowIdx) => {
                          const left = data.coachNotes[rowIdx * 2];
                          const right = data.coachNotes[rowIdx * 2 + 1];
                          return (
                            <tr key={rowIdx}>
                              <td>
                                {left && (
                                  <>
                                    <i>
                                      <BdiNum>{fmtPad2(rowIdx * 2 + 1)}</BdiNum>
                                    </i>
                                    <b>{left.title[locale] || left.title.en}</b>
                                    <p>{left.body[locale] || left.body.en}</p>
                                  </>
                                )}
                              </td>
                              <td>
                                {right && (
                                  <>
                                    <i>
                                      <BdiNum>{fmtPad2(rowIdx * 2 + 2)}</BdiNum>
                                    </i>
                                    <b>
                                      {right.title[locale] || right.title.en}
                                    </b>
                                    <p>{right.body[locale] || right.body.en}</p>
                                  </>
                                )}
                              </td>
                            </tr>
                          );
                        },
                      )}
                    </tbody>
                  </table>
                </section>
              )}
            </div>
            <BookFooter
              brand={brand}
              programLabel={c.nutritionProgram}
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
