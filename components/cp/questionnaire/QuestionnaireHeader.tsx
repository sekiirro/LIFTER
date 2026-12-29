import type { Locale, ThemePreference } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import { getMessages } from '../../../lib/i18n';
import { WorkspaceMark, WorkspaceName } from '../core/WorkspaceName';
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
  preview = false,
}: {
  locale: Locale;
  theme?: ThemePreference;
  workspaceName?: string;
  /** Tried by staff: language and theme change here only, and signing out does nothing. */
  preview?: boolean;
}) {
  const t = cpCopy(locale);
  const m = getMessages(locale);
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <WorkspaceMark
          locale={locale}
          name={workspaceName}
          className={styles.mark}
        />
        <WorkspaceName locale={locale} name={workspaceName} />
      </div>
      <div className={styles.tools}>
        <div className={styles.switcherSlot}>
          <LanguageSwitcher
            value={locale}
            label={m['language.label']}
            scale={0.72}
            useLocaleFade
            keep={!preview}
          />
        </div>
        <div className={styles.switcherSlot}>
          <ThemeSwitcher
            value={theme}
            label={m['theme.label']}
            locale={locale}
            scale={0.72}
            useIrisTransition
            keep={!preview}
          />
        </div>
        <QuestionnaireSignOut
          label={t('nav.signOut')}
          failureLabel={m['states.error.description']}
          inert={preview}
        />
      </div>
    </header>
  );
}
