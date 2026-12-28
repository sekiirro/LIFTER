import type { Sql } from 'postgres';

/** The least a workout plan needs to be published: a training day with one exercise. The same ids every time, so it can be compared. */
export const trainingDay = {
  id: '7d1f3c52-0b1e-4c7a-9a55-2f1d6f0a9b01',
  kind: 'session',
  items: [
    {
      id: '7d1f3c52-0b1e-4c7a-9a55-2f1d6f0a9b02',
      exercise: {
        source: 'global',
        identity_id: '7d1f3c52-0b1e-4c7a-9a55-2f1d6f0a9b03',
        version: 1,
      },
      name: 'Synthetic press',
      alternatives: [],
      sets: [
        {
          id: '7d1f3c52-0b1e-4c7a-9a55-2f1d6f0a9b04',
          type: 'working',
          load: { mode: 'bodyweight' },
        },
      ],
    },
  ],
};

/** An export reads the exercise itself, so there it has to be in the library. */
export async function seedTrainingExercise(db: Sql, by: string) {
  const id = trainingDay.items[0]!.exercise.identity_id;
  await db.begin(async (tx) => {
    await tx`set constraints all deferred`;
    await tx`insert into public.exercises (id, created_by, current_version)
      values (${id}, ${by}, 1) on conflict do nothing`;
    await tx`insert into public.exercise_versions (exercise_id, version, payload, created_by)
      values (${id}, 1, ${tx.json({
        name_en: 'Synthetic press',
        name_ar: 'تمرين تجريبي',
        primary_muscle_code: 'chest',
        secondary_muscle_codes: [],
        equipment_codes: ['machine'],
      })}, ${by}) on conflict do nothing`;
  });
}
