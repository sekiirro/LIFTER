import { describe, expect, it } from 'vitest';
import {
  shortcutAction,
  SEQUENCE_MS,
  type KeyInput,
  type ShortcutContext,
} from '../../lib/client-portal/shortcuts';

const key = (code: string, extra: Partial<KeyInput> = {}): KeyInput => ({
  code,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  isComposing: false,
  repeat: false,
  ...extra,
});
const ctx = (extra: Partial<ShortcutContext> = {}): ShortcutContext => ({
  typing: false,
  modalOpen: false,
  enabled: true,
  pendingG: null,
  now: 1000,
  ...extra,
});

describe('shortcutAction', () => {
  it('? opens help; G then a letter navigates within the window', () => {
    expect(shortcutAction(key('Slash', { shiftKey: true }), ctx())).toEqual({
      kind: 'help',
    });
    expect(shortcutAction(key('KeyG'), ctx())).toEqual({ kind: 'arm' });
    expect(shortcutAction(key('KeyW'), ctx({ pendingG: 500 }))).toEqual({
      kind: 'go',
      href: '/plans/workout',
    });
    expect(
      shortcutAction(key('KeyW'), ctx({ pendingG: 1000 - SEQUENCE_MS - 1 })),
    ).toEqual({ kind: 'none' });
    expect(shortcutAction(key('KeyW'), ctx())).toEqual({ kind: 'none' });
  });

  it('stays silent while typing, composing, with modifiers, under a modal, or when turned off', () => {
    const g = key('KeyG');
    expect(shortcutAction(g, ctx({ typing: true })).kind).toBe('none');
    expect(shortcutAction(key('KeyG', { isComposing: true }), ctx()).kind).toBe(
      'none',
    );
    expect(shortcutAction(key('KeyG', { ctrlKey: true }), ctx()).kind).toBe(
      'none',
    );
    expect(
      shortcutAction(key('Slash', { shiftKey: true, metaKey: true }), ctx())
        .kind,
    ).toBe('none');
    expect(shortcutAction(g, ctx({ modalOpen: true })).kind).toBe('none');
    expect(shortcutAction(g, ctx({ enabled: false })).kind).toBe('none');
  });
});
