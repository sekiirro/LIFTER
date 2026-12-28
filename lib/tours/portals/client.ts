/*
 * The client app: what a product tour can visit and point at. Whoever redesigns these pages keeps this file true;
 * docs/product-tours/REFRESH.md says how. The Product Tours studio itself never has to change.
 */
import { n, type PortalTours } from './types';

export const client: PortalTours = {
  portal: 'client',
  name: n('Clients', 'العملاء'),
  home: 'phone',
  pages: [
    {
      path: '/home',
      preview: '/showcase/client/home',
      name: n('Today', 'النهارده'),
      keeps: [
        'tab-today',
        'bell',
        'account',
        'today-waiting',
        'today-workout',
        'today-nutrition',
      ],
    },
    {
      path: '/plans/workout',
      preview: '/showcase/client/workout',
      name: n('Workout', 'التمرين'),
      keeps: [
        'tab-workout',
        'bell',
        'account',
        'workout-days',
        'workout-exercises',
      ],
    },
    {
      path: '/plans/nutrition',
      preview: '/showcase/client/nutrition',
      name: n('Nutrition', 'الأكل'),
      keeps: [
        'tab-nutrition',
        'bell',
        'account',
        'nutrition-days',
        'nutrition-meals',
      ],
    },
    {
      path: '/progress',
      preview: '/showcase/client/progress',
      name: n('Progress', 'التقدّم'),
      keeps: ['tab-progress', 'bell', 'account', 'progress-measurements'],
    },
    {
      path: '/account/settings',
      preview: '/showcase/client/settings',
      name: n('Settings', 'الإعدادات'),
      keeps: ['tab-today', 'bell', 'account'],
    },
  ],
  places: {
    'tab-today': {
      name: n('Today tab', 'تاب النهارده'),
      press: { to: '/home' },
    },
    'tab-workout': {
      name: n('Workout tab', 'تاب تمرينك'),
      press: { to: '/plans/workout' },
    },
    'tab-nutrition': {
      name: n('Nutrition tab', 'تاب أكلك'),
      press: { to: '/plans/nutrition' },
    },
    'tab-progress': {
      name: n('Progress tab', 'تاب تقدّمك'),
      press: { to: '/progress' },
    },
    bell: { name: n('Notifications', 'الإشعارات') },
    account: { name: n('Account menu', 'قايمة الحساب'), press: 'here' },
    'today-waiting': { name: n('Waiting on you', 'محتاج منك') },
    'today-workout': { name: n('Workout plan card', 'كارت خطة التمرين') },
    'today-nutrition': { name: n('Nutrition plan card', 'كارت خطة الأكل') },
    'today-progress': { name: n('Progress card', 'كارت تقدّمك') },
    'today-subscription': { name: n('Subscription card', 'كارت اشتراكك') },
    'workout-days': { name: n('Workout days', 'أيام التمرين') },
    'workout-exercises': { name: n('Exercises', 'التمارين') },
    'nutrition-days': { name: n('Nutrition days', 'أيام الأكل') },
    'nutrition-meals': { name: n('Meals of the day', 'وجبات اليوم') },
    'plan-notes': { name: n('Coach notes', 'ملاحظات الكابتن') },
    'plan-download': { name: n('Download plan', 'تنزيل الخطة') },
    'progress-measurements': {
      name: n('Measurements', 'القياسات'),
      holdsActions: true,
    },
  },
  renamed: {},
  replaced: {
    'tab-home': 'tab-today',
    'tab-account': 'account',
  },
};
