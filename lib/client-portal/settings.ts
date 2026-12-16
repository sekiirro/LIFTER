import type { SettingsStrings } from '../../components/cp/settings/SettingsView';
import type { Locale } from '../design/preferences';
import type { Messages } from '../i18n';
import { cpCopy } from './copy';

/**
 * P7-9 — resolved strings for the settings page. Approved F24 copy
 * (accountSettings.*, leaderboard.optOut.*, S57-PO-12/13) keeps its exact
 * keys; CP-only labels come from cpCopy (CP-BG-10).
 */
export function settingsStrings(locale: Locale, m: Messages): SettingsStrings {
  const t = cpCopy(locale);
  return {
    title: m['accountSettings.title'],
    account: t('settings.account'),
    usernameHint: t('settings.usernameHint'),
    username: {
      label: m['clientSignup.username'],
      save: m['clientNotes.saveChanges'],
      saved: m['clientNotes.editedToast'],
      failed: m['states.error.description'],
      tooShort: m['accountSettings.username.tooShort'],
      tooLong: m['accountSettings.username.tooLong'],
      invalidChars: m['accountSettings.username.invalidChars'],
      unavailable: m['accountSettings.username.unavailable'],
    },
    appearance: t('settings.appearance'),
    language: t('settings.language'),
    theme: t('settings.theme'),
    themeSystem: t('settings.theme.system'),
    themeLight: t('settings.theme.light'),
    themeDark: t('settings.theme.dark'),
    leaderboard: t('settings.leaderboard'),
    mayAppear: m['leaderboard.optOut.mayAppear'],
    mayAppearBody: m['leaderboard.optOut.mayAppearBody'],
    ineligible: m['leaderboard.ineligible'],
    turnOff: m['leaderboard.optOut.turnOffParticipation'],
    optOutSuccess: m['leaderboard.optOut.success'],
    optedOut: m['leaderboard.optedOut'],
    failed: m['states.error.description'],
    help: t('settings.help'),
    tour: t('settings.tour'),
    shortcuts: t('nav.shortcuts'),
    history: t('settings.history'),
    forms: t('settings.forms'),
    subscription: t('settings.subscription'),
    signOutTitle: t('settings.signOutTitle'),
    signOut: t('nav.signOut'),
    signingOut: t('nav.signingOut'),
    signOutFailed: t('nav.signOutFailed'),
  };
}
