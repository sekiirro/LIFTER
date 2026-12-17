import { notFound } from 'next/navigation';
import { NutritionPrintView } from '../../../../components/plans/nutrition/NutritionPrintView';
import { PrintFrame } from '../../../../components/print/PrintFrame';
import { WorkoutPrintView } from '../../../../components/workout-planner/WorkoutPrintView';
import { getMessages } from '../../../../lib/i18n';
import {
  computeDocumentValues,
  snapshotMapKey,
  type NutritionSnapshotEntry,
  type NutritionSnapshotMap,
} from '../../../../lib/plans/nutrition/macros';
import {
  NUTRITION_DOCUMENT_SCHEMA_VERSION,
  validateNutritionDocument,
} from '../../../../lib/plans/nutrition/schema';
import type { NutritionExportProjection } from '../../../../lib/plans/nutrition/export';
import type { WorkoutExportPayload } from '../../../../lib/workout-planner/export-payload';

/**
 * Dev-only print harness (P20W): a synthetic long plan for the worst-case page-break checks
 * (never reachable in production; no data read, nothing written).
 */
const LONG =
  'Controlled tempo, pause at the bottom, drive through the mid-foot and keep the ribs down. ';

function workoutPayload(locale: 'en' | 'ar'): WorkoutExportPayload {
  const ar = locale === 'ar';
  return {
    planTitle: ar
      ? 'برنامج التضخيم لمدة اثني عشر أسبوعاً'
      : 'Twelve-week hypertrophy block',
    planIdentity: '7',
    planNotes: LONG.repeat(3),
    days: Array.from({ length: 6 }, (_, d) =>
      d === 5
        ? {
            kind: 'rest' as const,
            title: ar ? 'راحة' : 'Recovery',
            notes: LONG,
            items: [],
          }
        : {
            kind: 'session' as const,
            title: ar
              ? `يوم الدفع ${d + 1}`
              : `Push day ${d + 1} with a deliberately long session title that wraps`,
            notes: LONG,
            items: Array.from({ length: 9 }, (_, i) => ({
              name: `Incline Dumbbell Press Variation ${i + 1}`,
              description: LONG,
              reps: { min: 8, max: 12 },
              restSec: 90,
              rir: 2,
              notes: ar ? 'ثبّت الكتف وتحكّم في النزول' : LONG,
              videoUrl: `https://video.example.com/exercises/incline-dumbbell-press-variation-${i + 1}?quality=high`,
              alternatives: [
                {
                  name: 'Machine Chest Press',
                  videoUrl: 'https://video.example.com/machine-chest-press',
                },
                { name: 'Cable Fly Low To High' },
              ],
              sets: Array.from({ length: 4 }, (_, s) => ({
                type: s === 0 ? ('warmup' as const) : ('working' as const),
                load:
                  s === 0
                    ? { mode: 'bodyweight' as const }
                    : {
                        mode: 'added_weight' as const,
                        value: 20 + s * 2.5,
                        unit: 'kg' as const,
                      },
              })),
            })),
          },
    ),
  } as unknown as WorkoutExportPayload;
}

const FOOD: Record<string, NutritionSnapshotEntry> = {};
const keyFor = (id: string) =>
  snapshotMapKey(id, 1, { kind: 'basis', value: 'g' });
const FOODS = ['fa1', 'fb1', 'fc1', 'fd1'];
FOODS.forEach((id, i) => {
  FOOD[keyFor(id)] = {
    kind: 'basis',
    foodId: id,
    version: 1,
    names: { ar: `طعام رقم ${i + 1}`, en: `Whole food item number ${i + 1}` },
    basis: 'g',
    productIdentity: 'raw',
    preparationIdentity: 'raw',
    weighingState: 'raw',
    per100: {
      kcal: `${120 + i * 40}.0`,
      protein: '12.00',
      carbs: '20.00',
      fat: '5.00',
      fiber: null,
    },
  } as NutritionSnapshotEntry;
});
const SNAP = FOOD as NutritionSnapshotMap;
const ctx = Object.fromEntries(
  FOODS.map((id) => [
    `${id}@1`,
    { basis: 'g' as const, servingUnitKeys: ['g'] },
  ]),
);
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let counter = 1;
const item = (food: string) => ({
  id: uuid(counter++),
  foodId: food,
  foodVersion: 1,
  quantity: {
    value: '120',
    unit: { kind: 'basis' as const, value: 'g' as const },
  },
  note: LONG,
  alternatives: [
    {
      id: uuid(counter++),
      foodId: 'fd1',
      foodVersion: 1,
      quantity: {
        value: '90',
        unit: { kind: 'basis' as const, value: 'g' as const },
      },
    },
  ],
});
const NDOC = validateNutritionDocument(
  {
    schemaVersion: NUTRITION_DOCUMENT_SCHEMA_VERSION,
    structure: 'seven_day',
    dayTypes: [
      {
        id: 'dt1',
        name: { ar: 'يوم تدريب', en: 'Training day' },
        trainingDay: true,
        targets: null,
      },
    ],
    days: Array.from({ length: 7 }, (_, d) => ({
      dayIndex: d,
      dayTypeId: 'dt1',
      meals: Array.from({ length: 5 }, (_, m) => ({
        id: `m-${d}-${m}`,
        name: { ar: `وجبة ${m + 1}`, en: `Meal ${m + 1}` },
        note: LONG,
        recipeUrl: null,
        items: FOODS.slice(0, 3).map(item),
      })),
    })),
    title: {
      ar: 'خطة تغذية لمدة أسبوع',
      en: 'One-week nutrition plan with a long title that must wrap cleanly',
    },
    notes: LONG.repeat(2),
  },
  ctx,
);

export default async function PrintWorstCase({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; locale?: string }>;
}) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { kind, locale: raw } = await searchParams;
  const locale = raw === 'ar' ? 'ar' : 'en';
  if (kind === 'throw') throw new Error('P20W forced runtime error');
  const m = getMessages(locale);
  if (kind === 'nutrition') {
    const projection = {
      plan: {
        id: uuid(900),
        workspaceId: uuid(901),
        clientId: null,
        title: null,
      },
      revision: { id: uuid(902), revisionNumber: 3 },
      content: {
        document: NDOC,
        computedValues: computeDocumentValues(NDOC, SNAP),
        snapshotMap: SNAP,
      },
      selection: [],
      selectedAlternativeIds: {},
      selectedValues: null,
    } as unknown as NutritionExportProjection;
    return (
      <PrintFrame
        locale={locale}
        kind="nutrition"
        revisionLabel={m['s92.lab.revision'].replace('{n}', '3')}
      >
        <NutritionPrintView
          projection={projection}
          locale={locale}
          brand={{ name: 'P9 Cairo Studio' }}
        />
      </PrintFrame>
    );
  }
  return (
    <PrintFrame
      locale={locale}
      kind="workout"
      revisionLabel={m['s92.lab.revision'].replace('{n}', '7')}
    >
      <WorkoutPrintView payload={workoutPayload(locale)} locale={locale} />
    </PrintFrame>
  );
}
