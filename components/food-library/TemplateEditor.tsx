'use client';

import type { Locale } from '../../lib/design/preferences';
import type { NutritionSnapshotEntry } from '../../lib/plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';
import { NutritionTemplateLab } from '../plans/nutrition/lab/NutritionLabWorkspace';

export function TemplateEditor(props: {
  locale: Locale;
  workspaceId: string;
  initial: NutritionDocumentV1;
  foods: NutritionSnapshotEntry[];
  id?: string;
  version: number;
  templateName: string;
}) {
  return <NutritionTemplateLab {...props} />;
}
