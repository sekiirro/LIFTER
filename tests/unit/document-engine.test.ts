import { describe, expect, it } from 'vitest';
import {
  brandTokens,
  deriveMonogram,
  evaluateDocumentAccentContrast,
  isSafeLogoUrl,
} from '../../lib/documents/branding';
import {
  energySplit449,
  fmtDelta,
  fmtInt,
  formatDayNumbers,
} from '../../lib/documents/localization';
import {
  paginateNutritionBook,
  paginateWorkoutBook,
  PULSE_BUDGETS,
} from '../../lib/documents/pagination';
import {
  DEFAULT_TEMPLATE_ID,
  resolveAccentHex,
  resolveTemplateForKind,
} from '../../lib/documents/registry';
import {
  DEFAULT_DOCUMENT_CONFIG,
  parseDocumentConfigOrDefault,
  sanitizeDocumentUrl,
  validateDocumentConfig,
} from '../../lib/documents/validation';
import { adaptNutritionProjection } from '../../lib/documents/nutrition-adapter';
import { getMessages } from '../../lib/i18n';
import { adaptWorkoutPayload } from '../../lib/documents/workout-adapter';
import {
  SAMPLE_NUTRITION_BOOK,
  SAMPLE_WORKOUT_BOOK,
} from '../../lib/documents/fixtures';
import type { NutritionExportProjection } from '../../lib/plans/nutrition/export';

describe('Document Engine — branding', () => {
  it('derives exact Opus brandTokens for default Pulse blue', () => {
    const t = brandTokens('#0071E3');
    expect(t.brand).toBe('#0071E3');
    expect(t.brandInk).toBe('#ffffff');
    expect(t.brandHi).toMatch(/^#[0-9a-f]{6}$/);
    expect(t.brandLo).toMatch(/^#[0-9a-f]{6}$/);
    expect(t.brandSoft).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('switches brandInk to dark on bright accents and falls back on invalid hex', () => {
    expect(brandTokens('#F5E663').brandInk).toBe('#111111');
    expect(brandTokens('not-a-color').brand).toBe('#0071E3');
  });

  it('derives monogram and sanitizes logo URLs', () => {
    expect(deriveMonogram('P9 Cairo Studio')).toBe('P9');
    expect(deriveMonogram('Peak Athletics')).toBe('PA');
    expect(isSafeLogoUrl('javascript:alert(1)')).toBeNull();
    expect(isSafeLogoUrl('https://evil.example/a.png')).toBeNull();
    expect(isSafeLogoUrl('/branding/logo.png')).toBe('/branding/logo.png');
    expect(isSafeLogoUrl('data:image/png;base64,AAAA')).toBe(
      'data:image/png;base64,AAAA',
    );
  });

  it('flags low-contrast dark accents on dark paper', () => {
    const report = evaluateDocumentAccentContrast('#111827');
    expect(report.lowContrastOnDark).toBe(true);
    expect(report.lowContrastOnLight).toBe(false);
  });
});

describe('Document Engine — validation & registry', () => {
  it('accepts valid closed-key config and rejects extra or malicious keys', () => {
    expect(validateDocumentConfig(DEFAULT_DOCUMENT_CONFIG)).toEqual(
      DEFAULT_DOCUMENT_CONFIG,
    );
    expect(
      validateDocumentConfig({
        ...DEFAULT_DOCUMENT_CONFIG,
        extra: '<script>alert(1)</script>',
      }),
    ).toBeNull();
    expect(
      validateDocumentConfig({
        ...DEFAULT_DOCUMENT_CONFIG,
        nutrition: {
          templateId: 'pulse',
          colorMode: 'custom',
          accentColor: 'red;background:url(evil)',
        },
      }),
    ).toBeNull();
    expect(parseDocumentConfigOrDefault(null)).toEqual(DEFAULT_DOCUMENT_CONFIG);
  });

  it('resolves all three implemented templates independently and preserves pulse default', () => {
    const elite = resolveTemplateForKind(
      {
        ...DEFAULT_DOCUMENT_CONFIG,
        nutrition: {
          templateId: 'elite',
          colorMode: 'template',
          accentColor: null,
        },
        workout: {
          templateId: 'spectrum',
          colorMode: 'custom',
          accentColor: '#0F766E',
        },
      },
      'nutrition',
    );
    expect(elite.template.id).toBe('elite');
    expect(elite.fellBack).toBe(false);
    expect(
      resolveAccentHex(
        { ...elite.slot, colorMode: 'workspace' },
        elite.template,
        null,
      ),
    ).toBe('#0071E3');
    expect(
      resolveAccentHex(
        { ...elite.slot, colorMode: 'workspace' },
        elite.template,
        '#059669',
      ),
    ).toBe('#059669');
    expect(resolveAccentHex(elite.slot, elite.template, '#123456')).toBe(
      '#2F4A3F',
    );

    const fallback = resolveTemplateForKind(DEFAULT_DOCUMENT_CONFIG, 'workout');
    expect(fallback.template.id).toBe(DEFAULT_TEMPLATE_ID);
    expect(resolveAccentHex(fallback.slot, fallback.template, '#123456')).toBe(
      '#123456',
    );
  });

  it('sanitizes external URLs to http/https only', () => {
    expect(sanitizeDocumentUrl('https://youtu.be/abc')).toBe(
      'https://youtu.be/abc',
    );
    expect(sanitizeDocumentUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeDocumentUrl('data:text/html,hi')).toBeNull();
  });
});

describe('Document Engine — localization & energy split', () => {
  it('rounds 4/4/9 energy splits to sum cleanly to 100%', () => {
    const training = energySplit449({
      kcal: 2141,
      protein: 157,
      carbs: 259,
      fat: 53,
    });
    expect(training.p + training.c + training.f).toBe(100);
    expect(training).toEqual({ p: 29, c: 49, f: 22 });

    const zero = energySplit449({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
    expect(zero).toEqual({ p: 0, c: 0, f: 0 });
  });

  it('formats Western digits and 1-based day ranges', () => {
    expect(fmtInt(2141)).toBe('2,141');
    expect(fmtDelta(156, 155)).toBe('+1');
    expect(fmtDelta(153, 155)).toBe('−2');
    expect(formatDayNumbers([1, 2, 4, 5], 'en')).toBe('Days 1 · 2 · 4 · 5');
    expect(formatDayNumbers([3], 'ar')).toBe('يوم 3');
  });
});

describe('Document Engine — pagination', () => {
  it('packs the Opus Nutrition fixture cleanly into 4 day pages (+cover+overview = 6)', () => {
    const slices = paginateNutritionBook(
      SAMPLE_NUTRITION_BOOK.dayTypes,
      true,
      PULSE_BUDGETS,
    );
    expect(slices).toHaveLength(4);
    expect(slices[0]?.continuation).toBe(false);
    expect(slices[1]?.continuation).toBe(true);
    expect(slices[2]?.continuation).toBe(false);
    expect(slices[3]?.continuation).toBe(true);
    expect(slices[3]?.includeCoachNotes).toBe(true);
  });

  it('packs the Opus Workout fixture into 4 session pages (+cover+overview = 6)', () => {
    const slices = paginateWorkoutBook(SAMPLE_WORKOUT_BOOK.days, PULSE_BUDGETS);
    expect(slices).toHaveLength(4);
    expect(slices[1]?.trailingRestDays.map((d) => d.dayNumber)).toEqual([3]);
    expect(slices[3]?.trailingRestDays.map((d) => d.dayNumber)).toEqual([6, 7]);
  });

  it('handles a single-meal nutrition plan without blank pages', () => {
    const singleDay = {
      ...SAMPLE_NUTRITION_BOOK.dayTypes[0]!,
      meals: [SAMPLE_NUTRITION_BOOK.dayTypes[0]!.meals[0]!],
    };
    const slices = paginateNutritionBook([singleDay], false, PULSE_BUDGETS);
    expect(slices).toHaveLength(1);
    expect(slices[0]?.meals).toHaveLength(1);
    expect(slices[0]?.continuation).toBe(false);
  });

  it('splits a dense 12-exercise session onto a continuation page', () => {
    const baseDay = SAMPLE_WORKOUT_BOOK.days[0]!;
    const baseEx = baseDay.exercises[0]!;
    const denseDay = {
      ...baseDay,
      exerciseCount: 12,
      exercises: Array.from({ length: 12 }, (_, i) => ({
        ...baseEx,
        id: `dense-${i}`,
        name: `Exercise ${i + 1}`,
      })),
    };
    const slices = paginateWorkoutBook([denseDay], PULSE_BUDGETS);
    expect(slices.length).toBeGreaterThan(1);
    expect(slices[1]?.continuation).toBe(true);
    const totalRendered = slices.reduce(
      (sum, s) => sum + s.exercises.length,
      0,
    );
    expect(totalRendered).toBe(12);
  });
});

describe('Document Engine — real data adapters', () => {
  it('adapts NutritionExportProjection with 1-based days, targets, and separate alternatives', () => {
    const projection = {
      plan: { id: 'p1', workspaceId: 'w1', clientId: 'c1', title: 'Cut Phase' },
      revision: {
        id: 'r1',
        revisionNumber: 3,
        publishedAt: '2026-12-18T10:00:00Z',
      },
      content: {
        document: {
          schemaVersion: 1,
          structure: 'single_day',
          implicitDayTypeId: 'dt1',
          dayTypes: [
            {
              id: 'dt1',
              name: { en: 'Training Day', ar: 'يوم تمرين' },
              trainingDay: true,
              targets: {
                kcal: '2000',
                protein: '150',
                carbs: '220',
                fat: '55',
              },
            },
          ],
          meals: [
            {
              id: 'm1',
              name: { en: 'Breakfast', ar: 'فطار' },
              note: 'Mix well',
              recipeUrl: 'https://youtube.com/watch?v=123',
              items: [
                {
                  id: 'i1',
                  foodId: 'f1',
                  foodVersion: 1,
                  quantity: {
                    value: '80',
                    unit: { kind: 'basis', value: 'g' },
                  },
                  note: null,
                  alternatives: [
                    {
                      id: 'a1',
                      foodId: 'f2',
                      foodVersion: 1,
                      quantity: {
                        value: '75',
                        unit: { kind: 'basis', value: 'g' },
                      },
                    },
                  ],
                },
              ],
            },
          ],
          title: { en: 'Cut Plan', ar: 'خطة تنشيف' },
          notes: 'Stay hydrated.',
        },
        computedValues: {
          items: { i1: { kcal: '300', protein: '10', carbs: '50', fat: '5' } },
          alternatives: {
            a1: { kcal: '260', protein: '5', carbs: '55', fat: '1' },
          },
          meals: { m1: { kcal: '300', protein: '10', carbs: '50', fat: '5' } },
          days: { 0: { kcal: '300', protein: '10', carbs: '50', fat: '5' } },
          totals: { kcal: '300', protein: '10', carbs: '50', fat: '5' },
        },
        snapshotMap: {
          'food:f1@1#basis:g': {
            kind: 'basis',
            names: { en: 'Oats', ar: 'شوفان' },
            per100: {
              kcal: '375',
              protein: '12.5',
              carbs: '62.5',
              fat: '6.25',
            },
            basis: 'g',
          },
          'food:f2@1#basis:g': {
            kind: 'basis',
            names: { en: 'Cream of rice', ar: 'كريمة أرز' },
            per100: { kcal: '347', protein: '6.7', carbs: '73.3', fat: '1.3' },
            basis: 'g',
          },
        },
      },
      selection: [],
      selectedAlternativeIds: {},
      selectedValues: null,
    } as unknown as NutritionExportProjection;

    const book = adaptNutritionProjection(projection, { clientName: 'Salma' });
    expect(book.weekSchedule[0]?.dayNumber).toBe(1);
    expect(book.revisionLabel).toBe('03');
    expect(book.clientName).toBe('Salma');
    expect(book.dayTypes[0]?.targets?.kcal).toBe(2000);
    expect(book.dayTypes[0]?.planned.kcal).toBe(300); // alt NOT double-counted
    expect(book.dayTypes[0]?.meals[0]?.items[0]?.alternatives).toHaveLength(1);
    expect(book.dayTypes[0]?.meals[0]?.recipeUrl).toBe(
      'https://youtube.com/watch?v=123',
    );

    /* Grams and millilitres are written in the approved words of each language. */
    const unit = (of: NutritionExportProjection) =>
      adaptNutritionProjection(of, {}).dayTypes[0]?.meals[0]?.items[0]?.unit;
    const drink = JSON.parse(
      JSON.stringify(projection).replaceAll('"value":"g"', '"value":"ml"'),
    ) as NutritionExportProjection;
    const [en, ar] = [getMessages('en'), getMessages('ar')];
    expect(unit(projection)).toEqual({
      en: en['nutritionAlternatives.grams'],
      ar: ar['nutritionAlternatives.grams'],
    });
    expect(unit(drink)).toEqual({
      en: en['nutritionAlternatives.milliliters'],
      ar: ar['nutritionAlternatives.milliliters'],
    });
  });

  it('adapts WorkoutExportPayload preserving FR-018 English names and single primary muscle counts', () => {
    const book = adaptWorkoutPayload(
      {
        planTitle: 'Strength Block',
        planIdentity: '2',
        days: [
          {
            kind: 'session',
            title: 'Upper',
            items: [
              {
                name: 'Bench Press',
                reps: { min: 6, max: 8 },
                rir: 2,
                restSec: 120,
                alternatives: [{ name: 'DB Press' }],
                videoUrl: 'javascript:bad',
                sets: [
                  { type: 'warmup', load: { mode: 'bodyweight' } },
                  {
                    type: 'working',
                    load: { mode: 'added_weight', value: '80', unit: 'kg' },
                  },
                  {
                    type: 'working',
                    load: { mode: 'added_weight', value: '80', unit: 'kg' },
                  },
                ],
              },
            ],
          },
          { kind: 'rest', title: 'Rest', items: [] },
        ],
      },
      {
        muscleHints: {
          'Bench Press': {
            primaryMuscle: 'chest',
            secondaryMuscles: ['triceps'],
          },
        },
      },
    );
    expect(book.totalWorkingSets).toBe(2);
    expect(book.muscleSets).toEqual([{ code: 'chest', sets: 2 }]);
    expect(book.days[0]?.exercises[0]?.videoUrl).toBeNull();
    expect(book.days[0]?.exercises[0]?.repsLabel).toBe('6–8');
    expect(book.title).toEqual({ en: 'Strength Block', ar: 'Strength Block' });
  });

  it('calls a training plan nobody named what it is, in the words its edition was published with', () => {
    const unnamed = { planTitle: ' ', planIdentity: '1', days: [] };
    expect(adaptWorkoutPayload(unnamed, { edition: 2 }).title).toEqual({
      en: 'Training plan',
      ar: 'خطة التمرين',
    });
    expect(adaptWorkoutPayload(unnamed, { edition: 1 }).title).toEqual({
      en: 'Plan',
      ar: 'البرنامج',
    });
  });
});
