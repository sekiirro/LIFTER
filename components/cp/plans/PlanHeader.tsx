import Link from 'next/link';
import { Download, FileSpreadsheet, FileText, History } from 'lucide-react';
import type { ReactNode } from 'react';
import { EdgeAwareDetails } from './EdgeAwareDetails';
import type { Locale } from '../../../lib/design/preferences';
import type { PublishedRevisionRef } from '../../../lib/client-access/portal-projection';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import { formatPublishedAt } from '../../client-portal/format';
import { VersionPicker } from './VersionPicker';
import styles from './PlanHeader.module.css';

/**
 * P7-3/P7-4 shared plan header: kind eyebrow, coach-authored title, current
 * version, version history (published revisions only), downloads through the
 * existing export route, and coach notes. Older versions are flagged.
 */
export function PlanHeader({
  locale,
  basePath,
  eyebrow,
  title,
  icon,
  planId,
  revisionNumber,
  publishedAt,
  revisions,
  notes,
  labels,
}: {
  locale: Locale;
  basePath: string;
  eyebrow: string;
  title: string;
  icon: ReactNode;
  planId: string;
  revisionNumber: number;
  publishedAt: string;
  revisions: PublishedRevisionRef[];
  notes: string[];
  /** Approved F22 export labels. */
  labels: { pdf: string; excel: string };
}) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  const latest = revisions.reduce(
    (max, r) => Math.max(max, r.revisionNumber),
    revisionNumber,
  );
  const older = revisionNumber < latest;
  const exportBase = `/plans/${planId}/export?revision=${revisionNumber}`;
  const date = L(formatPublishedAt(publishedAt, locale));
  const sorted = [...revisions].sort(
    (a, b) => b.revisionNumber - a.revisionNumber,
  );
  return (
    <header className={styles.header}>
      {title.trim().toLowerCase() !== eyebrow.trim().toLowerCase() ? (
        <p className={styles.eyebrow}>
          <span className={styles.icon} aria-hidden>
            {icon}
          </span>
          {eyebrow}
        </p>
      ) : null}
      <h1 className={styles.title}>
        <bdi>{title}</bdi>
      </h1>
      <p className={styles.meta}>
        {L(t('today.version', { n: formatUiNumber(revisionNumber, locale) }))}
        {locale === 'ar' ? '، ' : ' · '}
        <time dateTime={publishedAt}>{t('today.updated', { date })}</time>
      </p>
      {older ? (
        <p className={styles.old} role="status">
          <History size={16} aria-hidden />
          <span>{t('plan.viewingOld')}</span>
          <Link href={basePath} className={styles.oldLink}>
            {t('plan.backToLatest')}
          </Link>
        </p>
      ) : null}
      <div className={styles.actions}>
        {sorted.length > 1 ? (
          <VersionPicker
            label={t('plan.versions')}
            basePath={basePath}
            value={revisionNumber}
            options={sorted.map((r) => ({
              value: r.revisionNumber,
              label:
                L(
                  t('plan.versionOption', {
                    n: formatUiNumber(r.revisionNumber, locale),
                    date: formatPublishedAt(r.publishedAt, locale),
                  }),
                ) +
                (r.revisionNumber === latest ? ` (${t('plan.latest')})` : ''),
            }))}
          />
        ) : null}
        <EdgeAwareDetails
          className={styles.download}
          menuSelector="[data-menu]"
          data-tour="plan-download"
        >
          <summary className={`${styles.downloadBtn} cp-press`}>
            <Download size={17} aria-hidden />
            {t('plan.download')}
          </summary>
          <div className={styles.downloadMenu} data-menu="">
            <a
              href={`${exportBase}&format=pdf`}
              className={styles.downloadItem}
            >
              <FileText size={18} aria-hidden />
              {labels.pdf}
            </a>
            <a
              href={`${exportBase}&format=excel`}
              className={styles.downloadItem}
            >
              <FileSpreadsheet size={18} aria-hidden />
              {labels.excel}
            </a>
          </div>
        </EdgeAwareDetails>
      </div>
      {notes.length ? (
        <section
          className={styles.notes}
          aria-label={t('plan.coachNotes')}
          data-tour="plan-notes"
        >
          <h2 className={styles.notesTitle}>{t('plan.coachNotes')}</h2>
          {notes.map((note, i) => (
            <p key={i} className={styles.notesText}>
              <bdi>{note}</bdi>
            </p>
          ))}
        </section>
      ) : null}
    </header>
  );
}
