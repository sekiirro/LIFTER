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
      keeps: ['wo-home-title', 'wo-home-insights', 'wo-home-payments'],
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
      name: n('Reports', 'التقارير'),
      keeps: ['wo-reports-title', 'wo-reports-tabs', 'wo-reports-table'],
    },
  ],
  places: {
    'wo-home-title': { name: n('The whole Home page', 'الصفحة الرئيسية كلها') },
    'wo-home-insights': {
      name: n('Collections and packages', 'التحصيل والباقات'),
    },
    'wo-home-payments': {
      name: n('Expiring and unpaid', 'اللي قرّب يخلص واللي عليه فلوس'),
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
      name: n('Money pages switch', 'التنقل بين صفحات الفلوس'),
    },
    'wo-reports-title': { name: n('Reports heading', 'عنوان التقارير') },
    'wo-reports-tabs': { name: n('Report tabs', 'تابات التقارير') },
    'wo-reports-table': {
      name: n('The whole Reports page', 'صفحة التقارير كلها'),
    },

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
      name: n('Needs approval in the menu', 'محتاج موافقة في القايمة'),
    },
    'wo-nav-registration-links': {
      name: n('Registration links in the menu', 'روابط التسجيل في القايمة'),
    },
    'wo-nav-forms': { name: n('Forms in the menu', 'الاستمارات في القايمة') },
    'wo-nav-packages': {
      name: n('Packages in the menu', 'الباقات في القايمة'),
    },
    'wo-nav-revenue': {
      name: n('Revenue in the menu', 'الإيرادات في القايمة'),
    },
    'wo-nav-payments': {
      name: n('Payments in the menu', 'الدفعات في القايمة'),
      press: { to: '/payments' },
    },
    'wo-nav-reports': {
      name: n('Reports in the menu', 'التقارير في القايمة'),
      press: { to: '/reports' },
    },
    'wo-nav-leaderboard': {
      name: n('Leaderboard in the menu', 'الترتيب في القايمة'),
    },
  },
  renamed: {},
  replaced: {},
};
