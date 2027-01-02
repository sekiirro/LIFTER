'use client';

import Link from 'next/link';
import { Dumbbell, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Icon } from '../icons/Icon';
import { GlassSurface } from '../ui/glass/GlassSurface';
import { SignOutForm } from '../auth/SignOutForm';
import type { ShellNavigationProps } from './AppShell';
import { AccessibleTooltip } from './AccessibleTooltip';
import { useSidebarCollapsed } from './useSidebarCollapsed';
import styles from './NavRail.module.css';

export function NavRail({
  items,
  activeKey,
  hrefFor = (key) => `#${key}`,
  messages,
  className,
  fallback = 'auto',
}: ShellNavigationProps) {
  const [collapsed, toggle] = useSidebarCollapsed();

  return (
    <GlassSurface
      variant="regular"
      fallback={fallback}
      data-testid="nav-rail"
      data-screen-only=""
      data-collapsed={collapsed}
      className={['ui-glass', styles.rail, className].filter(Boolean).join(' ')}
    >
      <div className={styles.brandRow}>
        <Link
          prefetch={false}
          href={hrefFor('home' as (typeof items)[number]['key'])}
          className={styles.brand}
          aria-label="LIFTER"
        >
          <span className={styles.logoTile} aria-hidden>
            <Dumbbell size={17} />
          </span>
          <span className={styles.brandName} lang="en">
            LIFTER
          </span>
        </Link>
        <button
          type="button"
          className={styles.collapse}
          onClick={toggle}
          aria-label={
            collapsed
              ? messages['wo.expandSidebar']
              : messages['wo.collapseSidebar']
          }
          aria-expanded={!collapsed}
          title={
            collapsed
              ? messages['wo.expandSidebar']
              : messages['wo.collapseSidebar']
          }
        >
          {collapsed ? (
            <PanelLeftOpen size={17} aria-hidden />
          ) : (
            <PanelLeftClose size={17} aria-hidden />
          )}
        </button>
      </div>
      <nav
        role="navigation"
        className={styles.links}
        aria-label={messages['nav.label']}
        data-nav-scroll=""
      >
        {items
          .filter((item) => item.key !== 'more')
          .map((item) => (
            <AccessibleTooltip
              key={item.key}
              label={messages[item.labelKey]}
              tooltipTestId={`tooltip-${item.key}`}
              portalToBody
            >
              <Link
                prefetch={false}
                href={hrefFor(item.key)}
                className={styles.link}
                aria-label={messages[item.labelKey]}
                aria-current={activeKey === item.key ? 'page' : undefined}
                data-nav-key={item.key}
                data-active={activeKey === item.key || undefined}
              >
                <Icon name={item.icon} />
                <span>{messages[item.labelKey]}</span>
                {activeKey === item.key && (
                  <i className={styles.activeDot} aria-hidden />
                )}
              </Link>
            </AccessibleTooltip>
          ))}
      </nav>
      <footer className={styles.footer}>
        <SignOutForm
          label={messages['auth.signOut']}
          failureLabel={messages['states.error.description']}
          pendingLabel={messages['button.loading']}
          iconOnly={collapsed}
        />
      </footer>
    </GlassSurface>
  );
}
