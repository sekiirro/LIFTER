import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  LOCALE_COOKIE,
  parseLocale,
  type Locale,
} from '../../../lib/design/preferences';
import { WorkspaceMark, WorkspaceName } from './WorkspaceName';
import { CpPreferences } from './CpPreferences';
import styles from './JourneyHeader.module.css';

type HeaderProps = { workspaceName?: string; end?: ReactNode };

/** Minimal Journey-mode chrome: wordmark, language/theme, optional sign-out. */
export function JourneyHeaderView({
  locale,
  workspaceName,
  end,
}: HeaderProps & { locale: Locale }) {
  const t = cpCopy(locale);
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <WorkspaceMark
          locale={locale}
          name={workspaceName}
          className={styles.mark}
        />
        <WorkspaceName
          locale={locale}
          name={workspaceName}
          className={styles.word}
        />
      </div>
      <div className={styles.end}>
        <CpPreferences
          locale={locale}
          labels={{
            language: t('prefs.language'),
            switchTo: t('prefs.switchTo'),
            dark: t('prefs.dark'),
            light: t('prefs.light'),
          }}
        />
        {end}
      </div>
    </header>
  );
}

/** Reads the locale cookie itself; use JourneyHeaderView where the page already knows the locale. */
export async function JourneyHeader(props: HeaderProps) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return <JourneyHeaderView locale={locale} {...props} />;
}
