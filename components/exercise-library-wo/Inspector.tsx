'use client';

import { motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { Anatomy } from '../anatomy/Anatomy';
import type { Copy } from './copy';
import { repsText, restText } from './copy';
import {
  alternativeValues,
  displayName,
  effectiveVideo,
  optionValue,
  type Indexed,
} from './model';
import { VideoDisclosure } from './parts';
import styles from './board.module.css';

export function Inspector({
  exercise,
  rows,
  position,
  total,
  workspaceName,
  videosHref,
  locale,
  names,
  t,
  onStep,
  onSelect,
  onEdit,
  onClose,
}: {
  exercise: Indexed;
  rows: Indexed[];
  position: number;
  total: number;
  workspaceName: string;
  videosHref: string;
  locale: 'en' | 'ar';
  names: {
    muscle: (code: string) => string;
    equipment: (code: string) => string;
  };
  t: Copy;
  onStep: (delta: number) => void;
  onSelect: (id: string) => void;
  onEdit: () => void;
  onClose?: () => void;
}) {
  const global = exercise.scope === 'global';
  const video = effectiveVideo(exercise);
  const title = displayName(exercise, locale);
  const other = locale === 'ar' ? exercise.nameEn : exercise.nameAr;
  const alternatives = alternativeValues(exercise).map((value) => ({
    value,
    row: rows.find((row) => optionValue(row) === value),
  }));
  const stats = [
    [t('reps'), repsText(exercise.reps)],
    [t('rir'), exercise.rir === null ? null : String(exercise.rir)],
    [t('rest'), restText(exercise.rest, t)],
  ] as const;

  return (
    <div className={styles.inspectorBody}>
      <div className={styles.inspectorTop}>
        <span className={styles.badge} data-scope={exercise.scope}>
          {global ? t('global') : workspaceName}
        </span>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={t('previous')}
          disabled={position <= 1}
          onClick={() => onStep(-1)}
        >
          <ChevronLeft size={16} aria-hidden className="rtl:rotate-180" />
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={t('next')}
          disabled={!position || position >= total}
          onClick={() => onStep(1)}
        >
          <ChevronRight size={16} aria-hidden className="rtl:rotate-180" />
        </button>
        {onClose && (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={t('close')}
            onClick={onClose}
          >
            <X size={16} aria-hidden />
          </button>
        )}
      </div>

      <div className={styles.inspectorScroll}>
        <motion.div
          key={exercise.id}
          className={styles.inspectorStack}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
        >
          <header>
            <h2 className={styles.title}>
              <bdi>{title}</bdi>
            </h2>
            {other && other !== title && (
              <p className={styles.altName}>
                <bdi>{other}</bdi>
              </p>
            )}
          </header>
        </motion.div>

        {/* Outside the keyed block so highlights cross-fade between exercises. */}
        <section className={styles.anatomyRow} aria-label={t('muscles')}>
          <Anatomy
            className={styles.inspectorAnatomy}
            label={t('muscleMap', { name: title })}
            viewLabels={{ front: t('front'), back: t('back') }}
            nameOf={names.muscle}
            primary={exercise.primary ? [exercise.primary] : []}
            secondary={exercise.secondary}
          />
          <dl className={styles.facts}>
            <dt data-dot="primary">{t('primary')}</dt>
            <dd>{exercise.primary ? names.muscle(exercise.primary) : '—'}</dd>
            {exercise.secondary.length > 0 && (
              <>
                <dt data-dot="secondary">{t('secondary')}</dt>
                <dd>{exercise.secondary.map(names.muscle).join(', ')}</dd>
              </>
            )}
            <dt>{t('equipment')}</dt>
            <dd>{exercise.equipment.map(names.equipment).join(', ') || '—'}</dd>
          </dl>
        </section>

        <section>
          <h3>{t('prescription')}</h3>
          <dl className={styles.stats}>
            {stats.map(([label, value]) => (
              <div key={label}>
                <dd dir="ltr">{value ?? '—'}</dd>
                <dt>{label}</dt>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h3>{t('video')}</h3>
          {video ? (
            <VideoDisclosure
              key={`${exercise.id}:${video}`}
              url={video}
              title={title}
              caption={
                exercise.overrideVideo
                  ? t('workspaceVideo', { workspace: workspaceName })
                  : global
                    ? t('globalVideo')
                    : t('exerciseVideo')
              }
              t={t}
            />
          ) : (
            <p className={styles.noVideo}>
              <VideoOff size={15} aria-hidden />
              {t('noVideo')}
            </p>
          )}
        </section>

        {exercise.description && (
          <section>
            <h3>{t('description')}</h3>
            <p className={styles.prose} dir="auto">
              {exercise.description}
            </p>
          </section>
        )}
        {(exercise.notes || exercise.overrideNotes) && (
          <section>
            <h3>{t('notes')}</h3>
            {exercise.notes && (
              <p className={styles.prose} dir="auto">
                {exercise.notes}
              </p>
            )}
            {exercise.overrideNotes &&
              exercise.overrideNotes !== exercise.notes && (
                <p className={styles.prose} dir="auto">
                  {exercise.overrideNotes}
                </p>
              )}
          </section>
        )}
        {alternatives.length > 0 && (
          <section>
            <h3>{t('alternatives')}</h3>
            <ul className={styles.alternatives}>
              {alternatives.map(({ value, row }) => (
                <li key={value}>
                  {row ? (
                    <button type="button" onClick={() => onSelect(row.id)}>
                      <bdi>{displayName(row, locale)}</bdi>
                      <small>
                        {row.equipment.map(names.equipment).join(', ')}
                      </small>
                    </button>
                  ) : (
                    <span>{t('unavailableAlt')}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {global && exercise.otherVideos > 0 && (
          <p className={styles.hint}>
            {t('otherVideos', { n: exercise.otherVideos })}
          </p>
        )}
      </div>

      <div className={styles.inspectorFoot}>
        {global && (
          <Link className={styles.secondaryButton} href={videosHref}>
            <Video size={15} aria-hidden />
            {t('workspaceVideoAction')}
          </Link>
        )}
        <button type="button" className={styles.primaryButton} onClick={onEdit}>
          <Pencil size={15} aria-hidden />
          {global ? t('customize') : t('edit')}
        </button>
      </div>
    </div>
  );
}
