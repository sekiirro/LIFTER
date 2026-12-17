import type { CpKey } from './copy';

/**
 * P8-3 — client keyboard shortcuts. Keys are matched by physical `code`, so
 * they work the same on Arabic and English layouts. Navigation only: no
 * shortcut changes data. Single-key shortcuts can be turned off (WCAG 2.1.4,
 * device-local `lifter.cp.shortcuts.v1` = "off").
 */

export const SHORTCUTS_KEY = 'lifter.cp.shortcuts.v1';
export const SHORTCUTS_EVENT = 'cp:shortcuts';
/** Time allowed between "G" and the destination key. */
export const SEQUENCE_MS = 1200;

export type GoTarget = {
  code: string;
  key: string;
  href: string;
  label: CpKey;
};

export const GO_TARGETS: readonly GoTarget[] = [
  { code: 'KeyT', key: 'T', href: '/home', label: 'nav.today' },
  { code: 'KeyW', key: 'W', href: '/plans/workout', label: 'nav.workout' },
  { code: 'KeyN', key: 'N', href: '/plans/nutrition', label: 'nav.nutrition' },
  { code: 'KeyP', key: 'P', href: '/progress', label: 'nav.progress' },
  {
    code: 'KeyI',
    key: 'I',
    href: '/notifications',
    label: 'nav.notifications',
  },
  { code: 'KeyS', key: 'S', href: '/account/settings', label: 'nav.settings' },
];

export type KeyInput = {
  code: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  repeat: boolean;
};

export type ShortcutContext = {
  /** Focus is in a text field, select or contenteditable. */
  typing: boolean;
  /** Another modal (dialog, tour) is open. */
  modalOpen: boolean;
  enabled: boolean;
  /** Timestamp of a pending "G", or null. */
  pendingG: number | null;
  now: number;
};

export type ShortcutAction =
  | { kind: 'none' }
  | { kind: 'arm' }
  | { kind: 'help' }
  | { kind: 'go'; href: string };

export function shortcutAction(
  e: KeyInput,
  ctx: ShortcutContext,
): ShortcutAction {
  if (!ctx.enabled || ctx.typing || ctx.modalOpen || e.isComposing || e.repeat)
    return { kind: 'none' };
  if (e.ctrlKey || e.metaKey || e.altKey) return { kind: 'none' };
  if (e.code === 'Slash' && e.shiftKey) return { kind: 'help' };
  if (e.shiftKey) return { kind: 'none' };
  if (ctx.pendingG !== null && ctx.now - ctx.pendingG <= SEQUENCE_MS) {
    const target = GO_TARGETS.find((t) => t.code === e.code);
    if (target) return { kind: 'go', href: target.href };
    return { kind: 'none' };
  }
  if (e.code === 'KeyG') return { kind: 'arm' };
  return { kind: 'none' };
}

export function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return ![
      'button',
      'checkbox',
      'radio',
      'submit',
      'reset',
      'range',
      'color',
      'file',
    ].includes(type);
  }
  return (
    el.getAttribute('role') === 'textbox' ||
    el.getAttribute('role') === 'combobox'
  );
}
