import { cookies } from 'next/headers';
import Link from 'next/link';
import { InfoTip } from '../../../../components/cp/core/InfoTip';
import { JourneyRail } from '../../../../components/cp/core/JourneyRail';
import { PreviewFrame } from '../../../../components/cp/preview/PreviewFrame';
import { cpCopy } from '../../../../lib/client-portal/copy';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import styles from './index.module.css';

export const dynamic = 'force-dynamic';

const scenes = [
  ['pending', 'Pending approval (P4-1)'],
  ['register', 'Registration (P3-2)'],
  ['intake', 'Intake form (P5-1)'],
  ['kitchen', 'Intro, plans cooking, D-03, late, ready (P6)'],
  ['home', 'Today dashboard (P7-2)'],
  ['workout', 'Workout plan (P7-3)'],
  ['nutrition', 'Nutrition plan + alternatives (P7-4)'],
  ['progress', 'Progress + leaderboard (P7-5)'],
  ['forms', 'Forms directory (P7-6)'],
  ['notifications', 'Notifications (P7-7)'],
  ['subscription', 'Subscription (P7-8)'],
  ['settings', 'Settings (P7-9)'],
] as const;

export default async function ClientShowcaseIndex() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const t = cpCopy(locale);
  return (
    <PreviewFrame
      title="Client Portal"
      banner={t('preview.banner')}
      basePath="/showcase/client"
      states={[]}
      active=""
    >
      <main className={styles.main}>
        <h1 className="cp-display">LIFTER Client Portal</h1>
        <ul className={styles.grid}>
          {scenes.map(([id, label]) => (
            <li key={id}>
              <Link
                className={`${styles.card} cp-press`}
                href={`/showcase/client/${id}`}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <section className={styles.section}>
          <h2>Foundations</h2>
          {(
            ['registered', 'approval', 'form', 'cooking', 'ready'] as const
          ).map((s) => (
            <div key={s} className={styles.rail}>
              <JourneyRail current={s} locale={locale} />
            </div>
          ))}
          <JourneyRail current="cooking" locale={locale} tone="alert" />
          <p className={styles.tip}>
            InfoTip{' '}
            <InfoTip label={t('info.label')}>
              {t('cooking.afterCutoff')}
            </InfoTip>
          </p>
        </section>
      </main>
    </PreviewFrame>
  );
}
