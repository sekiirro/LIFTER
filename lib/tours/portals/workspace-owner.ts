/*
 * The Workspace Owner portal: what a product tour can visit and point at. Whoever redesigns these pages keeps this file true;
 * docs/product-tours/REFRESH.md says how. The Product Tours studio itself never has to change.
 */
import { n, type PortalTours } from './types';

export const workspaceOwner: PortalTours = {
  portal: 'workspace_owner',
  name: n('Workspace owners', 'أصحاب المساحات'),
  home: 'desktop',
  pages: [
    {
      path: '/',
      preview: '/showcase/wo',
      name: n('Home', 'الرئيسية'),
      keeps: [
        'wo-home-title',
        'wo-home-payments',
        'wo-home-insights',
        'wo-home-coaches',
        'wo-home-ending',
        'wo-home-packages',
      ],
    },
    {
      path: '/clients',
      preview: '/showcase/wo/clients',
      name: n('Clients', 'العملاء'),
      keeps: ['wo-clients-title', 'wo-clients-table', 'wo-clients-search'],
    },
    {
      path: '/payments',
      preview: '/showcase/wo/payments',
      name: n('Payments', 'المدفوعات'),
      keeps: ['wo-payments-title', 'wo-payments-ledger', 'wo-payments-filter'],
    },
    {
      path: '/reports',
      preview: '/showcase/wo/reports',
      name: n('Money', 'الفلوس'),
      keeps: ['wo-reports-title', 'wo-reports-tabs', 'wo-reports-table'],
    },
  ],
  places: {
    'wo-home-title': { name: n('The whole Home page', 'الصفحة الرئيسية كلها') },
    'wo-home-insights': {
      name: n('This month’s collections', 'تحصيلات الشهر'),
    },
    'wo-home-payments': {
      name: n('What needs you', 'المطلوب منك'),
      holdsActions: true,
    },
    'wo-home-coaches': {
      name: n('With your coaches', 'عند المدربين'),
      holdsActions: true,
    },
    'wo-home-ending': {
      name: n('Ending soon', 'اشتراكات قربت تخلص'),
      holdsActions: true,
    },
    'wo-home-packages': {
      name: n('Clients by package', 'العملاء حسب الباقة'),
      holdsActions: true,
    },
    'wo-clients-title': {
      name: n('The whole Clients page', 'صفحة العملاء كلها'),
    },
    'wo-clients-table': {
      name: n('Clients table', 'جدول العملاء'),
      holdsActions: true,
    },
    'wo-clients-search': { name: n('Search and filters', 'البحث والفلاتر') },
    'wo-payments-title': { name: n('Payments heading', 'عنوان المدفوعات') },
    'wo-payments-ledger': {
      name: n('The whole Payments page', 'صفحة المدفوعات كلها'),
      holdsActions: true,
    },
    'wo-payments-filter': {
      name: n('Find a payment', 'البحث في المدفوعات'),
    },
    'wo-reports-title': { name: n('Money heading', 'عنوان الفلوس') },
    'wo-reports-tabs': {
      name: n('Month, packages or days', 'الشهر أو الباقات أو الأيام'),
    },
    'wo-reports-table': {
      name: n('What explains the month', 'تفاصيل الشهر'),
    },

    'wo-workspace': {
      name: n('The workspace card', 'كارت المساحة'),
    },
    'wo-search': { name: n('Search', 'البحث') },
    'wo-notifications': { name: n('Notifications', 'الإشعارات') },
    'wo-nav-home': {
      name: n('Home in the menu', 'الرئيسية في القايمة'),
      press: { to: '/' },
    },
    'wo-nav-priority': {
      name: n('Priorities in the menu', 'الأولويات في القايمة'),
    },
    'wo-nav-clients': {
      name: n('Clients in the menu', 'العملاء في القايمة'),
      press: { to: '/clients' },
    },
    'wo-nav-needs-approval': {
      name: n('Approvals in the menu', 'الموافقات في القايمة'),
    },
    'wo-nav-registration-links': {
      name: n('Registration links in the menu', 'روابط التسجيل في القايمة'),
    },
    'wo-nav-forms': { name: n('Forms in the menu', 'الاستمارات في القايمة') },
    'wo-nav-packages': {
      name: n('Packages in the menu', 'الباقات في القايمة'),
    },
    'wo-nav-payments': {
      name: n('Payments in the menu', 'المدفوعات في القايمة'),
      press: { to: '/payments' },
    },
    'wo-nav-reports': {
      name: n('Money in the menu', 'الفلوس في القايمة'),
    },
    'wo-nav-check-ins': {
      name: n('Follow-ups in the menu', 'المتابعات في القايمة'),
    },
    'wo-nav-team': {
      name: n('Team in the menu', 'الفريق في القايمة'),
    },
    'wo-nav-exercise-library': {
      name: n('Exercise library in the menu', 'مكتبة التمارين في القايمة'),
    },
    'wo-nav-workout-templates': {
      name: n('Workout templates in the menu', 'قوالب التمارين في القايمة'),
    },
    'wo-nav-food-library': {
      name: n('Food library in the menu', 'مكتبة الأكل في القايمة'),
    },
    'wo-nav-nutrition-templates': {
      name: n('Nutrition templates in the menu', 'قوالب التغذية في القايمة'),
    },
    'wo-nav-settings': {
      name: n('Settings in the menu', 'الإعدادات في القايمة'),
    },
    'wo-nav-leaderboard': {
      name: n('Leaderboard in the menu', 'لوحة الصدارة في القايمة'),
    },
  },
  renamed: { 'wo-nav-revenue': 'wo-nav-reports' },
  replaced: {},
};
