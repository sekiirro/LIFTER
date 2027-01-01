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
      keeps: [
        'tp-title',
        'tp-today-filter',
        'tp-today-queue',
        'tp-today-week',
        'tp-today-rail',
        'tp-nav-today',
      ],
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
      keeps: ['tp-my-points', 'tp-my-pay', 'tp-my-workload', 'tp-nav-mywork'],
    },
  ],
  places: {
    'tp-nav-today': {
      name: n('Today in the menu', 'النهارده في القايمة'),
      press: { to: '/' },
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
    'tp-nav-leaderboard': {
      name: n('Leaderboard in the menu', 'لوحة الصدارة في القايمة'),
    },
    'tp-nav-settings': {
      name: n('Settings in the menu', 'الإعدادات في القايمة'),
    },
    'tp-workspace': { name: n('The workspace card', 'كارت المساحة') },
    'tp-title': { name: n('The whole Today page', 'صفحة النهارده كلها') },
    'tp-today-filter': {
      name: n('Overdue, Today, Later, Done', 'متأخرة، النهارده، بعدين، خلصت'),
    },
    'tp-today-week': { name: n('Coming days', 'الأيام الجاية') },
    'tp-today-queue': { name: n('In order', 'بالدور') },
    'tp-today-rail': { name: n('Need a message', 'محتاجين تكلمهم') },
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
    'tp-my-points': { name: n('Your points this month', 'نقطك في الشهر') },
    'tp-my-workload': {
      name: n('Your work now in this gym', 'شغلك دلوقتي في الجيم'),
    },
    'tp-my-months': { name: n('Your salaries', 'مرتباتك') },
    'tp-my-pay': { name: n('Your pay', 'مرتبك') },
  },
  renamed: {},
  /* Priorities became part of Today: a coach's /priority leads there. */
  replaced: {
    'tp-priority-list': 'tp-today-queue',
    'tp-priority-filter': 'tp-today-filter',
    'tp-nav-priorities': 'tp-nav-today',
  },
};
