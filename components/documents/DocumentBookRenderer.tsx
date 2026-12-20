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
