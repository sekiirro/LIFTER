import { Plus } from 'lucide-react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { FoodLibraryFrame } from '../../../../components/food-library/FoodLibraryFrame';
import { FoodsView } from '../../../../components/food-library/FoodsView';
import { nutritionCopy } from '../../../../components/food-library/nutrition-copy';
import { SectionError } from '../../../../components/food-library/SectionError';
import { PermissionDenied } from '../../../../components/shell/wo/states';
import { buttonVariants } from '../../../../components/ds/Button';
import { requireActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { ownerContext } from '../../../../lib/owner-operations/read';
import { resolveTrainerWorkspace } from '../../../../lib/trainer-portal/workspace';
import { isUuid } from '../../../../lib/client-notes/validation';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import {
  cleanQuery,
  newFoodHref,
  parseBasis,
  templatesHref,
} from '../../../../lib/food-library/model';
import { readFoodPage } from '../../../../lib/food-library/read';
import { getMessages } from '../../../../lib/i18n';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string;
    tab?: string;
    q?: string;
    basis?: string;
    cursor?: string;
    template?: string;
  }>;
}) {
  const [actor, params, store] = await Promise.all([
    requireActor(),
    searchParams,
    cookies(),
  ]);
  if (
    actor.role !== 'workspace_owner' &&
    actor.role !== 'platform_owner' &&
    actor.role !== 'trainer'
  )
    notFound();
  if (params.tab === 'templates')
    redirect(templatesHref(params.workspace, params.template));
  // Trainer Portal (TP-BG-08): trainers browse the same catalog (catalog_search is staff-readable).
  const workspaceId =
    actor.role === 'trainer'
      ? ((await resolveTrainerWorkspace(actor, params.workspace)) ?? notFound())
      : (await ownerContext(params.workspace, actor)).workspace;
  if (workspaceId && !isUuid(workspaceId)) notFound();
  if (params.cursor && !isUuid(params.cursor)) notFound();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const c = nutritionCopy(locale);
  const q = cleanQuery(params.q);
  const basis = parseBasis(params.basis);
  const ws = workspaceId ?? null;
  const catalog = await readFoodPage({
    actor,
    q,
    basis,
    cursor: params.cursor,
    locale,
  });
  if (catalog.status === 'not_permitted')
    return (
      <PermissionDenied
        title={m['s93.food.deniedTitle']}
        body={m['s93.food.deniedBody']}
      />
    );

  return (
    <FoodLibraryFrame
      locale={locale}
      workspaceId={ws}
      tab="foods"
      title={c.library}
      subtitle={c.libraryDescription}
      actions={
        ws && authorize(actor, 'coaching_work', ws) ? (
          <Link
            href={newFoodHref(ws)}
            aria-label={m['catalog.addFood']}
            className={buttonVariants({ variant: 'filled', size: 'md' })}
          >
            <Plus size={16} aria-hidden />
            <span>{m['catalog.addFood']}</span>
          </Link>
        ) : null
      }
    >
      {catalog.page ? (
        <FoodsView
          locale={locale}
          workspaceId={ws}
          q={q}
          basis={basis}
          cursor={params.cursor ?? null}
          rows={catalog.page.rows}
          hasMore={Boolean(catalog.page.nextCursor)}
          nextCursor={catalog.page.nextCursor}
        />
      ) : (
        <SectionError
          title={m['s93.food.errorTitle']}
          body={m['s93.food.errorBody']}
          retryLabel={m['states.retry']}
        />
      )}
    </FoodLibraryFrame>
  );
}
