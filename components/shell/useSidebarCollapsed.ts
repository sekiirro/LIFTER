'use client';

import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'lifter.shell.sidebar-collapsed';
const CHANGE_EVENT = 'lifter-sidebar-collapsed-change';

export function readSidebarCollapsed(storage: Pick<Storage, 'getItem'>) {
  return storage.getItem(STORAGE_KEY) === 'true';
}

export function writeSidebarCollapsed(
  storage: Pick<Storage, 'setItem'>,
  collapsed: boolean,
) {
  storage.setItem(STORAGE_KEY, String(collapsed));
}

function getSnapshot() {
  return document.documentElement.dataset.sidebarCollapsed === 'true';
}

function applySidebarCollapsed(collapsed: boolean) {
  if (collapsed) {
    document.documentElement.dataset.sidebarCollapsed = 'true';
  } else {
    delete document.documentElement.dataset.sidebarCollapsed;
  }
}

function subscribe(onChange: () => void) {
  function syncStorage(event: StorageEvent) {
    if (event.storageArea !== window.localStorage) return;
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    applySidebarCollapsed(readSidebarCollapsed(window.localStorage));
    onChange();
  }

  window.addEventListener('storage', syncStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', syncStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function useSidebarCollapsed() {
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, () => false);

  function toggle() {
    const nextCollapsed = !getSnapshot();
    try {
      writeSidebarCollapsed(window.localStorage, nextCollapsed);
    } catch {
      // The control remains usable when browser storage is unavailable.
    }
    applySidebarCollapsed(nextCollapsed);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return [collapsed, toggle] as const;
}
