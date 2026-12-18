/*
 * Pages a tour can visit, per portal (P10-4). `path` is the real app route the runtime uses;
 * `preview` is the synthetic showcase page the studio loads for picking and previewing
 * (never real client data).
 */
import type { Bilingual, Portal } from './releases';

export type TourPage = {
  portal: Portal;
  path: string;
  preview: string | null;
  name: Bilingual;
};

export const TOUR_PAGES: readonly TourPage[] = [
  {
    portal: 'trainer',
    path: '/',
    preview: '/showcase/trainer',
    name: { en: 'Today', ar: 'النهارده' },
  },
  {
    portal: 'trainer',
    path: '/priority',
    preview: '/showcase/trainer/priorities',
    name: { en: 'Priorities', ar: 'الأولويات' },
  },
  {
    portal: 'trainer',
    path: '/trainer-check-ins',
    preview: '/showcase/trainer/checkins',
    name: { en: 'Check-ins', ar: 'المتابعات' },
  },
  {
    portal: 'trainer',
    path: '/requests',
    preview: '/showcase/trainer/requests',
    name: { en: 'Requests', ar: 'الطلبات' },
  },
  {
    portal: 'trainer',
    path: '/clients',
    preview: '/showcase/trainer/clients',
    name: { en: 'Clients', ar: 'العملاء' },
  },
  {
    portal: 'trainer',
    path: '/me',
    preview: '/showcase/trainer/myWork',
    name: { en: 'My work', ar: 'شغلي' },
  },
  {
    portal: 'client',
    path: '/home',
    preview: '/showcase/client/home',
    name: { en: 'Today', ar: 'النهارده' },
  },
  {
    portal: 'client',
    path: '/plans/workout',
    preview: '/showcase/client/workout',
    name: { en: 'Workout', ar: 'التمرين' },
  },
  {
    portal: 'client',
    path: '/plans/nutrition',
    preview: '/showcase/client/nutrition',
    name: { en: 'Nutrition', ar: 'الأكل' },
  },
  {
    portal: 'client',
    path: '/progress',
    preview: '/showcase/client/progress',
    name: { en: 'Progress', ar: 'التقدّم' },
  },
  {
    portal: 'client',
    path: '/account/settings',
    preview: '/showcase/client/settings',
    name: { en: 'Settings', ar: 'الإعدادات' },
  },
  {
    portal: 'workspace_owner',
    path: '/',
    preview: '/showcase/wo',
    name: { en: 'Home', ar: 'الرئيسية' },
  },
  {
    portal: 'workspace_owner',
    path: '/clients',
    preview: '/showcase/wo/clients',
    name: { en: 'Clients', ar: 'العملاء' },
  },
  {
    portal: 'workspace_owner',
    path: '/payments',
    preview: '/showcase/wo/payments',
    name: { en: 'Payments', ar: 'المدفوعات' },
  },
  {
    portal: 'workspace_owner',
    path: '/reports',
    preview: '/showcase/wo/reports',
    name: { en: 'Reports', ar: 'التقارير' },
  },
  {
    portal: 'sales',
    path: '/',
    preview: '/showcase/sales',
    name: { en: 'Home', ar: 'الرئيسية' },
  },
  {
    portal: 'sales',
    path: '/registration-links',
    preview: '/showcase/sales/registration-links',
    name: { en: 'Registration links', ar: 'لينكات التسجيل' },
  },
];

/** Stable tour targets, keyed by portal + real route. */
export const TOUR_ANCHORS: Readonly<Record<string, readonly string[]>> = {
  'trainer:/': ['tp-title', 'tp-today-queue', 'tp-today-rail'],
  'trainer:/priority': ['tp-title', 'tp-priority-list', 'tp-priority-filter'],
  'trainer:/trainer-check-ins': [
    'tp-title',
    'tp-checkins-list',
    'tp-checkins-filter',
  ],
  'trainer:/requests': ['tp-title', 'tp-requests-list', 'tp-requests-filter'],
  'trainer:/clients': [
    'wo-clients-title',
    'wo-clients-table',
    'wo-clients-search',
  ],
  'trainer:/me': ['tp-title', 'tp-my-workload', 'tp-my-pay'],
  'client:/home': ['tab-home', 'bell', 'account'],
  'client:/plans/workout': ['tab-workout', 'bell', 'account'],
  'client:/plans/nutrition': ['tab-nutrition', 'bell', 'account'],
  'client:/progress': ['tab-progress', 'bell', 'account'],
  'client:/account/settings': ['tab-account', 'bell', 'account'],
  'workspace_owner:/': [
    'wo-home-title',
    'wo-home-insights',
    'wo-home-payments',
  ],
  'workspace_owner:/clients': [
    'wo-clients-title',
    'wo-clients-table',
    'wo-clients-search',
  ],
  'workspace_owner:/payments': [
    'wo-payments-title',
    'wo-payments-ledger',
    'wo-payments-filter',
  ],
  'workspace_owner:/reports': [
    'wo-reports-title',
    'wo-reports-tabs',
    'wo-reports-table',
  ],
  'sales:/': ['sales-home-title', 'sales-home-links', 'sales-home-payments'],
  'sales:/registration-links': [
    'sales-links-title',
    'sales-links-list',
    'sales-links-filter',
  ],
};

export const pagesFor = (portal: Portal) =>
  TOUR_PAGES.filter((p) => p.portal === portal);

export function pageFor(portal: Portal, path: string): TourPage | null {
  return TOUR_PAGES.find((p) => p.portal === portal && p.path === path) ?? null;
}

/** The real path a preview URL stands for (the picker reports preview URLs). */
export function realPathFor(
  portal: Portal,
  previewPath: string,
): string | null {
  const clean = (previewPath.split(/[?#]/)[0] ?? '').replace(/\/+$/, '') || '/';
  return (
    TOUR_PAGES.find((p) => p.portal === portal && p.preview === clean)?.path ??
    null
  );
}
