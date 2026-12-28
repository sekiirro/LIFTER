/*
 * The trainer portal: what a product tour can visit and point at. Whoever redesigns these pages keeps this file true;
 * docs/product-tours/REFRESH.md says how. The Product Tours studio itself never has to change.
 */
import { n, type PortalTours } from './types';

export const trainer: PortalTours = {
  portal: 'trainer',
  name: n('Trainers', 'المدربين'),
  home: 'desktop',
  pages: [
    {
      path: '/',
      preview: '/showcase/trainer',
      name: n('Today', 'النهارده'),
      clock: true,
      keeps: ['tp-title', 'tp-today-week', 'tp-today-queue', 'tp-today-rail'],
    },
    {
      path: '/priority',
      preview: '/showcase/trainer/priority',
      previewAlso: ['/showcase/trainer/priorities'],
      name: n('Priorities', 'الأولويات'),
      keeps: ['tp-priority-list', 'tp-priority-filter', 'tp-nav-priorities'],
    },
    {
      path: '/trainer-check-ins',
      preview: '/showcase/trainer/trainer-check-ins',
      previewAlso: ['/showcase/trainer/checkins'],
      name: n('Check-ins', 'المتابعات'),
      keeps: ['tp-checkins-list', 'tp-checkins-filter', 'tp-nav-checkins'],
    },
    {
      path: '/requests',
      preview: '/showcase/trainer/requests',
      name: n('Food requests', 'طلبات البدائل'),
      keeps: [
        'tp-requests-list',
        'tp-requests-filter',
        'tp-requests-answer',
        'tp-nav-requests',
      ],
    },
    {
      path: '/clients',
      preview: '/showcase/trainer/clients',
      name: n('Clients', 'العملاء'),
      keeps: ['wo-clients-title', 'wo-clients-table', 'wo-clients-search'],
    },
    {
      path: '/me',
      preview: '/showcase/trainer/me',
      previewAlso: ['/showcase/trainer/myWork'],
      name: n('My work', 'شغلي'),
      keeps: ['tp-my-workload', 'tp-my-pay', 'tp-nav-mywork'],
    },
  ],
  places: {
    'tp-nav-today': {
      name: n('Today in the menu', 'النهارده في القايمة'),
      press: { to: '/' },
    },
    'tp-nav-priorities': {
      name: n('Priorities in the menu', 'الأولويات في القايمة'),
      press: { to: '/priority' },
    },
    'tp-nav-checkins': {
      name: n('Check-ins in the menu', 'المتابعات في القايمة'),
      press: { to: '/trainer-check-ins' },
    },
    'tp-nav-requests': {
      name: n('Food requests in the menu', 'طلبات البدائل في القايمة'),
      press: { to: '/requests' },
    },
    'tp-nav-clients': {
      name: n('Clients in the menu', 'العملاء في القايمة'),
      press: { to: '/clients' },
    },
    'tp-nav-mywork': {
      name: n('My work in the menu', 'شغلي في القايمة'),
      press: { to: '/me' },
    },
    'tp-nav-workouttemplates': {
      name: n('Workout templates in the menu', 'قوالب التمرين في القايمة'),
    },
    'tp-nav-nutritiontemplates': {
      name: n('Nutrition templates in the menu', 'قوالب الأكل في القايمة'),
    },
    'tp-nav-exerciselibrary': {
      name: n('Exercise library in the menu', 'مكتبة التمارين في القايمة'),
    },
    'tp-nav-foodlibrary': {
      name: n('Food library in the menu', 'مكتبة الأكل في القايمة'),
    },
    'tp-nav-forms': { name: n('Forms in the menu', 'الاستمارات في القايمة') },
    'tp-title': { name: n('The whole Today page', 'صفحة النهارده كلها') },
    'tp-today-week': { name: n('Next 7 days', 'الـ 7 أيام الجاية') },
    'tp-today-queue': { name: n('Your queue', 'الشغل اللي قدامك') },
    'tp-today-rail': { name: n('Quick actions', 'إجراءات سريعة') },
    'tp-priority-list': { name: n('Priorities list', 'ليستة الأولويات') },
    'tp-priority-filter': { name: n('Priority filters', 'فلاتر الأولويات') },
    'tp-checkins-list': {
      name: n('The whole Check-ins page', 'صفحة المتابعات كلها'),
      holdsActions: true,
    },
    'tp-checkins-filter': { name: n('Check-in filters', 'فلاتر المتابعات') },
    'tp-requests-list': {
      name: n('The whole Food requests page', 'صفحة طلبات البدائل كلها'),
      holdsActions: true,
    },
    'tp-requests-filter': { name: n('Request filters', 'فلاتر الطلبات') },
    'tp-requests-answer': {
      name: n('Answer a request', 'الرد على الطلب'),
      holdsActions: true,
    },
    'tp-my-workload': { name: n('The whole My work page', 'صفحة شغلي كلها') },
    'tp-my-pay': { name: n('Your pay', 'مرتبك') },
  },
  renamed: {},
  replaced: {},
};
