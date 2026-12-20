import type { Locale, ThemePreference } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import { getMessages } from '../../../lib/i18n';
import { BrandMark } from '../core/BrandMark';
import { LanguageSwitcher } from '../../ui/LanguageSwitcher';
import { ThemeSwitcher } from '../../ui/ThemeSwitcher';
import { QuestionnaireSignOut } from './QuestionnaireSignOut';
import styles from './QuestionnaireHeader.module.css';

/**
 * Separate global LIFTER top bar for the active Intake route.
 * Imports the real animated LanguageSwitcher and ThemeSwitcher used by Login
 * and shared portals (including their motion and keyboard focus).
 */
export function QuestionnaireHeader({
  locale,
  theme = 'system',
  workspaceName,
}: {
  locale: Locale;
  theme?: ThemePreference;
  workspaceName?: string;
}) {
  const t = cpCopy(locale);
  const m = getMessages(locale);
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <BrandMark className={styles.mark} />
        <span>{workspaceName ?? 'LIFTER'}</span>
      </div>
      <div className={styles.tools}>
        <div className={styles.switcherSlot}>
          <LanguageSwitcher
            value={locale}
            label={m['language.label']}
            scale={0.72}
            useLocaleFade
          />
        </div>
        <div className={styles.switcherSlot}>
          <ThemeSwitcher
            value={theme}
            label={m['theme.label']}
            locale={locale}
            scale={0.72}
            useIrisTransition
          />
        </div>
        <QuestionnaireSignOut label={t('nav.signOut')} />
      </div>
    </header>
  );
}
