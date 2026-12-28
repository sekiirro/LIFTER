import { ChevronLeft, ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { isUuid } from '../../../../lib/client-notes/validation';
import { dirFor, type Locale } from '../../../../lib/design/preferences';
import { templatesHref } from '../../../../lib/food-library/model';
import { getMessages } from '../../../../lib/i18n';
import { PageHeader } from '../../../ds/PageHeader';
import { SectionError } from '../../../food-library/SectionError';
import { readTemplateLab } from './template.server';
import { TemplateLab } from './TemplateLab';

/** The page of the nutrition templates when there is nothing of theirs to show: its name, the way back, and what is the matter. */
export function TemplatesNotice({
  locale,
  back,
  children,
}: {
  locale: Locale;
  back?: string;
  children: ReactNode;
}) {
  const ar = locale === 'ar';
  return (
    <main dir={dirFor(locale)} className="flex min-w-0 flex-col gap-4 p-4">
      <PageHeader
        icon={<ClipboardList />}
        title={ar ? 'قوالب التغذية' : 'Nutrition templates'}
        eyebrow={
          back && (
            <Link href={back} className="flex items-center gap-1">
              <ChevronLeft size={14} aria-hidden className="rtl:rotate-180" />
              {ar ? 'القوالب المحفوظة' : 'Saved templates'}
            </Link>
          )
        }
      />
      {children}
    </main>
  );
}

/** One template in the Nutrition Lab. `new` starts an empty one. */
export async function TemplatePage({
  workspaceId,
  template,
  locale,
}: {
  workspaceId: string;
  /** Its id, or `new`. */
  template: string;
  locale: Locale;
}) {
  const id = template === 'new' ? null : template;
  if (id && !isUuid(id)) notFound();
  const found = await readTemplateLab(workspaceId, id, locale);
  if (found === 'gone') notFound();
  if (found) return <TemplateLab {...found} />;
  const m = getMessages(locale);
  return (
    <TemplatesNotice locale={locale} back={templatesHref(workspaceId)}>
      <SectionError
        title={m['s93.food.templatesError']}
        body={m['s93.food.templatesErrorBody']}
        retryLabel={m['states.retry']}
      />
    </TemplatesNotice>
  );
}
