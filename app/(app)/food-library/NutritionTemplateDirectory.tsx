import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FoodLibraryFrame } from '../../../components/food-library/FoodLibraryFrame';
import { nutritionCopy } from '../../../components/food-library/nutrition-copy';
import { SectionError } from '../../../components/food-library/SectionError';
import { TemplateEditor } from '../../../components/food-library/TemplateEditor';
import { TemplatesView } from '../../../components/food-library/TemplatesView';
import {
  readNutritionLabFoods,
  readNutritionTemplateFoods,
} from '../../../components/plans/nutrition/nutrition-lab-reader';
import { isUuid } from '../../../lib/client-notes/validation';
import { templatesHref } from '../../../lib/food-library/model';
import { templatePreview } from '../../../lib/food-library/template-preview';
import { getMessages } from '../../../lib/i18n';
import { createSessionClient } from '../../../lib/supabase/server';
import { blankNutritionDocument } from '../../../lib/plans/nutrition/blank';
import type { NutritionDocumentV1 } from '../../../lib/plans/nutrition/types';

export async function NutritionTemplateDirectory({
  workspaceId,
  template,
  locale,
  archived = false,
}: {
  workspaceId: string;
  template?: string;
  locale: 'en' | 'ar';
  archived?: boolean;
}) {
  const m = getMessages(locale);
  const c = nutritionCopy(locale);
  const editing = Boolean(template && template !== 'new');
  if (editing && !isUuid(template)) notFound();
  const session = await createSessionClient();
  const failure = (
    <FoodLibraryFrame
      locale={locale}
      workspaceId={workspaceId}
      tab={editing ? null : template ? 'new' : 'templates'}
      title={c.templates}
      back={
        editing ? (
          <Link
            href={templatesHref(workspaceId)}
            className="flex items-center gap-1"
          >
            <ChevronLeft size={14} className="rtl:rotate-180" />
            {c.saved}
          </Link>
        ) : null
      }
    >
      <SectionError
        title={m['s93.food.templatesError']}
        body={m['s93.food.templatesErrorBody']}
        retryLabel={m['states.retry']}
      />
    </FoodLibraryFrame>
  );
  if (!session) return failure;
  if (template) {
    const current = editing
      ? await session
          .from('nutrition_workspace_templates')
          .select('id,display_name,current_version')
          .eq('workspace_id', workspaceId)
          .eq('status', 'active')
          .eq('id', template)
          .maybeSingle()
      : null;
    if (current?.error) return failure;
    if (editing && !current?.data) notFound();
    const row = current?.data;
    const saved = row
      ? await session
          .from('nutrition_workspace_template_versions')
          .select('document')
          .eq('workspace_id', workspaceId)
          .eq('template_id', row.id)
          .eq('version', row.current_version)
          .maybeSingle()
      : null;
    if (row && (!saved?.data || saved.error)) return failure;
    const document: NutritionDocumentV1 =
      saved?.data?.document ?? blankNutritionDocument(crypto.randomUUID());
    const foods = await readNutritionLabFoods(document);
    if (!foods) return failure;
    return (
      <TemplateEditor
        key={row?.id ?? 'new'}
        locale={locale}
        workspaceId={workspaceId}
        initial={document}
        foods={foods}
        id={row?.id}
        version={row?.current_version ?? 0}
        templateName={row?.display_name ?? ''}
      />
    );
  }

  const list = await session
    .from('nutrition_workspace_templates')
    .select('id,display_name,current_version', { count: 'exact' })
    .eq('workspace_id', workspaceId)
    .eq('status', archived ? 'retired' : 'active')
    .order('created_at', { ascending: false })
    .order('id');
  if (list.error) return failure;
  const batches = Array.from(
    { length: Math.ceil(list.data.length / 25) },
    (_, index) => list.data.slice(index * 25, index * 25 + 25),
  );
  const versions = await Promise.all(
    batches.map((batch) =>
      session
        .from('nutrition_workspace_template_versions')
        .select('template_id,version,document,created_at')
        .eq('workspace_id', workspaceId)
        .or(
          batch
            .map(
              (row) =>
                `and(template_id.eq.${row.id},version.eq.${row.current_version})`,
            )
            .join(','),
        ),
    ),
  );
  if (versions.some((batch) => batch.error)) return failure;
  const current = new Map(
    versions.flatMap((batch) =>
      (batch.data ?? []).map((row) => [row.template_id, row] as const),
    ),
  );
  const documents = Array.from(
    current.values(),
    (row) => row.document as NutritionDocumentV1,
  );
  const foods = await readNutritionTemplateFoods(documents);
  if (!foods) return failure;
  return (
    <FoodLibraryFrame
      locale={locale}
      workspaceId={workspaceId}
      tab="templates"
      title={c.templates}
      subtitle={c.templateDescription}
      templateCount={archived ? undefined : (list.count ?? undefined)}
    >
      <TemplatesView
        locale={locale}
        workspaceId={workspaceId}
        archived={archived}
        templates={list.data.map((row) => {
          const saved = current.get(row.id);
          return {
            id: row.id,
            name: row.display_name,
            version: row.current_version,
            edited: saved?.created_at ?? null,
            preview: saved
              ? templatePreview(saved.document, foods, locale)
              : undefined,
          };
        })}
      />
    </FoodLibraryFrame>
  );
}
