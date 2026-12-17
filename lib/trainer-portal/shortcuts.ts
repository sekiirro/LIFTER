/**
 * Trainer Portal keyboard shortcuts (prompt2 §33, TP-PO-1 R7). One definition feeds the global
 * handler, the "?" reference sheet and Settings. Single letters only fire outside text fields and
 * never with Ctrl/Alt/Meta, so browser and OS shortcuts are untouched; ⌘K / Ctrl+K opens search.
 */
import type { Locale } from '../design/preferences';
import type { TpDestination } from './navigation';

/** "g" then a key goes to a destination (Gmail/Linear convention). */
export const GO_KEYS: ReadonlyArray<{
  key: string;
  to: TpDestination | 'settings';
}> = [
  { key: 'h', to: 'today' },
  { key: 'p', to: 'priorities' },
  { key: 'k', to: 'checkins' },
  { key: 'c', to: 'clients' },
  { key: 'r', to: 'requests' },
  { key: 'w', to: 'workoutTemplates' },
  { key: 'n', to: 'nutritionTemplates' },
  { key: 'f', to: 'forms' },
  { key: 'm', to: 'myWork' },
  { key: 's', to: 'settings' },
];

/** Window (ms) between "g" and the destination key. */
export const GO_WINDOW_MS = 1200;

/** `sequence`: press the keys one after another (G then H), not together. */
export type ShortcutRow = { keys: string[]; label: string; sequence?: boolean };
export type ShortcutGroup = { title: string; rows: ShortcutRow[] };

const copy = {
  en: {
    title: 'Keyboard shortcuts',
    general: 'General',
    goTo: 'Go to',
    search: 'Search clients, library and actions',
    searchSlash: 'Search',
    help: 'Show keyboard shortcuts',
    close: 'Close a dialog or menu',
    then: 'then',
    hint: 'Letter shortcuts work when you are not typing in a field.',
  },
  ar: {
    title: 'اختصارات الكيبورد',
    general: 'عام',
    goTo: 'روح على',
    search: 'دوّر على العملاء والمكتبة والأوامر',
    searchSlash: 'بحث',
    help: 'اعرض اختصارات الكيبورد',
    close: 'اقفل أي نافذة أو قايمة',
    then: 'وبعدين',
    hint: 'اختصارات الحروف بتشتغل وإنت مش بتكتب في خانة.',
  },
} as const;

export function shortcutCopy(locale: Locale) {
  return copy[locale === 'ar' ? 'ar' : 'en'];
}

export function shortcutGroups(
  locale: Locale,
  label: (to: TpDestination | 'settings') => string,
  mac: boolean,
): ShortcutGroup[] {
  const c = shortcutCopy(locale);
  return [
    {
      title: c.general,
      rows: [
        { keys: [mac ? '⌘' : 'Ctrl', 'K'], label: c.search },
        { keys: ['/'], label: c.searchSlash },
        { keys: ['?'], label: c.help },
        { keys: ['Esc'], label: c.close },
      ],
    },
    {
      title: c.goTo,
      rows: GO_KEYS.map((entry) => ({
        keys: ['G', entry.key.toUpperCase()],
        label: label(entry.to),
        sequence: true,
      })),
    },
  ];
}

/** True when the event target is a place where typing letters must not trigger shortcuts. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function')
    return false;
  const el = target as HTMLElement;
  if (el.isContentEditable) return true;
  return Boolean(
    el.closest(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"], [role="dialog"] [cmdk-input]',
    ),
  );
}
