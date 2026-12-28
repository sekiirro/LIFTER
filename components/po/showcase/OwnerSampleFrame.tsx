'use client';

/*
 * The Workspace Owner's sample pages inside the shell a Workspace Owner really sees: same sidebar, same top bar, same
 * phone tabs. Only the parts that read or write are left out (search, notices, releases), so nothing here calls the
 * server.
 */
import { ChartNoAxesColumn, Ellipsis, Users, Zap } from 'lucide-react';
import {
  NavigationPromisesContext,
  PathnameContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { usePathname } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';
import type { ThemePreference } from '../../../lib/design/preferences';
import { SidebarInset, SidebarProvider } from '../../animate-ui/sidebar';
import { useShellCopy } from '../../shell/wo/hooks';
import { LiquidNavbar, NimbusIcons } from '../../shell/wo/MobileTabBar';
import { TopBar } from '../../shell/wo/TopBar';
import { WoSidebar } from '../../shell/wo/WoSidebar';
import '../../shell/wo/wo-shell.css';
import { TOUR_WORKSPACE_ID } from './portal-tour-fixtures';

const BASE = '/showcase/wo';
const nothing = () => {};

/** The shell reads the address itself, to light the page it is on: here it is told the real one. */
function At({ path, children }: { path: string; children: ReactNode }) {
  return (
    <NavigationPromisesContext.Provider value={null}>
      <PathnameContext.Provider value={path}>
        {children}
      </PathnameContext.Provider>
    </NavigationPromisesContext.Provider>
  );
}

export function OwnerSampleFrame({
  theme,
  children,
}: {
  theme: ThemePreference;
  children: ReactNode;
}) {
  const { m, s, dir, locale } = useShellCopy();
  const here = usePathname() ?? BASE;
  const real = here.replace(BASE, '') || '/';
  const workspaces = useMemo(
    () => [
      {
        id: TOUR_WORKSPACE_ID,
        label: locale === 'ar' ? 'استوديو تجريبي' : 'Demo Studio',
      },
    ],
    [locale],
  );
  return (
    <SidebarProvider defaultOpen>
      <div
        className="flex min-h-svh w-full min-w-0 max-w-full flex-1 items-stretch overflow-x-clip"
        data-owner-shell
        dir={dir}
      >
        <At path={real}>
          <WoSidebar
            profile={{
              userId: 'showcase-owner',
              name: locale === 'ar' ? 'مريم سامي' : 'Mariam Samy',
              role: m['wo.owner'],
              email: 'owner@example.test',
            }}
            workspace={workspaces[0]}
            workspaces={workspaces}
            onWorkspaceSelect={nothing}
            onOpenSearch={nothing}
            prefetch={false}
          />
        </At>
        <SidebarInset
          as="div"
          className="min-w-0 max-w-full flex-1 overflow-x-clip max-md:pb-[calc(88px+env(safe-area-inset-bottom))]"
        >
          <At path={real}>
            <TopBar theme={theme} onOpenSearch={nothing} />
          </At>
          <div data-shell-page-content className="relative min-w-0 flex-1">
            {children}
          </div>
        </SidebarInset>
        <div className="wo-mobile-tabs">
          <LiquidNavbar
            className="wo-mobile-nav"
            label={s.mobileNavigation}
            tone={theme === 'dark' ? 'dark' : 'light'}
            active={['/', '-', '/clients', '/payments', '-'].indexOf(
              real === '/reports' ? '/payments' : real,
            )}
            items={[
              {
                label: m['wo.home'],
                href: BASE,
                icon: NimbusIcons.home,
                fx: 'glow',
                tour: 'wo-nav-home',
              },
              {
                label: m['wo.priority'],
                icon: <Zap size={18} aria-hidden />,
                fx: 'pop',
                tour: 'wo-nav-priority',
                onPress: nothing,
              },
              {
                label: m['wo.clients'],
                href: `${BASE}/clients`,
                icon: <Users size={18} aria-hidden />,
                fx: 'wave',
                tour: 'wo-nav-clients',
              },
              {
                label: m['wo.revenue'],
                href: `${BASE}/payments`,
                icon: <ChartNoAxesColumn size={18} aria-hidden />,
                fx: 'spin',
                tour: 'wo-nav-revenue',
              },
              {
                label: m['wo.more'],
                icon: <Ellipsis size={20} aria-hidden />,
                fx: 'drop',
                onPress: nothing,
              },
            ]}
          />
        </div>
      </div>
    </SidebarProvider>
  );
}
