import { getMessages } from '../../i18n';
import type { NutritionDocumentV1 } from './types';

export function blankNutritionDocument(id: string): NutritionDocumentV1 {
  return {
    schemaVersion: 1,
    structure: 'single_day',
    title: null,
    notes: null,
    meals: [],
    implicitDayTypeId: id,
    dayTypes: [
      {
        id,
        name: {
          en: getMessages('en')['nutritionPlan.restDay'],
          ar: getMessages('ar')['nutritionPlan.restDay'],
        },
        trainingDay: false,
        targets: null,
      },
    ],
  };
}
