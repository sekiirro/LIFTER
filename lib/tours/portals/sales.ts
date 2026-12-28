/*
 * The sales pages: what a product tour can visit and point at. Whoever redesigns these pages keeps this file true;
 * docs/product-tours/REFRESH.md says how. The Product Tours studio itself never has to change.
 */
import { n, type PortalTours } from './types';

export const sales: PortalTours = {
  portal: 'sales',
  name: n('Sales', 'السيلز'),
  home: 'desktop',
  pages: [
    {
      path: '/',
      preview: '/showcase/sales',
      name: n('Home', 'الرئيسية'),
      keeps: ['sales-home-title', 'sales-home-links', 'sales-home-payments'],
    },
    {
      path: '/registration-links',
      preview: '/showcase/sales/registration-links',
      name: n('Registration links', 'روابط التسجيل'),
      keeps: ['sales-links-title', 'sales-links-list', 'sales-links-filter'],
    },
  ],
  places: {
    'sales-home-title': {
      name: n('The whole Home page', 'الصفحة الرئيسية كلها'),
    },
    'sales-home-links': {
      name: n('Registration links', 'روابط التسجيل'),
      press: { to: '/registration-links' },
    },
    'sales-home-payments': { name: n('Payments', 'الدفعات') },
    'sales-links-title': { name: n('Links heading', 'عنوان الروابط') },
    'sales-links-list': {
      name: n('The whole Links page', 'صفحة الروابط كلها'),
      holdsActions: true,
    },
    'sales-links-filter': { name: n('Link filters', 'فلاتر الروابط') },
    'sales-links-create': {
      name: n('New link button', 'زرار لينك جديد'),
      holdsActions: true,
    },
  },
  renamed: {},
  replaced: {},
};
