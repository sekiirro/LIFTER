/**
 * Concept B — SPECTRUM Nutrition Digital Book.
 * Bright white paper, 6-colour top stripe, 10×10 energy waffles, semantic macros,
 * meal-edge colours, and amber "OR" alternative rails.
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
  SPECTRUM_C,
  SPECTRUM_F,
  SPECTRUM_P,
  SpectrumMiniWaffle,
  SpectrumNutritionCoverBg,
  SpectrumPageBg,
} from '../../charts/SpectrumCharts';
import {
  BdiNum,
  BoltIcon,
  BookFooter,
  ClockIcon,
  MoonIcon,
  NoteIcon,
  WorkspaceMark,
} from '../../core/BookPrimitives';

const MEAL_COLORS = [
  'var(--doc-color-e8365f)',
  'var(--doc-color-ff7a1a)',
  'var(--doc-color-0fa89a)',
  'var(--doc-color-2e9be6)',
  'var(--doc-color-9b5cff)',
  'var(--doc-color-f2b705)',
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
      <i style={{ color: SPECTRUM_P }}>{s.p}</i>
      <BdiNum>{fmtInt(macros.protein)}</BdiNum>{' '}
      <i style={{ color: SPECTRUM_C }}>{s.c}</i>
      <BdiNum>{fmtInt(macros.carbs)}</BdiNum>{' '}
      <i style={{ color: SPECTRUM_F }}>{s.f}</i>
      <BdiNum>{fmtInt(macros.fat)}</BdiNum>
    </span>
  );
}

function TargetBars({
  planned,
  targets,
  brandHex,
  locale,
}: {
  planned: MacroTargets;
  targets: MacroTargets;
  brandHex: string;
  locale: DocumentLocale;
}) {
  const c = DOC_COPY[locale];
  const rows = [
    {
      key: 'kcal',
      label: c.energy,
      actual: planned.kcal,
      target: targets.kcal,
      unit: c.kcal,
      color: brandHex,
    },
    {
      key: 'p',
      label: c.protein,
      actual: planned.protein,
      target: targets.protein,
      unit: c.grams,
      color: SPECTRUM_P,
    },
    {
      key: 'c',
      label: c.carbs,
      actual: planned.carbs,
      target: targets.carbs,
      unit: c.grams,
      color: SPECTRUM_C,
    },
    {
      key: 'f',
      label: c.fat,
      actual: planned.fat,
      target: targets.fat,
      unit: c.grams,
      color: SPECTRUM_F,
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
  edgeColor,
  locale,
}: {
  meal: NutritionMealData;
  mealNumber: number;
  dayTypeName: string;
  edgeColor: string;
  locale: DocumentLocale;
}) {
  const c = DOC_COPY[locale];
  const timing = meal.timing ? meal.timing[locale] || meal.timing.en : null;
  return (
    <article className="ml" style={{ borderTopColor: edgeColor }}>
      <header>
        <span className="ml-i" style={{ background: edgeColor }}>
          <BdiNum>{fmtPad2(mealNumber)}</BdiNum>
        </span>
        <div>
          <span className="ml-ctx">{dayTypeName}</span>
          <h3>{meal.name[locale] || meal.name.en}</h3>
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
                        {alt.unit[locale] || alt.unit.en}
                      </span>
                      <span className="fn">
                        {alt.name[locale] || alt.name.en}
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

export function SpectrumNutritionBook({
  data,
  brand,
  locale,
  showCover = true,
  idScope = 'spectrum-n',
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
  const dt0 = data.dayTypes[0];
  const dt1 = data.dayTypes[1] ?? null;

  const tocEntries = [
    ...data.dayTypes.map((dt) => {
      const idx = daySlices.findIndex(
        (s) => s.dayType.id === dt.id && !s.continuation,
      );
      return {
        label: dt.name[locale] || dt.name.en,
        pageNumber: idx >= 0 ? coverCount + 2 + idx : coverCount + 2,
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
      className="bk spectrum"
      lang={locale}
      dir={isRtl ? 'rtl' : 'ltr'}
      style={brandCssVars(brand.tokens) as CSSProperties}
    >
      {showCover && (
        <section className="pg cv" id={`${docId}-cover`}>
          <SpectrumNutritionCoverBg
            tokens={brand.tokens}
            first={dt0?.planned ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 }}
            second={dt1?.planned ?? null}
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
              <p className="cv-key">
                <span>{c.energySplit}</span>
                <i style={{ background: SPECTRUM_P }} />
                {c.protein}
                <i style={{ background: SPECTRUM_C }} />
                {c.carbs}
                <i style={{ background: SPECTRUM_F }} />
                {c.fat}
              </p>
            </div>
            {dt0 && (
              <div
                className="cv-wl"
                style={dt1 ? { left: '2mm' } : { left: '40mm' }}
              >
                <b>{dt0.name[locale] || dt0.name.en}</b>
                <BdiNum>{fmtInt(dt0.planned.kcal)}</BdiNum> {c.kcal} ·{' '}
                <BdiNum>{energySplit449(dt0.planned).p}%</BdiNum>{' '}
                <i style={{ color: SPECTRUM_P }}>{c.macroShort.p}</i>
                <BdiNum>{energySplit449(dt0.planned).c}%</BdiNum>{' '}
                <i style={{ color: SPECTRUM_C }}>{c.macroShort.c}</i>
                <BdiNum>{energySplit449(dt0.planned).f}%</BdiNum>{' '}
                <i style={{ color: SPECTRUM_F }}>{c.macroShort.f}</i>
              </div>
            )}
            {dt1 && (
              <div className="cv-wl" style={{ left: '78mm' }}>
                <b>{dt1.name[locale] || dt1.name.en}</b>
                <BdiNum>{fmtInt(dt1.planned.kcal)}</BdiNum> {c.kcal} ·{' '}
                <BdiNum>{energySplit449(dt1.planned).p}%</BdiNum>{' '}
                <i style={{ color: SPECTRUM_P }}>{c.macroShort.p}</i>
                <BdiNum>{energySplit449(dt1.planned).c}%</BdiNum>{' '}
                <i style={{ color: SPECTRUM_C }}>{c.macroShort.c}</i>
                <BdiNum>{energySplit449(dt1.planned).f}%</BdiNum>{' '}
                <i style={{ color: SPECTRUM_F }}>{c.macroShort.f}</i>
              </div>
            )}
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
        <SpectrumPageBg tokens={brand.tokens} />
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
                    <SpectrumMiniWaffle
                      macros={dt.planned}
                      kcalLabel={fmtInt(dt.planned.kcal)}
                      subLabel={c.kcalPlanned}
                    />
                    <ul className="sl">
                      <li>
                        <i style={{ background: SPECTRUM_P }} />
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
                        <i style={{ background: SPECTRUM_C }} />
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
                        <i style={{ background: SPECTRUM_F }} />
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
                      <TargetBars
                        planned={dt.planned}
                        targets={dt.targets}
                        brandHex={brand.tokens.brand}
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

      {daySlices.map((slice, idx) => {
        const pageNumber = coverCount + 2 + idx;
        const dt = slice.dayType;
        const dtName = dt.name[locale] || dt.name.en;
        const anchorId = slice.includeCoachNotes
          ? `${docId}-notes`
          : !slice.continuation
            ? `${docId}-day-${dt.id}`
            : undefined;
        const totalKcal = Math.max(
          1,
          dt.meals.reduce((a, m) => a + m.totals.kcal, 0),
        );

        return (
          <section
            key={slice.id}
            className={`pg ${slice.continuation ? '' : 'pg-day'}`}
            id={anchorId}
          >
            <SpectrumPageBg tokens={brand.tokens} />
            <div className="pg-in">
              {slice.continuation ? (
                <header className="dh dh-c">
                  <span className="dh-no">
                    <BdiNum>{fmtPad2(slice.sectionNumber)}</BdiNum>
                  </span>
                  <p className="kick">
                    {dtName} · {c.continued}
                  </p>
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
                  <div className="md">
                    <h4>{c.energyByMeal}</h4>
                    <div className="md-bar">
                      {dt.meals.map((meal, mi) => (
                        <span
                          key={meal.id}
                          style={{
                            width: `${Math.max(2, Math.round((meal.totals.kcal / totalKcal) * 10000) / 100)}%`,
                            background: MEAL_COLORS[mi % MEAL_COLORS.length],
                          }}
                        />
                      ))}
                    </div>
                    <ol className="md-l">
                      {dt.meals.map((meal, mi) => (
                        <li key={meal.id}>
                          <b>
                            <i
                              style={{
                                background:
                                  MEAL_COLORS[mi % MEAL_COLORS.length],
                              }}
                            />
                            <BdiNum>
                              {Math.round((meal.totals.kcal / totalKcal) * 100)}
                              %
                            </BdiNum>
                          </b>
                          <span>{meal.name[locale] || meal.name.en}</span>
                          <em>
                            <BdiNum>{fmtInt(meal.totals.kcal)}</BdiNum> {c.kcal}
                          </em>
                        </li>
                      ))}
                    </ol>
                  </div>
                </>
              )}

              {slice.meals.map(({ meal, index }) => (
                <MealCard
                  key={meal.id}
                  meal={meal}
                  mealNumber={index}
                  dayTypeName={dtName}
                  edgeColor={MEAL_COLORS[(index - 1) % MEAL_COLORS.length]!}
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
