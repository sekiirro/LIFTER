'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronRight, X } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import type { BoardRow } from '../../../lib/workforce/checkin-board-model';
import type { CheckinDetail } from '../../../app/(app)/workforce/check-ins/detail-actions';
import { LoadingButton, type AsyncActionStatus } from '../../ui/LoadingButton';
import { initials } from '../../team/bits';
import { dayTime, day, deadlineState, duration, type T } from './format';
import s from './board.module.css';

export type LoadDetail = (input: {
  clientId: string;
  assignmentId: string;
}) => Promise<CheckinDetail>;

export function Panel({
  row,
  workspaceId,
  now,
  locale,
  t,
  status,
  canReview,
  next,
  loadDetail,
  onReview,
  onNext,
  onClose,
}: {
  row: BoardRow;
  workspaceId: string;
  now: number;
  locale: Locale;
  t: T;
  status: AsyncActionStatus | undefined;
  canReview: boolean;
  next: BoardRow | undefined;
  loadDetail: LoadDetail;
  onReview: () => void;
  onNext: () => void;
  onClose?: () => void;
}) {
  const [loaded, setLoaded] = useState<{
    id: string;
    data: CheckinDetail;
  } | null>(null);
  const detail = loaded?.id === row.assignmentId ? loaded.data : null;
  const { assignmentId, clientId, reviewedAt } = row;
  useEffect(() => {
    let live = true;
    loadDetail({ clientId, assignmentId })
      .catch((): CheckinDetail => ({ status: 'error' }))
      .then((data) => {
        if (live) setLoaded({ id: assignmentId, data });
      });
    return () => {
      live = false;
    };
  }, [assignmentId, clientId, reviewedAt, loadDetail]);

  const messages = getMessages(locale);
  const state = deadlineState(row, now, t, locale);
  const end = row.reviewedAt ? Date.parse(row.reviewedAt) : now;
  const gap = row.dueAt ? Date.parse(row.dueAt) - end : 0;
  const times = [
    [
      t('s95.ci.c.submitted'),
      row.submittedAt ? dayTime(row.submittedAt, locale) : '—',
    ],
    [t('s95.ci.deadlineAt'), row.dueAt ? dayTime(row.dueAt, locale) : '—'],
    row.reviewedAt
      ? [t('s95.ci.reviewedAt'), dayTime(row.reviewedAt, locale)]
      : [
          t(gap < 0 ? 's95.ci.overdueBy' : 's95.ci.remaining'),
          row.dueAt ? duration(gap, t, locale) : '—',
        ],
  ];
  const contact = [
    [t('s95.ci.username'), row.username],
    [t('s95.ci.telegram'), row.telegram ? `@${row.telegram}` : null],
    [t('s95.ci.phone'), row.phone],
    [t('s95.ci.c.trainer'), row.trainerName ?? t('s95.ci.unassigned')],
  ].filter(([, value]) => value) as [string, string][];

  return (
    <div className={s.panelFrame} data-testid="checkin-panel">
      <div
        key={row.assignmentId}
        className={s.panelBody}
        tabIndex={0}
        role="region"
        aria-label={t('s95.ci.panel')}
      >
        <header className={s.who}>
          <i className={s.avatarLg} aria-hidden="true">
            {initials(row.name)}
          </i>
          <div>
            <h2>
              <bdi>{row.name}</bdi>
            </h2>
            <p>
              <span className={s.pill} data-b={state.bucket}>
                {state.label}
              </span>
              {t('s95.ci.week', { date: day(row.scheduledAt, locale) })}
            </p>
          </div>
          {onClose ? (
            <button
              type="button"
              className={s.iconBtn}
              aria-label={t('s95.ci.close')}
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : null}
        </header>
        <div className={s.actions}>
          {row.submittedAt && !row.reviewedAt && canReview ? (
            <LoadingButton
              variant="filled"
              className={status === 'success' ? undefined : 'text-on-tint!'}
              externalStatus={status ?? 'idle'}
              announce={false}
              pendingLabel={t('s95.ci.saving')}
              successLabel={t('s95.ci.done')}
              errorLabel={t('s95.ci.markFull')}
              onAction={onReview}
            >
              {t('s95.ci.markFull')}
            </LoadingButton>
          ) : null}
          <Link
            className={s.secondary}
            href={`/clients/${row.clientId}?workspace=${workspaceId}`}
          >
            {t('s95.ci.openRecord')}
            <ArrowUpRight
              size={14}
              aria-hidden="true"
              className="rtl:-scale-x-100"
            />
          </Link>
        </div>

        <section aria-label={t('s95.ci.timeline')}>
          <h3>
            {t('s95.ci.timeline')}
            <span data-b={state.bucket}>{state.text}</span>
          </h3>
          <div className={s.timeline} aria-hidden="true">
            <span
              style={{ flexGrow: state.used || 0.001 }}
              data-b={state.bucket === 'awaiting' ? 'awaiting' : 'onTime'}
            />
            {state.over ? (
              <span style={{ flexGrow: state.over }} data-b={state.bucket} />
            ) : (
              <span style={{ flexGrow: 1 - state.used }} data-b="rest" />
            )}
          </div>
          <dl className={s.times}>
            {times.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className={s.hint}>
            {row.reviewedAt && row.reviewerName
              ? `${t('s95.ci.reviewedBy', { name: row.reviewerName })} · `
              : ''}
            {t('s95.ci.rule')}
          </p>
          {row.rejected ? (
            <p className="text-footnote text-red-text [overflow-wrap:anywhere]">
              {messages['s93.checkins.rejectedReason']}{' '}
              <bdi>{row.rejected}</bdi>
            </p>
          ) : null}
        </section>

        <section>
          <h3>{t('s95.ci.answers')}</h3>
          {!row.submittedAt ? (
            <p className={s.hint}>{t('s95.ci.noAnswers')}</p>
          ) : !detail ? (
            <div className={s.skeleton} aria-busy="true">
              <span />
              <span />
              <span />
            </div>
          ) : detail.status !== 'ok' ? (
            <p className={s.hint} role="alert">
              {t('s95.ci.detailError')}
            </p>
          ) : (
            <dl className={s.answers}>
              {detail.answers.map((answer, index) => (
                <div key={index}>
                  <dt>
                    <bdi>{answer.label}</bdi>
                  </dt>
                  <dd>
                    <bdi>{answer.value || t('s95.ci.noValue')}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section>
          <h3>{t('s95.ci.contact')}</h3>
          <dl className={s.contact}>
            {contact.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <bdi dir={label === t('s95.ci.phone') ? 'ltr' : 'auto'}>
                    {value}
                  </bdi>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {detail?.status === 'ok' ? (
          <section>
            <h3>{t('s95.ci.history')}</h3>
            {detail.history.length === 0 ? (
              <p className={s.hint}>{t('s95.ci.noHistory')}</p>
            ) : (
              <ul className={s.history}>
                {detail.history.map((item) => {
                  const past = deadlineState(item, now, t, locale);
                  return (
                    <li key={item.assignmentId}>
                      <span>
                        {t('s95.ci.week', {
                          date: day(item.scheduledAt, locale),
                        })}
                      </span>
                      <span className={s.pill} data-b={past.bucket}>
                        {past.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}
      </div>
      {next ? (
        <button type="button" className={s.next} onClick={onNext}>
          <span>{t('s95.ci.nextQueue')}</span>
          <bdi>{next.name}</bdi>
          <ChevronRight
            size={15}
            aria-hidden="true"
            className="rtl:-scale-x-100"
          />
        </button>
      ) : null}
    </div>
  );
}
