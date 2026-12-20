import Link from 'next/link';
import {
  Check,
  ChevronRight,
  ClipboardList,
  Inbox,
  NotebookPen,
} from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { cpCopy } from '../../../lib/client-portal/copy';
import type { FormsItem } from '../../../lib/client-portal/forms';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import { formatPublishedAt } from '../../client-portal/format';
import styles from './FormsDirectory.module.css';

/**
 * P7-6 — forms & check-ins directory (row structure from 21st Task List
 * 47325: status mark, title + detail, status pill). Lists only what the
 * client can act on truthfully today; see CP-BG-06 for the missing list.
 */
export function FormsDirectory({
  locale,
  messages: m,
  items,
}: {
  locale: Locale;
  messages: Messages;
  items: FormsItem[];
}) {
  const t = cpCopy(locale);
  const sep = locale === 'ar' ? '، ' : ' · ';
  const chevron = locale === 'ar' ? styles.flip : '';
  const when = (iso: string) =>
    localizeUiDigits(formatPublishedAt(iso, locale), locale);
  const renderItem = (item: FormsItem) => {
    if (item.kind !== 'assignment') return null;
    const title = item.title[locale] || item.title.en;
    const Icon = item.formKind === 'intake' ? NotebookPen : ClipboardList;
    if (item.state === 'submitted')
      return (
        <li key={item.assignmentId} className={styles.row}>
          <span className={styles.mark} data-tone="done" aria-hidden>
            <Check size={18} />
          </span>
          <span className={styles.main}>
            <span className={styles.rowTitle}>{title}</span>
            {item.submittedAt ? (
              <time className={styles.date} dateTime={item.submittedAt}>
                {t('forms.sent')}
                {sep}
                {when(item.submittedAt)}
              </time>
            ) : null}
          </span>
          <span className={styles.pill} data-tone="done">
            {t('forms.status.done')}
          </span>
        </li>
      );
    const tone = item.overdue ? 'reminder' : 'todo';
    return (
      <li key={item.assignmentId}>
        <Link
          href={`/forms/${item.assignmentId}`}
          className={`${styles.row} ${styles.link} cp-press`}
        >
          <span className={styles.mark} data-tone={tone} aria-hidden>
            <Icon size={18} />
          </span>
          <span className={styles.main}>
            <span className={styles.rowTitle}>{title}</span>
            {item.dueAt ? (
              <time className={styles.date} dateTime={item.dueAt}>
                {t('forms.due')}
                {sep}
                {when(item.dueAt)}
              </time>
            ) : null}
          </span>
          <span className={styles.pill} data-tone={tone}>
            {item.overdue ? t('forms.status.overdue') : t('forms.status.todo')}
          </span>
          <span className={styles.srOnly}>{t('forms.open')}</span>
          <ChevronRight
            size={18}
            aria-hidden
            className={`${styles.chev} ${chevron}`}
          />
        </Link>
      </li>
    );
  };
  const assignmentItems = items.filter((i) => i.kind === 'assignment');
  if (assignmentItems.length) {
    const open = assignmentItems.filter(
      (i) => i.kind === 'assignment' && i.state === 'open',
    );
    const history = assignmentItems.filter(
      (i) => i.kind === 'assignment' && i.state === 'submitted',
    );
    return (
      <div className={styles.page}>
        <header className={styles.head}>
          <h1 className={styles.title}>{t('forms.title')}</h1>
          <p className={styles.lede}>{t('forms.lede')}</p>
        </header>
        {open.length ? (
          <section className={styles.group}>
            <h2 className={styles.historyTitle}>
              {t('forms.status.todo')}{' '}
              <span>{formatUiNumber(open.length, locale)}</span>
            </h2>
            <ul className={styles.list}>{open.map(renderItem)}</ul>
          </section>
        ) : null}
        {history.length ? (
          <section className={styles.group}>
            <h2 className={styles.historyTitle}>
              {t('forms.history')}{' '}
              <span>{formatUiNumber(history.length, locale)}</span>
            </h2>
            <ul className={styles.list}>{history.map(renderItem)}</ul>
          </section>
        ) : null}
        <p className={styles.note}>{m['checkin.completed.notGate']}</p>
      </div>
    );
  }
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>{t('forms.title')}</h1>
        <p className={styles.lede}>{t('forms.lede')}</p>
      </header>
      {items.length ? (
        <ul className={styles.list}>
          {items.map((item) =>
            item.kind === 'assignment' ? null : item.kind === 'intake' ? (
              <li key="intake">
                <Link
                  href={`/forms/${item.assignmentId}`}
                  className={`${styles.row} ${styles.link} cp-press`}
                >
                  <span className={styles.mark} data-tone="todo" aria-hidden>
                    <NotebookPen size={18} />
                  </span>
                  <span className={styles.main}>
                    <span className={styles.rowTitle}>
                      {t('forms.intake.title')}
                    </span>
                    <span className={styles.detail}>
                      {t('forms.intake.body')}
                    </span>
                  </span>
                  <span className={styles.pill} data-tone="todo">
                    {t('forms.status.todo')}
                  </span>
                  <span className={styles.srOnly}>{t('forms.open')}</span>
                  <ChevronRight
                    size={18}
                    aria-hidden
                    className={`${styles.chev} ${chevron}`}
                  />
                </Link>
              </li>
            ) : (
              <li key={item.noticeId} className={styles.row}>
                <span className={styles.mark} data-tone="reminder" aria-hidden>
                  <ClipboardList size={18} />
                </span>
                <span className={styles.main}>
                  <span className={styles.rowTitle}>
                    {item.followup
                      ? m['checkin.reminder.followup.title']
                      : m['checkin.reminder.dayOf.title']}
                  </span>
                  <span className={styles.detail}>
                    {item.followup
                      ? m['checkin.reminder.followup.body']
                      : m['checkin.reminder.dayOf.body']}{' '}
                    {t('forms.checkinHere')}
                  </span>
                  <time className={styles.date} dateTime={item.createdAt}>
                    {localizeUiDigits(
                      formatPublishedAt(item.createdAt, locale),
                      locale,
                    )}
                  </time>
                </span>
                <span className={styles.pill} data-tone="reminder">
                  {t('forms.status.reminder')}
                </span>
              </li>
            ),
          )}
        </ul>
      ) : (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden>
            <Inbox size={26} strokeWidth={1.8} />
          </span>
          <h2 className={styles.emptyTitle}>{t('forms.empty.title')}</h2>
          <p className={styles.lede}>{t('forms.empty.body')}</p>
          <Link className={styles.home} href="/home">
            {t('nav.today')}
          </Link>
        </div>
      )}
      <p className={styles.note}>{m['checkin.completed.notGate']}</p>
    </div>
  );
}
