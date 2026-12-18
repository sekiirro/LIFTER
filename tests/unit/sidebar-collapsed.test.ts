// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  readSidebarCollapsed,
  writeSidebarCollapsed,
} from '../../components/shell/useSidebarCollapsed';

describe('sidebar collapse preference', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists the collapsed state for a fresh page load', () => {
    writeSidebarCollapsed(localStorage, true);

    // A reload creates a fresh hook/store snapshot over the same browser storage.
    expect(readSidebarCollapsed(localStorage)).toBe(true);
  });

  it('persists the expanded state when the user expands the sidebar', () => {
    writeSidebarCollapsed(localStorage, true);
    writeSidebarCollapsed(localStorage, false);

    expect(readSidebarCollapsed(localStorage)).toBe(false);
  });
});
