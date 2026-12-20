import type { Messages } from '../../lib/i18n';
import { roleHasCapability, type Role } from '../../lib/auth/capabilities';

type Destination = {
  href: string;
  label: keyof Messages;
  group: number;
  workspace?: boolean;
};

export const ownerDestinations = {
  home: { href: '/', label: 'wo.home', group: 0, workspace: true },
  priority: { href: '/priority', label: 'wo.priority', group: 0 },
  clients: { href: '/clients', label: 'wo.clients', group: 0, workspace: true },
  forms: { href: '/forms', label: 'wo.forms', group: 0, workspace: true },
  exercise: {
    href: '/exercise-library',
    label: 'wo.exercise',
    group: 1,
    workspace: true,
  },
  food: { href: '/food-library', label: 'wo.food', group: 1 },
  packages: { href: '/packages', label: 'wo.packages', group: 1 },
  revenue: { href: '/revenue', label: 'wo.revenue', group: 2 },
  team: { href: '/team', label: 'wo.team', group: 2 },
  leaderboard: {
    href: '/workspace-leaderboard',
    label: 'wo.leaderboard',
    group: 2,
    workspace: true,
  },
  settings: { href: '/settings', label: 'wo.settings', group: 3 },
} satisfies Record<string, Destination>;

export type OwnerDestination = keyof typeof ownerDestinations;

export function activeOwnerDestination(
  path: string,
): OwnerDestination | undefined {
  if (path === '/registration-links' || path.startsWith('/registration-links/'))
    return 'clients';
  if (
    path === '/registration-approvals' ||
    path.startsWith('/registration-approvals/')
  )
    return 'clients';
  if (
    path === '/reports' ||
    path === '/payments' ||
    path.startsWith('/payments/')
  )
    return 'revenue';
  if (
    path === '/workforce/check-ins' ||
    path.startsWith('/workforce/check-ins/') ||
    path === '/trainer-check-ins' ||
    path.startsWith('/trainer-check-ins/')
  )
    return 'team';
  if (
    path === '/workout-templates' ||
    path.startsWith('/workout-templates/')
  )
    return 'exercise';
  return (Object.keys(ownerDestinations) as OwnerDestination[]).find((key) => {
    const { href } = ownerDestinations[key];
    return path === href || (href !== '/' && path.startsWith(href + '/'));
  });
}

export function ownerHref(key: OwnerDestination, workspace?: string) {
  const destination: Destination = ownerDestinations[key];
  return workspace
    ? `${destination.href}?workspace=${encodeURIComponent(workspace)}`
    : destination.href;
}

export type OwnerSidebarLink = {
  id: string;
  label: keyof Messages;
  href?: string;
  activePath?: string;
  /** Extra path that also marks this link active (same page, second route). */
  activeAlias?: string;
  activeTab?: string;
  groupLabel?: 'exercise' | 'food';
  children?: readonly OwnerSidebarLink[];
};

export type OwnerSidebarGroup = {
  id: string;
  label: string;
  links: readonly OwnerSidebarLink[];
};

function withWorkspace(href: string, workspaceId?: string) {
  if (!workspaceId) return href;
  const [path, query = ''] = href.split('?');
  const params = new URLSearchParams(query);
  params.set('workspace', workspaceId);
  return `${path}?${params.toString()}`;
}

export function ownerSidebarGroups(
  role: Role,
  workspaceId?: string,
): OwnerSidebarGroup[] {
  const link = (
    id: string,
    label: keyof Messages,
    href: string,
    activePath: string,
    activeTab?: string,
    activeAlias?: string,
  ): OwnerSidebarLink => ({
    id,
    label,
    href: withWorkspace(href, workspaceId),
    activePath,
    ...(activeTab ? { activeTab } : {}),
    ...(activeAlias ? { activeAlias } : {}),
  });
  const exerciseLinks = [
    link(
      'exercise-library',
      'wo.exercise',
      '/exercise-library',
      '/exercise-library',
    ),
    link(
      'workout-templates',
      'staff.clientDetails.workoutTemplates',
      '/exercise-library?tab=templates',
      '/exercise-library',
      'templates',
      '/workout-templates',
    ),
  ];
  const foodLinks = [
    link('food-library', 'wo.food', '/food-library', '/food-library'),
    link(
      'nutrition-templates',
      'nutritionTemplates.title',
      '/nutrition-templates',
      '/nutrition-templates',
    ),
  ];
  const revenueLinks = [
    link('revenue', 'wo.revenueSummary', '/revenue', '/revenue'),
    link(
      'payments',
      'registrationApproval.dashboardPayments',
      '/payments',
      '/payments',
    ),
    link('reports', 'reports.title', '/reports', '/reports'),
  ];
  return [
    {
      id: 'workspace',
      label: 'overview',
      links: [
        link('home', 'wo.home', '/', '/'),
        link('priority', 'wo.priority', '/priority', '/priority'),
        ...(role === 'platform_owner'
          ? [
              {
                id: 'workspaces',
                label: 'workspaces.title' as const,
                href: '/workspaces',
                activePath: '/workspaces',
              },
            ]
          : []),
      ],
    },
    {
      id: 'clients',
      label: 'clients',
      links: [
        link('clients', 'wo.clients', '/clients', '/clients'),
        ...(role === 'workspace_owner' || role === 'platform_owner'
          ? [
              link(
                'needs-approval',
                'wo.needsApproval',
                '/registration-approvals',
                '/registration-approvals',
              ),
            ]
          : []),
        ...(roleHasCapability(role, 'generate_registration_link')
          ? [
              link(
                'registration-links',
                'registration.title',
                '/registration-links',
                '/registration-links',
              ),
            ]
          : []),
        link('forms', 'wo.forms', '/forms', '/forms'),
      ],
    },
    {
      id: 'libraries',
      label: 'libraries',
      links: [
        {
          id: 'exercise-group',
          label: 'wo.exercise',
          groupLabel: 'exercise',
          children: exerciseLinks,
        },
        {
          id: 'food-group',
          label: 'wo.food',
          groupLabel: 'food',
          children: foodLinks,
        },
      ],
    },
    {
      id: 'business',
      label: 'business',
      links: [
        link('packages', 'wo.packages', '/packages', '/packages'),
        {
          id: 'revenue-group',
          label: 'wo.revenue',
          children: revenueLinks,
        },
      ],
    },
    {
      id: 'team',
      label: 'team',
      links: [
        {
          id: 'team-group',
          label: 'wo.team',
          children: [
            link('team', 'wo.teamOverview', '/team', '/team'),
            link(
              'check-ins',
              'wo.checkIns',
              '/trainer-check-ins',
              '/trainer-check-ins',
              undefined,
              '/workforce/check-ins',
            ),
          ],
        },
        link(
          'leaderboard',
          'wo.leaderboard',
          '/workspace-leaderboard',
          '/workspace-leaderboard',
        ),
      ],
    },
  ];
}

export function activeOwnerSidebarLink(
  link: OwnerSidebarLink,
  pathname: string,
  tab: string | null,
): boolean {
  if (link.children)
    return link.children.some((child) =>
      activeOwnerSidebarLink(child, pathname, tab),
    );
  if (!link.activePath) return false;
  const matches = (base: string) =>
    pathname === base || pathname.startsWith(`${base}/`);
  const onAlias = Boolean(link.activeAlias && matches(link.activeAlias));
  if (!matches(link.activePath) && !onAlias) return false;
  if (link.activeTab) return onAlias || tab === link.activeTab;
  if (link.id === 'exercise-library' || link.id === 'food-library')
    return tab !== 'templates';
  return true;
}

export function isOwnerSidebarGroupActive(
  links: readonly OwnerSidebarLink[],
  pathname: string,
): boolean {
  return links.some(
    (link) =>
      (link.activePath !== undefined &&
        (pathname === link.activePath ||
          (link.activePath !== '/' &&
            pathname.startsWith(`${link.activePath}/`)))) ||
      (link.activeAlias !== undefined &&
        (pathname === link.activeAlias ||
          pathname.startsWith(`${link.activeAlias}/`))) ||
      (link.children
        ? isOwnerSidebarGroupActive(link.children, pathname)
        : false),
  );
}

export function flattenOwnerSidebarLinks(
  links: readonly OwnerSidebarLink[],
): OwnerSidebarLink[] {
  return links.flatMap((link) =>
    link.children
      ? flattenOwnerSidebarLinks(link.children)
      : link.href
        ? [link]
        : [],
  );
}
