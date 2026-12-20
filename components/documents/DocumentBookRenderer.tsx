/** Core dispatch boundary. Template registrations are added by their own PRs. */
import type {
  DocumentBrandInfo,
  DocumentLocale,
  DocumentTemplateId,
  NutritionBookData,
  WorkoutBookData,
} from '../../lib/documents/types';
import { WorkspaceMark } from './core/BookPrimitives';
import './styles/base.css';
import './styles/pulse.css';
import { PulseNutritionBook } from './templates/pulse/PulseNutritionBook';
import { PulseWorkoutBook } from './templates/pulse/PulseWorkoutBook';
import './styles/spectrum.css';
import { SpectrumNutritionBook } from './templates/spectrum/SpectrumNutritionBook';
import { SpectrumWorkoutBook } from './templates/spectrum/SpectrumWorkoutBook';
import './styles/elite.css';
import { EliteNutritionBook } from './templates/elite/EliteNutritionBook';
import { EliteWorkoutBook } from './templates/elite/EliteWorkoutBook';

export function DocumentBookRenderer({
  templateId,
  data,
  brand,
  locale,
}: {
  templateId: DocumentTemplateId;
  data: NutritionBookData | WorkoutBookData;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover?: boolean;
  idScope?: string;
}) {
  if (templateId === 'pulse') {
    return data.kind === 'nutrition' ? (
      <PulseNutritionBook data={data} brand={brand} locale={locale} />
    ) : (
      <PulseWorkoutBook data={data} brand={brand} locale={locale} />
    );
  }
  if (templateId === 'spectrum') {
    return data.kind === 'nutrition' ? (
      <SpectrumNutritionBook data={data} brand={brand} locale={locale} />
    ) : (
      <SpectrumWorkoutBook data={data} brand={brand} locale={locale} />
    );
  }
  if (templateId === 'elite') {
    return data.kind === 'nutrition' ? (
      <EliteNutritionBook data={data} brand={brand} locale={locale} />
    ) : (
      <EliteWorkoutBook data={data} brand={brand} locale={locale} />
    );
  }
  return (
    <main className="bk" lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <section className="pg">
        <WorkspaceMark brand={brand} />
        <h1>{data.kind === 'nutrition' ? 'Nutrition plan' : 'Workout plan'}</h1>
        <p>{templateId}</p>
      </section>
    </main>
  );
}
