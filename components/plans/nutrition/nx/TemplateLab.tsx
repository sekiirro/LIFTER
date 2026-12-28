'use client';

/* The Nutrition Lab on a template. The bar above it is the one a client's lab has: the way back and the neighbours. Its own name is the title of the sheet, where it is written. */
import { templatesHref } from '../../../../lib/food-library/model';
import { CompactClientHeader } from '../../../client-record/CompactClientHeader';
import { NutritionLabNext } from './Lab';
import type { TemplateLabData } from './template.server';

export function TemplateLab({ init, place }: TemplateLabData) {
  const ar = init.locale === 'ar';
  const step = (id: string | null, label: string) =>
    id ? { href: templatesHref(init.workspaceId, id), label } : null;
  return (
    <>
      <CompactClientHeader
        rtl={ar}
        back={{
          href: init.base,
          label: ar ? 'ارجع لقوالب التغذية' : 'Back to nutrition templates',
        }}
        name={ar ? 'قوالب التغذية' : 'Nutrition templates'}
        status={null}
        tabs={[]}
        active=""
        tabsLabel={ar ? 'القالب' : 'Template'}
        prev={step(
          place?.prev ?? null,
          ar ? 'القالب اللي قبله' : 'Previous template',
        )}
        next={step(
          place?.next ?? null,
          ar ? 'القالب اللي بعده' : 'Next template',
        )}
        position={
          place
            ? ar
              ? `${place.at} من ${place.of}`
              : `${place.at} of ${place.of}`
            : null
        }
        orderLabel={ar ? 'القوالب، الأحدث الأول' : 'Templates, newest first'}
      />
      <NutritionLabNext
        key={init.planId ?? 'new'}
        init={init}
        submissions={[]}
      />
    </>
  );
}
