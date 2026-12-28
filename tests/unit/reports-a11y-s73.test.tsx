import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ExportStatusPanel } from '../../app/(app)/reports/ExportSection';
import { StaffNotifications } from '../../components/shell/StaffNotifications';
import type { UnifiedStaffNotification } from '../../app/(app)/notifications/actions';
import { getMessages } from '../../lib/i18n';

describe('S73 Reports and Accessibility Unit Tests', () => {
  describe('S73-UIQA-F16: Focus-visible ring on the export download action', () => {
    it('renders the ready download as a ds button and the global :focus-visible rule draws a 2px ring with offset', () => {
      const html = renderToStaticMarkup(
        createElement(ExportStatusPanel, {
          status: 'ready',
          jobId: 'job-1',
          messages: getMessages('en'),
          onRetry: () => undefined,
        }),
      );
      expect(html).toMatch(
        /<a[^>]*class="[^"]*ds-press[^"]*"[^>]*data-testid="export-download"/,
      );
      expect(html).not.toMatch(/outline-none|focus:outline-none/);
      const css = readFileSync(
        join(__dirname, '../../app/globals.css'),
        'utf8',
      );
      expect(css).toMatch(
        /:focus-visible\s*\{[^}]*outline:\s*var\(--focus-width\) solid var\(--ring\);[^}]*outline-offset:\s*var\(--focus-offset\);[^}]*\}/s,
      );
    });
  });

  describe('S73-UIQA-F19: Logical spacing only in the reports surface', () => {
    it('uses no physical left/right margin, padding, position or text-align utilities (RTL-safe)', () => {
      for (const file of [
        'reports/ExportSection.tsx',
        '(gated)/(finance)/reports/page.tsx',
      ]) {
        const src = readFileSync(
          join(__dirname, '../../app/(app)', file),
          'utf8',
        );
        expect(src).not.toMatch(/\b(?:ml|mr|pl|pr|left|right)-(?:\d|\[)/);
        expect(src).not.toMatch(/text-(?:left|right)\b/);
      }
    });
  });

  describe('S73-386-REJ: StaffNotifications Handle Rejections Without Unhandled Rejection', () => {
    let dom: JSDOM;
    let host: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
      dom = new JSDOM(
        '<!DOCTYPE html><html><body><div id="root"></div></body></html>',
        { url: 'http://localhost' },
      );
      vi.stubGlobal('window', dom.window);
      vi.stubGlobal('document', dom.window.document);
      vi.stubGlobal('navigator', dom.window.navigator);
      vi.stubGlobal('KeyboardEvent', dom.window.KeyboardEvent);
      vi.stubGlobal('MouseEvent', dom.window.MouseEvent);
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
      host = dom.window.document.getElementById('root') as HTMLDivElement;
      root = createRoot(host);
    });

    afterEach(async () => {
      if (root)
        await act(async () => {
          root.unmount();
        });
      dom?.window?.close();
      vi.unstubAllGlobals();
    });

    it('catches markRead and dismiss failures, preventing unhandled rejections while reloading', async () => {
      const notice: UnifiedStaffNotification = {
        type: 'staff_notice',
        id: 'notice-fail',
        kind: 'subscription_expiring_t3',
        workspaceId: '00000000-0000-0000-0000-000000000001',
        sourceKey: 'sub-fail',
        createdAt: '2026-11-27T10:00:00Z',
        readAt: null,
        clientName: 'Client Fail',
        expiryDate: '2026-11-30T10:00:00Z',
      };
      const onFetch = vi.fn(async () => ({
        status: 'ok' as const,
        notifications: [notice],
      }));
      const onMarkRead = vi.fn(async () => {
        throw new Error('DB error');
      });
      const onDismiss = vi.fn(async () => {
        throw new Error('Timeout error');
      });
      const unhandled = vi.fn();
      dom.window.addEventListener('unhandledrejection', unhandled);

      await act(async () => {
        root.render(
          <StaffNotifications
            messages={getMessages('en')}
            initialOpen
            initialNotifications={[notice]}
            onFetch={onFetch}
            onMarkRead={onMarkRead}
            onDismiss={onDismiss}
          />,
        );
      });

      const markBtn = host.querySelector<HTMLButtonElement>(
        '[data-testid="mark-read-notice-fail"]',
      );
      const dismissBtn = host.querySelector<HTMLButtonElement>(
        '[data-testid="dismiss-notice-fail"]',
      );
      expect(markBtn).not.toBeNull();
      expect(dismissBtn).not.toBeNull();

      await act(async () => {
        markBtn!.click();
      });
      await act(async () => {
        dismissBtn!.click();
      });

      expect(unhandled).not.toHaveBeenCalled();
      expect(onFetch).toHaveBeenCalled();
    });
  });
});
