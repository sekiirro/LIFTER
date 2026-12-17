/**
 * Trainer Portal navigation (D-TP-IA). No Registration Links (Decision B), no Payments (Decision C),
 * no approvals / revenue / payroll / staff / PO settings. Every link carries the selected workspace.
 */
import type { TpCopy } from './copy';

export type TpDestination =
  | 'today'
  | 'priorities'
  | 'checkins'
  | 'requests'
  | 'clients'
  | 'workoutTemplates'
  | 'nutritionTemplates'
  | 'exerciseLibrary'
  | 'foodLibrary'
  | 'forms'
  | 'myWork';

export type TpGroup = {
  id: 'work' | 'clients' | 'library' | 'you';
  label: keyof TpCopy;
  items: TpDestination[];
};

export const TP_GROUPS: readonly TpGroup[] = [
  {
    id: 'work',
    label: 'groupWork',
    items: ['today', 'priorities', 'checkins', 'requests'],
  },
  { id: 'clients', label: 'groupClients', items: ['clients'] },
  {
    id: 'library',
    label: 'groupLibrary',
    items: [
      'workoutTemplates',
      'nutritionTemplates',
      'exerciseLibrary',
      'foodLibrary',
      'forms',
    ],
  },
  { id: 'you', label: 'groupYou', items: ['myWork'] },
];

const PATHS: Record<TpDestination, { path: string; query?: string }> = {
  today: { path: '/' },
  priorities: { path: '/priority' },
  checkins: { path: '/trainer-check-ins' },
  requests: { path: '/requests' },
  clients: { path: '/clients' },
  workoutTemplates: { path: '/exercise-library', query: 'tab=templates' },
  nutritionTemplates: { path: '/nutrition-templates' },
  exerciseLibrary: { path: '/exercise-library' },
  foodLibrary: { path: '/food-library' },
  forms: { path: '/studio/forms' },
  myWork: { path: '/me' },
};

/** Showcase mirrors every destination under /showcase/trainer/<key>. */
export function tpHref(
  key: TpDestination,
  workspaceId: string | undefined,
  preview = false,
): string {
  const target = PATHS[key];
  const params = new URLSearchParams(target.query ?? '');
  if (workspaceId) params.set('workspace', workspaceId);
  const qs = params.toString();
  const base = preview
    ? `/showcase/trainer/${key === 'today' ? '' : key}`.replace(/\/$/, '')
    : target.path;
  return qs ? `${base}?${qs}` : base;
}

export function activeTpDestination(
  pathname: string,
  tab: string | null,
): TpDestination | undefined {
  const p = pathname.replace(/^\/showcase\/trainer/, '') || '/';
  if (p === '/' || p === '') return 'today';
  if (p.startsWith('/priority') || p.startsWith('/priorities'))
    return 'priorities';
  if (p.startsWith('/trainer-check-ins') || p.startsWith('/checkins'))
    return 'checkins';
  if (p.startsWith('/requests')) return 'requests';
  if (p.startsWith('/clients')) return 'clients';
  if (p.startsWith('/exercise-library'))
    return tab === 'templates' ? 'workoutTemplates' : 'exerciseLibrary';
  if (p.startsWith('/workoutTemplates')) return 'workoutTemplates';
  if (
    p.startsWith('/nutrition-templates') ||
    p.startsWith('/nutritionTemplates')
  )
    return 'nutritionTemplates';
  if (p.startsWith('/exerciseLibrary')) return 'exerciseLibrary';
  if (p.startsWith('/food-library') || p.startsWith('/foodLibrary'))
    return 'foodLibrary';
  if (p.startsWith('/studio/forms') || p.startsWith('/forms')) return 'forms';
  if (p.startsWith('/me') || p.startsWith('/myWork')) return 'myWork';
  return undefined;
}

export const TP_TABS: readonly TpDestination[] = [
  'today',
  'priorities',
  'clients',
  'checkins',
];

/** Client Details link (optional tab, e.g. 'subscription'). */
export function tpClientHref(
  clientId: string,
  workspaceId: string | undefined,
  preview = false,
  tab?: string,
): string {
  const params = new URLSearchParams();
  if (workspaceId) params.set('workspace', workspaceId);
  if (tab) params.set('tab', tab);
  const qs = params.toString();
  const base = `${preview ? '/showcase/trainer' : ''}/clients/${encodeURIComponent(clientId)}`;
  return qs ? `${base}?${qs}` : base;
}
