/*
 * Exercise detail (P17W, W9 from scratch). Media on the leading side (C58 video thumbnail), title, description and ONE primary
 * action on the trailing side (inspiration: saasui pika p17/04), then "Additional details" as C53 label -> value rows
 * (inspiration: ideogram p17/03), plan defaults, notes and alternatives as C55 rows. Remove is a quiet secondary action.
 * Pure presentation: every permission decision (canEdit / canRemove / canCustomize) is made by the page's gate block.
 */
import { Dumbbell } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { CatalogExerciseDetailRow } from '../../lib/catalog/server';
import type { NormalizedExercise } from '../../lib/catalog/schemas';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  alternativeName,
  type ExerciseAlternativeOption,
} from '../../lib/catalog/exercise-editor';
import {
  detailHref,
  fill,
  fmtNumber,
  videoHost,
} from '../../lib/exercise-library/model';
import { buttonVariants } from '../ds/Button';
import { StatusPill } from '../ds/StatusPill';
import { Alert } from '../ui/Alert';
import { Item, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '../ui/Item';
import KeyValueList from '../ui/KeyValueList';
import { VideoPlaceholder, VideoThumbnail } from '../ui/VideoThumbnail';

export function ExerciseDetail({
  locale,
  row,
  exercise,
  scope,
  workspaceId,
  alternatives,
  canEdit,
  canEditPrivate = false,
  canCustomize,
  removeSlot,
  children,
}: {
  locale: Locale;
  row: CatalogExerciseDetailRow;
  exercise: NormalizedExercise;
  scope: 'global' | 'workspace';
  workspaceId: string | null;
  alternatives: readonly ExerciseAlternativeOption[];
  canEdit: boolean;
  canEditPrivate?: boolean;
  canCustomize: boolean;
  removeSlot: ReactNode;
  /** Customize or private-edit panel (client), rendered below the details. */
  children?: ReactNode;
}) {
  const m = getMessages(locale);
  const effective = row.payload.effective_fields as
    Record<string, unknown> | undefined;
  const effectiveVideo = effective?.video as { value?: unknown } | undefined;
  const resolved =
    row.variation?.video_url ??
    (effectiveVideo ? effectiveVideo.value : row.payload.video_url);
  const videoUrl = typeof resolved === 'string' && resolved ? resolved : null;
  const name = exercise.names[locale] || exercise.names.en;
  const rawOtherName =
    locale === 'ar'
      ? exercise.names.ar
        ? exercise.names.en
        : ''
      : exercise.names.ar || '';
  const otherName = rawOtherName && rawOtherName !== name ? rawOtherName : '';
  const defaults = exercise.defaults;
  const none = m['catalog.editorNone'];
  const reps = defaults?.reps;
  const repText = reps
    ? reps.kind === 'fixed'
      ? fmtNumber(reps.value, locale)
      : `${fmtNumber(reps.min, locale)}–${fmtNumber(reps.max, locale)}`
    : none;
  const removed = row.lifecycle_state === 'removed';
  const alias = row.requested_id !== row.survivor_id;
  const taxonomy = (kind: 'muscle' | 'equipment', code: string) =>
    m[`catalog.taxonomy.${kind}.${code}` as keyof typeof m] ?? code;
  const altIds = defaults?.alternativeExerciseIds ?? [];

  return (
    <div
      className="grid min-w-0 gap-8"
      data-testid="exercise-detail"
      data-current-version={row.version}
    >
      {removed ? (
        <Alert tone="warning" title={m['catalog.editorLifecycleRemoved']} />
      ) : null}
      {alias ? (
        <Alert tone="info" title={m['catalog.editorLifecycleSuperseded']}>
          <p className="m-0 pt-1 text-subheadline">
            {m['catalog.detailMergedTo']}{' '}
            <Link
              className="text-[var(--tint-text)] underline"
              href={detailHref(row.survivor_id, { workspaceId, scope })}
            >
              <bdi dir="ltr">{row.survivor_id}</bdi>
            </Link>
          </p>
        </Alert>
      ) : null}

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
        <div className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          {videoUrl ? (
            <VideoThumbnail
              href={videoUrl}
              host={videoHost(videoUrl)}
              label={m['catalog.detailOpenVideo']}
            />
          ) : (
            <VideoPlaceholder label={m['s93.ex.noVideoShort']} />
          )}
        </div>
        <div className="grid min-w-0 content-start gap-5">
          <div className="grid min-w-0 gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={scope === 'workspace' ? 'purple' : 'blue'}>
                {scope === 'workspace'
                  ? m['s93.ex.scopeWorkspace']
                  : m['s93.ex.scopeGlobal']}
              </StatusPill>
              <StatusPill tone={removed ? 'gray' : 'green'}>
                {removed
                  ? m['catalog.editorLifecycleRemoved']
                  : m['catalog.editorLifecycleActive']}
              </StatusPill>
            </div>
            {otherName ? (
              <p
                className="m-0 min-w-0 text-subheadline text-label-secondary [overflow-wrap:anywhere]"
                lang={locale === 'ar' ? 'en' : 'ar'}
              >
                <bdi>{otherName}</bdi>
              </p>
            ) : null}
          </div>
          <section
            aria-labelledby="ex-description"
            className="grid min-w-0 gap-1"
          >
            <h2 id="ex-description" className="m-0 text-headline text-label">
              {m['catalog.editorDescription']}
            </h2>
            <p className="m-0 max-w-[62ch] whitespace-pre-line text-body text-label [overflow-wrap:anywhere]">
              <bdi>{exercise.description ?? none}</bdi>
            </p>
          </section>
          {canCustomize || canEditPrivate || canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              {canCustomize ? (
                <a
                  href="#customize"
                  className={buttonVariants({ variant: 'filled', size: 'lg' })}
                >
                  {m['s93.ex.customize']}
                </a>
              ) : null}
              {canEditPrivate ? (
                <a
                  href="#edit-private"
                  className={buttonVariants({ variant: 'filled', size: 'lg' })}
                >
                  {m['s93.ex.editPrivate']}
                </a>
              ) : null}
              {canEdit ? (
                <Link
                  href={`/exercise-library/${row.survivor_id}/edit`}
                  className={buttonVariants({
                    variant: canCustomize || canEditPrivate ? 'gray' : 'filled',
                    size: 'lg',
                  })}
                >
                  {m['catalog.editAsNewVersion']}
                </Link>
              ) : null}
            </div>
          ) : null}
          <section aria-labelledby="ex-details" className="grid min-w-0 gap-1">
            <h2 id="ex-details" className="m-0 text-headline text-label">
              {m['s93.ex.additionalDetails']}
            </h2>
            <KeyValueList
              items={[
                {
                  label: m['catalog.editorPrimaryMuscle'],
                  value: taxonomy('muscle', exercise.primaryMuscle),
                },
                {
                  label: m['catalog.editorSecondaryMuscles'],
                  value: exercise.secondaryMuscles.length
                    ? exercise.secondaryMuscles
                        .map((code) => taxonomy('muscle', code))
                        .join(' · ')
                    : none,
                },
                {
                  label: m['catalog.editorEquipment'],
                  value: taxonomy('equipment', exercise.equipment),
                },
                {
                  label: m['catalog.detailVersion'],
                  value: <bdi dir="ltr">{fmtNumber(row.version, locale)}</bdi>,
                },
              ]}
            />
          </section>
          <section aria-labelledby="ex-defaults" className="grid min-w-0 gap-1">
            <h2 id="ex-defaults" className="m-0 text-headline text-label">
              {m['catalog.editorDefaultsTitle']}
            </h2>
            <KeyValueList
              items={[
                {
                  label: m['catalog.editorReps'],
                  value: <bdi dir="ltr">{repText}</bdi>,
                },
                {
                  label: m['catalog.editorRest'],
                  value:
                    defaults?.restSeconds === undefined ? (
                      none
                    ) : (
                      <bdi dir="ltr">
                        {fill(m['s93.ex.seconds'], {
                          count: fmtNumber(defaults.restSeconds, locale),
                        })}
                      </bdi>
                    ),
                },
                {
                  label: m['catalog.editorRir'],
                  value:
                    defaults?.rir === undefined || defaults.rir === null ? (
                      none
                    ) : (
                      <bdi dir="ltr">{fmtNumber(defaults.rir, locale)}</bdi>
                    ),
                },
              ]}
            />
          </section>
          <section aria-labelledby="ex-notes" className="grid min-w-0 gap-1">
            <h2 id="ex-notes" className="m-0 text-headline text-label">
              {m['catalog.editorNotes']}
            </h2>
            <p className="m-0 whitespace-pre-line text-subheadline text-label-secondary [overflow-wrap:anywhere]">
              <bdi>{exercise.notes ?? none}</bdi>
            </p>
          </section>
        </div>
      </div>

      <section aria-labelledby="ex-alternatives" className="grid min-w-0 gap-2">
        <h2 id="ex-alternatives" className="m-0 text-headline text-label">
          {m['catalog.editorAlternatives']}
        </h2>
        {altIds.length ? (
          <ItemGroup aria-label={m['catalog.editorAlternatives']}>
            {altIds.map((alternativeId) => {
              const privateRef = alternativeId.startsWith('w:');
              const id = alternativeId.replace(/^[gw]:/, '');
              const option = alternatives.find((item) =>
                privateRef
                  ? item.kind === 'private' && item.id === id
                  : item.kind !== 'private' && item.id === id,
              );
              return (
                <li key={alternativeId}>
                  <Item
                    asChild
                    className="rounded-xl px-2 py-3 hover:bg-fill-quaternary/60"
                  >
                    <Link
                      href={detailHref(id, {
                        workspaceId,
                        scope: privateRef ? 'workspace' : 'global',
                      })}
                    >
                      <ItemMedia variant="icon" aria-hidden>
                        <Dumbbell />
                      </ItemMedia>
                      <ItemContent className="basis-0">
                        <ItemTitle>
                          <bdi className="[overflow-wrap:anywhere]">
                            {option
                              ? alternativeName(option, locale)
                              : m['s93.ex.unknownExercise']}
                          </bdi>
                        </ItemTitle>
                      </ItemContent>
                    </Link>
                  </Item>
                </li>
              );
            })}
          </ItemGroup>
        ) : (
          <p className="m-0 text-subheadline text-label-secondary">{none}</p>
        )}
      </section>

      {children}

      {removeSlot ? (
        <section
          aria-label={m['s93.ex.dangerZone']}
          className="grid gap-2 border-t border-[var(--separator)] pt-6"
        >
          {removeSlot}
        </section>
      ) : null}
    </div>
  );
}
