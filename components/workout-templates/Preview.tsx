'use client';

// Day disclosure motion adapted from 21st.dev @ddoemonn/accordion (C70).
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronDown, Copy as CopyIcon, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Copy } from './copy';
import type { Template } from './model';
import { Ribbon, dayDetail, dayName } from './parts';
import styles from './templates.module.css';

export function Preview({
  template,
  scale,
  t,
  muscleName,
  formatDate,
  labHref,
  onAssign,
  onRename,
  onDuplicate,
  onDelete,
  busy,
}: {
  template: Template;
  scale: number;
  t: Copy;
  muscleName: (code: string) => string;
  formatDate: (iso: string) => string;
  labHref: string;
  onAssign: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const muscles = [
    ...template.muscles.map((m) => ({ ...m, label: muscleName(m.code) })),
    ...(template.unclassified
      ? [
          {
            code: 'none',
            sets: template.unclassified,
            label: t('unclassified'),
          },
        ]
      : []),
  ];
  const top = Math.max(1, ...muscles.map((m) => m.sets));
  const reveal = (id: string) => {
    setOpen(id);
    requestAnimationFrame(() =>
      document.getElementById(`tpl-day-${id}`)?.scrollIntoView({
        block: 'nearest',
        behavior: reduced ? 'auto' : 'smooth',
      }),
    );
  };
  return (
    <div className={styles.preview}>
      <div className={styles.previewScroll}>
        <header className={styles.previewHead}>
          <h2>
            <bdi>{template.title}</bdi>
          </h2>
          <p>
            {t('modifiedOn', { date: formatDate(template.updatedAt) })} ·{' '}
            {t('version', { n: template.version })}
          </p>
          <div className={styles.tools}>
            <button type="button" onClick={onRename} disabled={busy}>
              <Pencil size={15} aria-hidden />
              {t('rename')}
            </button>
            <button type="button" onClick={onDuplicate} disabled={busy}>
              <CopyIcon size={15} aria-hidden />
              {t('duplicate')}
            </button>
            <button
              type="button"
              className={styles.destructive}
              onClick={onDelete}
              disabled={busy}
            >
              <Trash2 size={15} aria-hidden />
              {t('remove')}
            </button>
          </div>
        </header>

        <dl className={styles.stats}>
          {(
            [
              ['trainingDays', template.trainingDays],
              ['restDays', template.restDays],
              ['totalDays', template.days.length],
              ['exercises', template.exerciseCount],
              ['sets', template.sets],
            ] as const
          ).map(([key, value]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        <section aria-label={t('program')}>
          <Ribbon
            days={template.days}
            scale={scale}
            t={t}
            selected={open}
            onSelect={reveal}
          />
        </section>

        {template.notes ? (
          <section>
            <h3>{t('notes')}</h3>
            <p className={styles.notes} dir="auto">
              {template.notes}
            </p>
          </section>
        ) : null}

        {template.days.length ? (
          <section>
            <h3>{t('days')}</h3>
            <ol className={styles.days}>
              {template.days.map((day, i) => {
                const expanded = open === day.id;
                const disclosable = !day.rest && day.exercises.length > 0;
                const head = (
                  <>
                    <span className={styles.dayNumber}>{i + 1}</span>
                    <span className={styles.dayText}>
                      <strong>
                        <bdi>{dayName(day, t)}</bdi>
                      </strong>
                      <span>{dayDetail(day, t)}</span>
                    </span>
                  </>
                );
                return (
                  <li key={day.id} id={`tpl-day-${day.id}`}>
                    {disclosable ? (
                      <button
                        type="button"
                        className={styles.dayHead}
                        aria-expanded={expanded}
                        onClick={() => setOpen(expanded ? null : day.id)}
                      >
                        {head}
                        <ChevronDown
                          size={16}
                          aria-hidden
                          className={styles.chevron}
                        />
                      </button>
                    ) : (
                      <div className={styles.dayHead}>{head}</div>
                    )}
                    <AnimatePresence initial={false}>
                      {expanded && disclosable ? (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={
                            reduced
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 480, damping: 44 }
                          }
                          className={styles.dayBody}
                        >
                          <ul>
                            {day.exercises.map((exercise) => (
                              <li key={exercise.id}>
                                <bdi>{exercise.name}</bdi>
                                <span>
                                  {t('setsShort', { n: exercise.sets })}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : null}

        <section>
          <h3>{t('byMuscle')}</h3>
          {muscles.length ? (
            <ul className={styles.muscles}>
              {muscles.map((muscle) => (
                <li key={muscle.code}>
                  <span>{muscle.label}</span>
                  <span className={styles.track} aria-hidden>
                    <span
                      style={{ transform: `scaleX(${muscle.sets / top})` }}
                    />
                  </span>
                  <strong>{muscle.sets}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>{t('byMuscleNone')}</p>
          )}
        </section>
      </div>
      <footer className={styles.previewFoot}>
        <button
          type="button"
          className={styles.footSecondary}
          onClick={onAssign}
        >
          {t('assign')}
        </button>
        <Link href={labHref} className={styles.footPrimary}>
          {t('open')}
        </Link>
      </footer>
    </div>
  );
}
