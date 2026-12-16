'use client';

import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy, type CpKey } from '../../../lib/client-portal/copy';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import {
  cookingDay,
  kitchenScene,
  type CookingDay,
  type KitchenStatus,
} from '../../../lib/client-portal/kitchen';
import { CpAnchorButton, CpButton, CpLinkButton } from '../core/CpButton';
import { JourneyRail } from '../core/JourneyRail';
import { spring } from '../core/motion';
import {
  contactHref,
  type SupportContact,
} from '../../../lib/client-portal/projections';
import { ChefStage } from './ChefStage';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import styles from './KitchenExperience.module.css';

function cairoDay(date: string, locale: Locale): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    },
  ).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

function DayTrack({
  where,
  locale,
  dueDate,
}: {
  where: CookingDay;
  locale: Locale;
  dueDate: string;
}) {
  const t = cpCopy(locale);
  const current =
    where.phase === 'day' ? where.day : where.phase === 'due' ? 5 : 0;
  return (
    <div className={styles.track}>
      <div className={styles.trackHead}>
        <p className={styles.trackDay}>
          {where.phase === 'day' || where.phase === 'due'
            ? localizeUiDigits(
                t('kitchen.day', { n: formatUiNumber(current, locale) }),
                locale,
              )
            : t('kitchen.notStarted')}
        </p>
        <p className={styles.trackDue}>
          <span>{t('kitchen.readyBy')}</span>{' '}
          <strong>{cairoDay(dueDate, locale)}</strong>
        </p>
      </div>
      <ol className={styles.days}>
        {[1, 2, 3, 4, 5].map((n) => {
          const state =
            n < current ? 'done' : n === current ? 'current' : 'next';
          return (
            <li
              key={n}
              className={styles.dayItem}
              data-state={state}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span className={styles.dot} aria-hidden>
                {state === 'done' ? <Check size={12} strokeWidth={3} /> : null}
                {state === 'current' ? <span className={styles.ping} /> : null}
              </span>
              <span className={styles.dayLabel}>
                {localizeUiDigits(
                  t('kitchen.dayShort', { n: formatUiNumber(n, locale) }),
                  locale,
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function KitchenExperience({
  locale,
  status,
  now,
  header,
  planHref,
  workoutHref,
  nutritionHref,
  contact,
  onRetry,
}: {
  locale: Locale;
  status: KitchenStatus;
  /** ISO instant from the server render, so SSR and hydration agree. */
  now: string;
  header?: ReactNode;
  planHref?: string;
  workoutHref?: string;
  nutritionHref?: string;
  /** CP-BG-03: shown on the burnt scene only when the backend returned a usable contact. */
  contact?: SupportContact | null;
  onRetry?: () => void;
}) {
  const t = cpCopy(locale);
  const reduce = usePrefersReducedMotion();
  const instant = new Date(now);
  const scene = kitchenScene(status, instant);
  const Arrow = locale === 'ar' ? ArrowLeft : ArrowRight;
  const L = (s: string) => localizeUiDigits(s, locale);

  const projection =
    status.kind === 'cooking' || status.kind === 'partial'
      ? status.projection
      : undefined;
  const where = projection ? cookingDay(projection, instant) : undefined;

  let eyebrow = t('kitchen.eyebrow');
  let title: string;
  let body: string;
  const notes: string[] = [];
  let action: ReactNode = null;
  let tone: 'cooking' | 'ready' | 'burnt' | 'error' = 'cooking';

  switch (status.kind) {
    case 'ready':
      tone = 'ready';
      eyebrow = status.early
        ? t('kitchen.ready.early')
        : t('kitchen.ready.eyebrow');
      title = t('kitchen.ready.title');
      body = t('kitchen.ready.body');
      if (planHref)
        action = (
          <CpLinkButton href={planHref} size="lg">
            {t('kitchen.ready.open')}
            <Arrow aria-hidden size={18} />
          </CpLinkButton>
        );
      break;
    case 'partial': {
      const workout = status.ready === 'workout';
      title = t(
        workout ? 'kitchen.partial.title' : 'kitchen.partial.titleNutrition',
      );
      body = t(
        workout ? 'kitchen.partial.body' : 'kitchen.partial.bodyNutrition',
      );
      const href = workout ? workoutHref : nutritionHref;
      if (href)
        action = (
          <CpLinkButton href={href} size="lg">
            {t(
              workout
                ? 'kitchen.partial.openWorkout'
                : 'kitchen.partial.openNutrition',
            )}
            <Arrow aria-hidden size={18} />
          </CpLinkButton>
        );
      break;
    }
    case 'overdue':
      tone = 'burnt';
      eyebrow = t('kitchen.burnt.eyebrow');
      title = t('kitchen.burnt.title');
      body = t('kitchen.burnt.body');
      {
        const href = contactHref(contact ?? null);
        if (href)
          action = (
            <CpAnchorButton
              href={href}
              size="lg"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('burnt.contact')}
              <Arrow aria-hidden size={18} />
            </CpAnchorButton>
          );
      }
      break;
    case 'error':
      tone = 'error';
      title = t('kitchen.error.title');
      body = t('kitchen.error.body');
      if (onRetry)
        action = (
          <CpButton tone="secondary" size="lg" onClick={onRetry}>
            <RotateCw aria-hidden size={18} />
            {t('common.retry')}
          </CpButton>
        );
      break;
    case 'cooking':
      if (!where) {
        title = t('kitchen.story.title');
        body = t('kitchen.story.body');
      } else if (where.phase === 'before') {
        title = t('kitchen.before.title');
        body = t('kitchen.before.body', {
          date: cairoDay(where.startDate, locale),
        });
        if (status.afterCutoff) notes.push(t('kitchen.afterCutoff'));
      } else {
        const d = where.phase === 'day' ? where.day : 5;
        title = t(`kitchen.d${d}.title` as CpKey);
        body = t(`kitchen.d${d}.body` as CpKey);
        if (where.phase === 'day' && where.friday)
          notes.push(t('kitchen.friday'));
      }
      break;
  }

  const enter = reduce
    ? { opacity: 0 }
    : { opacity: 0, y: 12, filter: 'blur(4px)' };
  return (
    <div className={styles.page} data-tone={tone}>
      {header ? <div className={styles.header}>{header}</div> : null}
      <div className={styles.rail}>
        <JourneyRail
          current={tone === 'ready' ? 'ready' : 'cooking'}
          locale={locale}
          tone={tone === 'burnt' ? 'alert' : 'normal'}
        />
      </div>
      <main className={styles.main}>
        <div className={styles.stageWrap}>
          <div className={styles.stageGlow} aria-hidden />
          <ChefStage
            scene={scene}
            alt={t('kitchen.sceneAlt')}
            priority
            className={styles.stage}
          />
        </div>
        <div className={styles.copy} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${status.kind}-${scene}`}
              className={styles.copyInner}
              initial={enter}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={spring.calm}
            >
              <p className={styles.eyebrow} data-tone={tone}>
                {eyebrow}
              </p>
              <h1 className={styles.title}>{L(title)}</h1>
              <p className={styles.body}>{L(body)}</p>
              {notes.map((note) => (
                <p key={note} className={styles.note}>
                  {L(note)}
                </p>
              ))}
            </motion.div>
          </AnimatePresence>
          {where && projection ? (
            <DayTrack
              where={where}
              locale={locale}
              dueDate={projection.dayFiveDate}
            />
          ) : null}
          {action ? <div className={styles.actions}>{action}</div> : null}
        </div>
      </main>
    </div>
  );
}
