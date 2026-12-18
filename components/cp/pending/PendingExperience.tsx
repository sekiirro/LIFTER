'use client';

import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  RefreshCw,
  ShieldOff,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { cpCopy } from '../../../lib/client-portal/copy';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { CpButton, CpLinkButton } from '../core/CpButton';
import { JourneyRail } from '../core/JourneyRail';
import { Mascot } from '../core/Mascot';
import { entrance, spring } from '../core/motion';
import styles from './PendingExperience.module.css';

export type PendingState =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'unavailable'
  | 'not_permitted'
  | 'workspace_suspended';

/**
 * Flagship waiting landing (P4-1). Pure view: ClientStatus owns polling and
 * redirects; the showcase drives it with synthetic states. Nothing here
 * invents an ETA (CP-BG-07).
 */
export function PendingExperience({
  state,
  locale,
  messages: m,
  refreshing = false,
  budgetReached = false,
  redirectFailed = false,
  onRefresh,
  continueHref = '/',
  header,
}: {
  state: PendingState;
  locale: Locale;
  messages: Messages;
  refreshing?: boolean;
  budgetReached?: boolean;
  redirectFailed?: boolean;
  onRefresh?: () => void;
  continueHref?: string;
  header?: ReactNode;
}) {
  const t = cpCopy(locale);
  const Forward = locale === 'ar' ? ArrowLeft : ArrowRight;
  const rail = state === 'approved' ? 'form' : 'approval';
  const alert =
    state === 'rejected' ||
    state === 'not_permitted' ||
    state === 'workspace_suspended';

  const title =
    state === 'pending'
      ? t('pending.title')
      : state === 'approved'
        ? t('pending.approvedTitle')
        : state === 'rejected'
          ? t('pending.rejectedTitle')
          : state === 'workspace_suspended'
            ? t('pending.workspaceSuspendedTitle')
            : state === 'unavailable'
              ? t('pending.unavailableTitle')
              : m['registrationApproval.statusDenied'];
  const body =
    state === 'pending'
      ? t('pending.body')
      : state === 'approved'
        ? t('pending.approvedBody')
        : state === 'rejected'
          ? t('pending.rejectedBody')
          : state === 'workspace_suspended'
            ? t('pending.workspaceSuspendedBody')
            : state === 'unavailable'
              ? t('pending.unavailableBody')
              : null;

  // Spec'd status contract: the explicit registration state stays in the heading
  // for assistive tech; denial and outage states carry no approval state.
  const stateLabel =
    state === 'pending'
      ? m['registrationApproval.statusPending']
      : state === 'approved'
        ? m['registrationApproval.statusApproved']
        : state === 'rejected'
          ? m['registrationApproval.statusRejected']
          : null;

  const item = (i: number) => ({
    initial: entrance.hidden,
    animate: entrance.shown,
    transition: { ...spring.calm, delay: 0.06 * i },
  });

  return (
    <div className={styles.page} data-state={state}>
      {header ? <div className={styles.header}>{header}</div> : null}
      <div className={styles.rail}>
        <JourneyRail
          current={rail}
          locale={locale}
          tone={alert ? 'alert' : 'normal'}
        />
      </div>

      <div className={styles.layout}>
        <div className={styles.stage} aria-hidden>
          <div className={styles.glow} />
          {alert ? (
            <div className={styles.alertIcon}>
              <ShieldOff size={56} strokeWidth={1.5} />
            </div>
          ) : (
            <Mascot className={styles.mascot} priority />
          )}
        </div>

        <section className={styles.copy} aria-labelledby="client-status-state">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={state}
              className={styles.copyInner}
              exit={{ opacity: 0, y: -12, transition: { duration: 0.15 } }}
            >
              {state === 'pending' ? (
                <motion.p className={styles.eyebrow} {...item(1)}>
                  <span className={styles.live} aria-hidden>
                    {budgetReached ? null : <span className={styles.ping} />}
                    <span className={styles.dot} />
                  </span>
                  {budgetReached ? t('pending.eyebrow') : t('pending.live')}
                </motion.p>
              ) : state === 'approved' ? (
                <motion.p
                  className={`${styles.eyebrow} ${styles.eyebrowDone}`}
                  {...item(1)}
                >
                  <Check size={14} strokeWidth={3} aria-hidden />
                  {m['registrationApproval.statusApproved']}
                </motion.p>
              ) : state === 'unavailable' ? (
                <motion.p
                  className={`${styles.eyebrow} ${styles.eyebrowWarn}`}
                  {...item(1)}
                >
                  <CircleAlert size={14} strokeWidth={2.5} aria-hidden />
                  {m['registrationApproval.unavailable']}
                </motion.p>
              ) : null}

              <motion.h1
                id="client-status-state"
                className={`cp-display ${styles.title}`}
                {...item(2)}
              >
                {stateLabel ? (
                  <span className="cp-visually-hidden">
                    {m['registrationApproval.clientStatus']}: {stateLabel}.{' '}
                  </span>
                ) : null}
                {title}
              </motion.h1>
              {body ? (
                <motion.p className={styles.body} {...item(3)}>
                  {body}
                </motion.p>
              ) : null}

              {state === 'approved' ? (
                <motion.p className={styles.note} {...item(4)}>
                  {m['registrationApproval.statusApprovedDetail']}
                </motion.p>
              ) : null}
              {state === 'pending' ? (
                <motion.div {...item(4)}>
                  <NextSteps locale={locale} />
                  <p className={styles.note}>{t('pending.noEta')}</p>
                </motion.div>
              ) : null}

              <motion.div className={styles.actions} {...item(5)}>
                {state === 'approved' ? (
                  <CpLinkButton href={continueHref} size="lg">
                    {t('pending.continue')}
                    <Forward size={18} aria-hidden />
                  </CpLinkButton>
                ) : state === 'pending' || state === 'unavailable' ? (
                  <CpButton
                    tone={state === 'pending' ? 'secondary' : 'primary'}
                    onClick={onRefresh}
                    disabled={refreshing || !onRefresh}
                    aria-busy={refreshing}
                  >
                    <RefreshCw
                      size={16}
                      aria-hidden
                      className={refreshing ? styles.spin : undefined}
                    />
                    {refreshing
                      ? m['registrationApproval.statusRefreshing']
                      : m['registrationApproval.statusRefresh']}
                  </CpButton>
                ) : null}
              </motion.div>

              {budgetReached && state === 'pending' ? (
                <p className={styles.note}>
                  {m['registrationApproval.statusBudgetReached']}
                </p>
              ) : null}
              {redirectFailed ? (
                <p className={styles.note} role="status" aria-live="polite">
                  {m['registrationApproval.statusRedirectFallback']}
                </p>
              ) : null}
            </motion.div>
          </AnimatePresence>

          <p
            className="cp-visually-hidden"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {refreshing ? m['registrationApproval.statusRefreshing'] : title}
          </p>
        </section>
      </div>
    </div>
  );
}

function NextSteps({ locale }: { locale: Locale }) {
  const t = cpCopy(locale);
  const steps = [t('pending.step1'), t('pending.step2'), t('pending.step3')];
  return (
    <div className={styles.steps}>
      <p className={styles.stepsTitle}>{t('pending.whatNext')}</p>
      <ol className={styles.stepList}>
        {steps.map((label, i) => (
          <li
            key={label}
            className={styles.step}
            data-current={i === 0 ? '' : undefined}
            aria-current={i === 0 ? 'step' : undefined}
          >
            <span className={styles.marker} aria-hidden>
              {i === 0 ? <span className={styles.markerPing} /> : null}
              <span className={styles.markerCore}>
                {i === 0 ? null : <span className="cp-num">{i + 1}</span>}
              </span>
            </span>
            <span className={styles.stepLabel}>{label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
