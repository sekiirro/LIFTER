'use client';

import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import AppSidebar from '../vendor/animate-ui__base-ui-sidebar/upstream/demo';

export function AnimateSidebarUpstreamDemo() {
  const { locale } = useLocaleMessages();
  const direction = locale === 'ar' ? 'rtl' : 'ltr';
  return (
    <div
      dir={direction}
      style={
        {
          '--sidebar': 'var(--card)',
          '--sidebar-foreground': 'var(--foreground)',
          '--sidebar-accent': 'var(--muted)',
          '--sidebar-accent-foreground': 'var(--foreground)',
          '--sidebar-border': 'var(--border)',
          '--sidebar-ring': 'var(--ring)',
          '--sidebar-primary': 'var(--primary)',
          '--sidebar-primary-foreground': 'var(--primary-foreground)',
          minHeight: '100dvh',
          background: 'var(--background)',
        } as React.CSSProperties
      }
    >
      <AppSidebar
        side={direction === 'rtl' ? 'right' : 'left'}
        dir={direction}
      />
    </div>
  );
}
