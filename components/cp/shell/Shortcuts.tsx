'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { X } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  GO_TARGETS,
  isTypingTarget,
  shortcutAction,
  SHORTCUTS_EVENT,
  SHORTCUTS_KEY,
} from '../../../lib/client-portal/shortcuts';
import styles from './Shortcuts.module.css';

const TOGGLE_EVENT = 'cp:shortcuts-toggle';

function subscribeEnabled(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(TOGGLE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(TOGGLE_EVENT, onChange);
  };
}

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(SHORTCUTS_KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * P8-3 — global client shortcuts (navigation only) and their reference
 * panel. `?` opens the panel; `G` then a letter moves between destinations.
 * Silent while typing, composing (IME), with modifiers, or under another
 * modal. Single-key shortcuts can be switched off in the panel (WCAG 2.1.4).
 * Also opened from the account menu and Settings via `cp:shortcuts`.
 */
export function Shortcuts({ locale }: { locale: Locale }) {
  const t = cpCopy(locale);
  const router = useContext(AppRouterContext);
  const [open, setOpen] = useState(false);
  const enabled = useSyncExternalStore(
    subscribeEnabled,
    readEnabled,
    () => true,
  );
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const pendingG = useRef<number | null>(null);

  // Portal inside the CP root (tokens, locale font), resolved when opening.
  const show = useEffectEvent(() => {
    setContainer(anchor.current?.closest<HTMLElement>('[data-cp]') ?? null);
    setOpen(true);
  });

  useEffect(() => {
    const onOpen = () => show();
    const onKey = (event: KeyboardEvent) => {
      const action = shortcutAction(event, {
        enabled,
        typing: isTypingTarget(document.activeElement),
        modalOpen:
          open || document.querySelector('[aria-modal="true"]') !== null,
        pendingG: pendingG.current,
        now: event.timeStamp,
      });
      if (action.kind === 'none') {
        if (event.code !== 'KeyG') pendingG.current = null;
        return;
      }
      event.preventDefault();
      if (action.kind === 'arm') pendingG.current = event.timeStamp;
      else {
        pendingG.current = null;
        if (action.kind === 'help') show();
        else if (router) router.push(action.href);
        else window.location.assign(action.href);
      }
    };
    window.addEventListener(SHORTCUTS_EVENT, onOpen);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(SHORTCUTS_EVENT, onOpen);
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled, open, router]);

  const toggle = () => {
    const next = !enabled;
    try {
      window.localStorage.setItem(SHORTCUTS_KEY, next ? 'on' : 'off');
    } catch {
      /* not remembered on this device */
    }
    window.dispatchEvent(new Event(TOGGLE_EVENT));
  };

  return (
    <>
      <span ref={anchor} hidden />
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal container={container}>
          <Dialog.Overlay className={styles.overlay} />
          <Dialog.Content className={styles.panel} aria-describedby={undefined}>
            <div className={styles.head}>
              <Dialog.Title className={styles.title}>
                {t('shortcuts.title')}
              </Dialog.Title>
              <Dialog.Close
                className={`${styles.close} cp-press`}
                aria-label={t('common.close')}
              >
                <X size={18} aria-hidden />
              </Dialog.Close>
            </div>
            <p className={styles.lede}>{t('shortcuts.lede')}</p>
            <dl className={styles.list} data-off={enabled ? undefined : ''}>
              {GO_TARGETS.map((target) => (
                <div key={target.code} className={styles.row}>
                  <dt>
                    {t('shortcuts.go')} {t(target.label)}
                  </dt>
                  <dd className={styles.keys}>
                    <kbd>G</kbd>
                    <span className={styles.then}>{t('shortcuts.then')}</span>
                    <kbd>{target.key}</kbd>
                  </dd>
                </div>
              ))}
              <div className={styles.row}>
                <dt>{t('shortcuts.help')}</dt>
                <dd className={styles.keys}>
                  <kbd>?</kbd>
                </dd>
              </div>
            </dl>
            <div className={`${styles.row} ${styles.always}`}>
              <span>{t('shortcuts.close')}</span>
              <span className={styles.keys}>
                <kbd>Esc</kbd>
              </span>
            </div>
            <div className={styles.toggleRow}>
              <div>
                <p className={styles.toggleTitle} id="cp-shortcuts-toggle">
                  {t('shortcuts.toggle')}
                </p>
                <p className={styles.toggleHint}>{t('shortcuts.toggleHint')}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-labelledby="cp-shortcuts-toggle"
                className={styles.switch}
                onClick={toggle}
              >
                <span className={styles.knob} aria-hidden />
                <span className={styles.switchText}>
                  {enabled ? t('shortcuts.on') : t('shortcuts.off')}
                </span>
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
