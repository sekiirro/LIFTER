/**
 * Single authoritative Document Engine dispatcher.
 * Used identically by:
 * - PO Theme Studio live preview & template thumbnails
 * - Staff Nutrition & Workout print routes
 * - Client Nutrition & Workout print routes
 * - Dev parity harness
 */
import type {
  DocumentBrandInfo,
  DocumentLocale,
  DocumentTemplateId,
  NutritionBookData,
  WorkoutBookData,
} from '../../lib/documents/types';
import { EliteNutritionBook } from './templates/elite/EliteNutritionBook';
import { EliteWorkoutBook } from './templates/elite/EliteWorkoutBook';
import { PulseNutritionBook } from './templates/pulse/PulseNutritionBook';
import { PulseWorkoutBook } from './templates/pulse/PulseWorkoutBook';
import { SpectrumNutritionBook } from './templates/spectrum/SpectrumNutritionBook';
import { SpectrumWorkoutBook } from './templates/spectrum/SpectrumWorkoutBook';
import './styles/base.css';
import './styles/pulse.css';
import './styles/spectrum.css';
import './styles/elite.css';

export function DocumentBookRenderer({
  templateId,
  data,
  brand,
  locale,
  showCover = true,
  idScope,
}: {
  templateId: DocumentTemplateId;
  data: NutritionBookData | WorkoutBookData;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover?: boolean;
  idScope?: string;
}) {
  if (data.kind === 'nutrition') {
    if (templateId === 'spectrum') {
      return (
        <SpectrumNutritionBook
          data={data}
          brand={brand}
          locale={locale}
          showCover={showCover}
          idScope={idScope}
        />
      );
    }
    if (templateId === 'elite') {
      return (
        <EliteNutritionBook
          data={data}
          brand={brand}
          locale={locale}
          showCover={showCover}
          idScope={idScope}
        />
      );
    }
    return (
      <PulseNutritionBook
        data={data}
        brand={brand}
        locale={locale}
        showCover={showCover}
        idScope={idScope}
      />
    );
  }

  if (templateId === 'spectrum') {
    return (
      <SpectrumWorkoutBook
        data={data}
        brand={brand}
        locale={locale}
        showCover={showCover}
        idScope={idScope}
      />
    );
  }
  if (templateId === 'elite') {
    return (
      <EliteWorkoutBook
        data={data}
        brand={brand}
        locale={locale}
        showCover={showCover}
        idScope={idScope}
      />
    );
  }
  return (
    <PulseWorkoutBook
      data={data}
      brand={brand}
      locale={locale}
      showCover={showCover}
      idScope={idScope}
    />
  );
}
