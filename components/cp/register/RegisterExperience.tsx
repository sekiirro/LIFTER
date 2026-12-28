import { LinkIcon, UsersRound } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cpCopy } from '../../../lib/client-portal/copy';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { BrandShader } from '../core/BrandShader';
import { CpPreferences } from '../core/CpPreferences';
import styles from './RegisterExperience.module.css';

/**
 * P3-2 Registration. Split composition after the PO's login (form + living
 * brand panel), reshaped for a client joining a coach: invitation context,
 * honest "what happens next", and no health questions before approval.
 * Pure layout: the page owns link validation, session checks and the
 * SignupForm contract.
 */
export function RegisterExperience({
  locale,
  identity,
  gymName,
  banner,
  children,
}: {
  locale: Locale;
  /** Workspace logo + name (RegistrationBrand). */
  identity: ReactNode;
  gymName: string;
  banner?: { src: string; alt: string };
  children: ReactNode;
}) {
  const t = cpCopy(locale);
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <header className={styles.top}>
          <div className={styles.identity}>{identity}</div>
          <CpPreferences
            locale={locale}
            labels={{
              language: t('prefs.language'),
              switchTo: t('prefs.switchTo'),
              dark: t('prefs.dark'),
              light: t('prefs.light'),
            }}
          />
        </header>

        <div className={styles.column}>
          <p
            className={`${styles.eyebrow} ${styles.enter}`}
            style={{ animationDelay: '40ms' }}
          >
            <LinkIcon size={14} aria-hidden />
            <span className="cp-visually-hidden">
              {getMessages(locale)['registration.publicValid']}{' '}
            </span>
            {t('register.eyebrow', { gym: gymName })}
          </p>
          <h1
            className={`cp-display ${styles.title} ${styles.enter}`}
            style={{ animationDelay: '90ms' }}
          >
            {t('register.title')}
          </h1>
          <p
            className={`${styles.body} ${styles.enter}`}
            style={{ animationDelay: '140ms' }}
          >
            {t('register.body')}
          </p>

          <div
            className={`${styles.card} ${styles.enter}`}
            style={{ animationDelay: '200ms' }}
            data-registration-card="premium-centered"
          >
            {children}
          </div>

          <p
            className={`${styles.signIn} ${styles.enter}`}
            style={{ animationDelay: '260ms' }}
          >
            {t('register.haveAccount')}{' '}
            <Link href="/login" className={styles.link}>
              {t('register.signIn')}
            </Link>
          </p>
        </div>
      </main>

      <aside className={styles.aside} aria-labelledby="register-aside-title">
        {banner ? (
          <div className={styles.banner}>
            <Image
              src={banner.src}
              alt={banner.alt}
              fill
              unoptimized
              sizes="50vw"
              className={styles.bannerImg}
            />
            <div className={styles.bannerScrim} aria-hidden />
          </div>
        ) : (
          <BrandShader />
        )}
        <div
          className={styles.asideCopy}
          data-on-photo={banner ? '' : undefined}
        >
          <h2 id="register-aside-title" className={styles.asideTitle}>
            {t('register.asideTitle')}
          </h2>
          <p className={styles.asideBody}>{t('register.asideBody')}</p>
          <div className={styles.after}>
            <p className={styles.afterTitle}>{t('register.next')}</p>
            <ol className={styles.afterList}>
              {(
                [
                  'register.after1',
                  'register.after2',
                  'register.after3',
                ] as const
              ).map((key, i) => (
                <li key={key}>
                  <span className={`${styles.afterNum} cp-num`} aria-hidden>
                    {i + 1}
                  </span>
                  {t(key)}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </aside>
    </div>
  );
}

/** A good link to a workspace with no free seat: who it is, what to do, and that the link still counts. */
export function RegisterFull({
  locale,
  gymName,
  identity,
}: {
  locale: Locale;
  gymName: string;
  identity: ReactNode;
}) {
  const t = cpCopy(locale);
  return (
    <div className={styles.page} data-variant="full">
      <main className={styles.mainCentered}>
        <header className={styles.top}>
          <div className={styles.identity}>{identity}</div>
          <CpPreferences
            locale={locale}
            labels={{
              language: t('prefs.language'),
              switchTo: t('prefs.switchTo'),
              dark: t('prefs.dark'),
              light: t('prefs.light'),
            }}
          />
        </header>
        <div className={styles.unavailable} data-registration-full="">
          <div className={styles.unavailableIcon} aria-hidden>
            <UsersRound size={40} strokeWidth={1.6} />
          </div>
          <h1 className={`cp-display ${styles.unavailableTitle}`}>
            {t('register.fullTitle')}
          </h1>
          <p className={styles.body}>
            {t('register.fullBody', { gym: gymName })}
          </p>
          <p className={styles.body}>{t('register.fullKeep')}</p>
        </div>
      </main>
    </div>
  );
}

/** Invalid / expired / revoked invitation: one calm message, no form. */
export function RegisterUnavailable({
  locale,
  approvedMessage,
}: {
  locale: Locale;
  approvedMessage: string;
}) {
  const t = cpCopy(locale);
  return (
    <div className={styles.page} data-variant="unavailable">
      <main className={styles.mainCentered}>
        <header className={styles.top}>
          <span className={styles.wordmark}>LIFTER</span>
          <CpPreferences
            locale={locale}
            labels={{
              language: t('prefs.language'),
              switchTo: t('prefs.switchTo'),
              dark: t('prefs.dark'),
              light: t('prefs.light'),
            }}
          />
        </header>
        <div className={styles.unavailable}>
          <div className={styles.unavailableIcon} aria-hidden>
            <LinkIcon size={40} strokeWidth={1.6} />
          </div>
          <h1 className={`cp-display ${styles.unavailableTitle}`}>
            {t('register.invalidTitle')}
          </h1>
          <p className={styles.body}>
            {approvedMessage} {t('register.invalidBody')}
          </p>
        </div>
      </main>
    </div>
  );
}
