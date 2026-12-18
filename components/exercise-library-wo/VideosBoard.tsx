'use client';

// Workspace exercise videos. A workspace video is the workspace override of a
// global exercise; the global exercise and other workspaces are never written.
import { PageHeader } from '../ds/PageHeader';
import { motion } from 'motion/react';
import { ArrowLeft, Check, Search, Trash2, Video } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import {
  resetExerciseOverrideFieldAction,
  saveExerciseOverrideAction,
} from '../../app/(app)/exercise-library/actions';
import { isAllowedCatalogVideoUrl } from '../../lib/catalog/video-variation';
import { MAX_CATALOG_NOTE_LENGTH } from '../../lib/catalog/schemas';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n/index';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { libraryHref } from '../../lib/exercise-library/model';
import { SegmentedControl } from '../ds/SegmentedControl';
import { Select } from '../ui/Select';
import { copy, searchTerms, type Copy } from './copy';
import {
  displayName,
  fold,
  indexExercises,
  PAGE_SIZE,
  videoLink,
  type Exercise,
  type Indexed,
} from './model';
import { VideoDisclosure } from './parts';
import styles from './board.module.css';

type Tab = 'all' | 'mine' | 'none';

export function VideosBoard({
  exercises,
  workspaces,
  workspaceId,
  initialExercise,
  locale: initialLocale,
}: {
  exercises: Exercise[];
  workspaces: { id: string; name: string }[];
  workspaceId: string;
  initialExercise: string | null;
  locale: Locale;
}) {
  const live = useLocaleMessages(initialLocale);
  const locale = live.locale as 'en' | 'ar';
  const t = useMemo(() => copy(live.messages), [live.messages]);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const router = useRouter();
  const workspaceName =
    workspaces.find((w) => w.id === workspaceId)?.name ?? '';

  const rows = useMemo(
    () =>
      indexExercises(
        exercises.filter((e) => e.scope === 'global'),
        searchTerms(getMessages('en'), getMessages('ar')),
      ).sort((a, b) =>
        displayName(a, locale).localeCompare(displayName(b, locale), locale),
      ),
    [exercises, locale],
  );
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [picked, setPicked] = useState(initialExercise);
  const view = useMemo(() => {
    const words = fold(query).split(' ').filter(Boolean);
    return rows.filter(
      (row) =>
        words.every((word) => row.haystack.includes(word)) &&
        (tab === 'all' || (tab === 'mine') === !!row.overrideVideo),
    );
  }, [rows, query, tab]);
  const selected = rows.find((row) => row.id === picked) ?? null;

  return (
    <div className={`${styles.page} ${styles.videos}`}>
      <PageHeader
        icon={<Video />}
        title={t('videos')}
        subtitle={t('videosSubtitle')}
        eyebrow={
          <Link className={styles.backLink} href={libraryHref({ workspaceId })}>
            <ArrowLeft size={14} aria-hidden className="rtl:rotate-180" />
            {t('title')}
          </Link>
        }
        actions={
          workspaces.length > 1 && (
            <div className={styles.workspaceSelect}>
              <Select
                label={t('workspace')}
                closeLabel={t('close')}
                dir={dir}
                value={workspaceId}
                onChange={(next) =>
                  router.push(
                    `/catalog-variations?workspace=${encodeURIComponent(next)}`,
                  )
                }
                data={workspaces.map((w) => ({ value: w.id, label: w.name }))}
              />
            </div>
          )
        }
      />

      <div className={styles.split} data-selected={!!selected || undefined}>
        <section className={styles.directory} aria-label={t('globalExercises')}>
          <div className={styles.toolbar}>
            <span className={styles.search}>
              <Search size={16} aria-hidden />
              <input
                type="search"
                aria-label={t('search')}
                placeholder={t('search')}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLimit(PAGE_SIZE);
                }}
              />
            </span>
          </div>
          <div className={styles.resultBar}>
            <SegmentedControl<Tab>
              size="sm"
              aria-label={t('video')}
              value={tab}
              onValueChange={(next) => {
                setTab(next);
                setLimit(PAGE_SIZE);
              }}
              segments={[
                { value: 'all', label: t('all') },
                { value: 'mine', label: t('withWorkspaceVideo') },
                { value: 'none', label: t('withoutWorkspaceVideo') },
              ]}
            />
          </div>
          <div className={styles.list}>
            {view.length ? (
              <ul>
                {view.slice(0, limit).map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className={styles.videoItem}
                      aria-current={row.id === picked || undefined}
                      onClick={() => setPicked(row.id)}
                    >
                      <bdi>{displayName(row, locale)}</bdi>
                      <small>
                        {row.overrideVideo
                          ? t('lanesWorkspace')
                          : row.ownVideo
                            ? t('globalVideo')
                            : t('noVideoShort')}
                      </small>
                      {row.overrideVideo && <Video size={14} aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className={styles.empty}>
                <h2>{t('noResultsTitle')}</h2>
                <p>{t('noResultsBody')}</p>
              </div>
            )}
            {view.length > limit && (
              <button
                type="button"
                className={styles.more}
                onClick={() => setLimit((n) => n + PAGE_SIZE)}
              >
                {t('showMore', { shown: limit, total: view.length })}
              </button>
            )}
          </div>
        </section>

        <section className={styles.detail} aria-label={t('details')}>
          {selected ? (
            <Lanes
              // A new version of this override starts the form over.
              key={`${selected.id}:${selected.overrideVersion}`}
              exercise={selected}
              workspaceId={workspaceId}
              workspaceName={workspaceName}
              locale={locale}
              t={t}
              onBack={() => setPicked(null)}
            />
          ) : (
            <p className={styles.emptyInspector}>{t('selectHint')}</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Lanes({
  exercise,
  workspaceId,
  workspaceName,
  locale,
  t,
  onBack,
}: {
  exercise: Indexed;
  workspaceId: string;
  workspaceName: string;
  locale: 'en' | 'ar';
  t: Copy;
  onBack: () => void;
}) {
  const router = useRouter();
  const title = displayName(exercise, locale);
  const [url, setUrl] = useState(exercise.overrideVideo ?? '');
  const [note, setNote] = useState(exercise.overrideNotes ?? '');
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<
    'idle' | 'saving' | 'saved' | 'failed' | 'conflict'
  >('idle');
  const [removing, setRemoving] = useState(false);
  const operation = useRef<{ fingerprint: string; key: string } | null>(null);

  const trimmedUrl = url.trim();
  const trimmedNote = note.trim();
  const dirty =
    trimmedUrl !== (exercise.overrideVideo ?? '') ||
    trimmedNote !== (exercise.overrideNotes ?? '').trim();
  const urlError = trimmedUrl
    ? isAllowedCatalogVideoUrl(trimmedUrl)
      ? videoLink(trimmedUrl).provider
        ? null
        : t('unplayable')
      : t('errVideo')
    : !trimmedNote && !exercise.overrideVideo
      ? t('errRequired')
      : null;
  const effective = exercise.overrideVideo ?? exercise.ownVideo;

  function keyFor(payload: unknown) {
    const fingerprint = JSON.stringify(payload);
    if (operation.current?.fingerprint !== fingerprint)
      operation.current = { fingerprint, key: crypto.randomUUID() };
    return operation.current.key;
  }

  async function run(action: () => Promise<{ status: string }>) {
    setState('saving');
    let status = 'unavailable';
    try {
      status = (await action()).status;
    } catch {}
    if (status !== 'ok') {
      setState(status === 'conflict' ? 'conflict' : 'failed');
      return;
    }
    setState('saved');
    router.refresh();
  }

  function save() {
    setTried(true);
    // A link the product cannot play is never stored as if it worked.
    if (urlError || !dirty || state === 'saving') return;
    const request: Record<string, unknown> = {};
    if (trimmedUrl !== (exercise.overrideVideo ?? ''))
      request.video_url = trimmedUrl || null;
    if (trimmedNote !== (exercise.overrideNotes ?? '').trim())
      request.notes = trimmedNote || null;
    void run(() =>
      saveExerciseOverrideAction({
        workspaceId,
        exerciseId: exercise.id,
        expectedVersion: exercise.overrideVersion,
        operationKey: keyFor([request, exercise.overrideVersion]),
        request,
      }),
    );
  }

  const remove = () =>
    run(() =>
      resetExerciseOverrideFieldAction({
        workspaceId,
        exerciseId: exercise.id,
        expectedVersion: exercise.overrideVersion,
        operationKey: keyFor(['video', exercise.overrideVersion]),
        field: 'video',
      }),
    );

  return (
    <motion.div
      className={styles.lanes}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
    >
      <button type="button" className={styles.paneBack} onClick={onBack}>
        <ArrowLeft size={14} aria-hidden className="rtl:rotate-180" />
        {t('globalExercises')}
      </button>
      <div className={styles.lanesHead}>
        <h2 className={styles.title}>
          <bdi>{title}</bdi>
        </h2>
        <Link
          className={styles.textButton}
          href={libraryHref({ workspaceId }).concat(
            libraryHref({ workspaceId }).includes('?') ? '&' : '?',
            `exercise=${exercise.id}`,
          )}
        >
          {t('openExercise')}
        </Link>
      </div>

      <p
        className={styles.effective}
        data-source={
          exercise.overrideVideo
            ? 'workspace'
            : exercise.ownVideo
              ? 'global'
              : 'none'
        }
      >
        {t(
          exercise.overrideVideo
            ? 'seesWorkspace'
            : exercise.ownVideo
              ? 'seesGlobal'
              : 'seesNone',
          { workspace: workspaceName },
        )}
      </p>
      {effective && (
        <VideoDisclosure
          key={effective}
          url={effective}
          title={title}
          caption={
            exercise.overrideVideo
              ? t('workspaceVideo', { workspace: workspaceName })
              : t('globalVideo')
          }
          t={t}
        />
      )}

      <div className={styles.lane}>
        <h3>{t('globalVideo')}</h3>
        {exercise.ownVideo ? (
          <a
            href={exercise.ownVideo}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className={styles.link}
          >
            {exercise.ownVideo}
          </a>
        ) : (
          <p className={styles.hint}>{t('noGlobalVideo')}</p>
        )}
        <p className={styles.hint}>{t('globalReadOnly')}</p>
      </div>

      <form
        className={styles.lane}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <h3>{t('workspaceVideo', { workspace: workspaceName })}</h3>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t('videoUrl')}</span>
          <input
            className={styles.input}
            type="url"
            inputMode="url"
            dir="ltr"
            placeholder="https://youtu.be/…"
            value={url}
            aria-invalid={(tried && !!urlError) || undefined}
            onChange={(event) => {
              setUrl(event.target.value);
              setState('idle');
            }}
          />
          {tried && urlError ? (
            <span className={styles.error} role="alert">
              {urlError}
            </span>
          ) : (
            <span className={styles.hint}>{t('videoHint')}</span>
          )}
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t('workspaceNotes')}</span>
          <textarea
            className={styles.input}
            rows={3}
            dir="auto"
            maxLength={MAX_CATALOG_NOTE_LENGTH}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setState('idle');
            }}
          />
        </label>
        <div className={styles.footActions}>
          {exercise.overrideVideo &&
            (removing ? (
              <>
                <span className={styles.hint}>{t('removeVideoConfirm')}</span>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setRemoving(false)}
                >
                  {t('keep')}
                </button>
                <button
                  type="button"
                  className={styles.dangerButton}
                  onClick={() => {
                    setRemoving(false);
                    void remove();
                  }}
                >
                  {t('removeConfirm')}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={styles.removeButton}
                onClick={() => setRemoving(true)}
              >
                <Trash2 size={15} aria-hidden />
                {t('removeVideo')}
              </button>
            ))}
          <span className={styles.status} role="status">
            {state === 'saved' && (
              <span className={styles.saved}>
                <Check size={15} aria-hidden />
                {t('saved')}
              </span>
            )}
            {state === 'failed' && (
              <span className={styles.error}>{t('saveFailed')}</span>
            )}
            {state === 'conflict' && (
              <span className={styles.error}>{t('conflict')}</span>
            )}
          </span>
          {exercise.overrideVersion > 0 && (
            <span className={styles.hint}>
              {t('version', { n: exercise.overrideVersion })}
            </span>
          )}
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={!dirty || state === 'saving'}
          >
            {state === 'saving' ? t('saving') : t('saveVideo')}
          </button>
        </div>
      </form>
      {exercise.otherVideos > 0 && (
        <p className={styles.hint}>
          {t('otherVideos', { n: exercise.otherVideos })}
        </p>
      )}
    </motion.div>
  );
}
