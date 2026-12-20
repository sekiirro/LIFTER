/**
 * Platform Owner Portal navigation (D-PO-IA-1). Platform-first groups; workspace-only pages carry the
 * selected workspace scope (D-PO-IA-2). Showcase mirrors destinations under /showcase/platform/<key>.
 */
import type { PoCopy } from './copy';

export type PoDestination =
  | 'overview'
  | 'priorities'
  | 'workspaces'
  | 'people'
  | 'clients'
  | 'approvals'
  | 'registrationLinks'
  | 'finance'
  | 'payments'
  | 'packages'
  | 'reports'
  | 'payroll'
  | 'themes'
  | 'releases'
  | 'tours'
  | 'forms'
  | 'exerciseLibrary'
  | 'workoutTemplates'
  | 'foodLibrary'
  | 'nutritionTemplates'
  | 'leaderboard';

export type PoGroup = {
  id: 'overview' | 'business' | 'money' | 'experience' | 'library';
  label: keyof PoCopy;
  items: PoDestination[];
};

export const PO_GROUPS: readonly PoGroup[] = [
  { id: 'overview', label: 'groupOverview', items: ['overview', 'priorities'] },
  {
    id: 'business',
    label: 'groupBusiness',
    items: [
      'workspaces',
      'people',
      'clients',
      'approvals',
      'registrationLinks',
    ],
  },
  {
    id: 'money',
    label: 'groupMoney',
    items: ['finance', 'payments', 'packages', 'reports', 'payroll'],
  },
  {
    id: 'experience',
    label: 'groupExperience',
    items: ['themes', 'releases', 'tours'],
  },
  {
    id: 'library',
    label: 'groupLibrary',
    items: [
      'forms',
      'exerciseLibrary',
      'workoutTemplates',
      'foodLibrary',
      'nutritionTemplates',
      'leaderboard',
    ],
  },
];

/** Mobile tab bar (D-PO-IA-4); the rest lives in the More sheet. */
export const PO_TABS: readonly PoDestination[] = [
  'overview',
  'workspaces',
  'people',
  'finance',
];

type Target = { path: string; query?: string; scoped: boolean };

const PATHS: Record<PoDestination, Target> = {
  overview: { path: '/', scoped: false },
  priorities: { path: '/priority', scoped: true },
  workspaces: { path: '/workspaces', scoped: false },
  people: { path: '/team', scoped: false },
  clients: { path: '/clients', scoped: false },
  approvals: { path: '/registration-approvals', scoped: true },
  registrationLinks: { path: '/registration-links', scoped: true },
  finance: { path: '/revenue', scoped: true },
  payments: { path: '/payments', scoped: true },
  packages: { path: '/packages', scoped: true },
  reports: { path: '/reports', scoped: false },
  payroll: { path: '/payroll', scoped: false },
  themes: { path: '/studio/themes', scoped: true },
  releases: { path: '/studio/releases', scoped: false },
  tours: { path: '/studio/tours', scoped: false },
  forms: { path: '/forms', scoped: true },
  exerciseLibrary: { path: '/exercise-library', scoped: true },
  workoutTemplates: { path: '/workout-templates', scoped: true },
  foodLibrary: { path: '/food-library', scoped: true },
  nutritionTemplates: { path: '/nutrition-templates', scoped: true },
  leaderboard: { path: '/workspace-leaderboard', scoped: true },
};

export function isScopedDestination(key: PoDestination): boolean {
  return PATHS[key].scoped;
}

export function poHref(
  key: PoDestination,
  workspaceId: string | undefined,
  preview = false,
): string {
  const target = PATHS[key];
  const params = new URLSearchParams(target.query ?? '');
  if (workspaceId) params.set('workspace', workspaceId);
  const qs = params.toString();
  const base = preview
    ? `/showcase/platform/${key === 'overview' ? '' : key}`.replace(/\/$/, '')
    : target.path;
  return qs ? `${base}?${qs}` : base;
}

const ALIASES: { prefix: string; to: PoDestination }[] = [
  { prefix: '/workforce', to: 'people' },
  { prefix: '/trainer-check-ins', to: 'people' },
  { prefix: '/me', to: 'people' },
  { prefix: '/branding', to: 'themes' },
  { prefix: '/catalog-variations', to: 'exerciseLibrary' },
];

export function activePoDestination(
  pathname: string,
): PoDestination | undefined {
  const path = pathname.replace(/^\/showcase\/platform/, '') || '/';
  if (path === '/') return 'overview';
  if (pathname.startsWith('/showcase/platform/')) {
    const key = path.split('/')[1] as PoDestination;
    if (key in PATHS) return key;
  }
  const alias = ALIASES.find(
    (entry) => path === entry.prefix || path.startsWith(entry.prefix + '/'),
  );
  if (alias) return alias.to;
  return (Object.keys(PATHS) as PoDestination[]).find((key) => {
    const target = PATHS[key].path;
    return target !== '/' && (path === target || path.startsWith(target + '/'));
  });
}
