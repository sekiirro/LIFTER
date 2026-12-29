import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SettingsSidebarAccordion } from '../../components/settings/SettingsSidebarAccordion';

it('uses h2 accordion headers so heading hierarchy stays valid (NC-P18W-05)', () => {
  const html = renderToStaticMarkup(
    createElement(SettingsSidebarAccordion, {
      navLabel: 'Sections',
      activeItem: 'identity',
      sections: [
        {
          value: 'a',
          label: 'Workspace',
          icon: 'branding',
          items: [{ id: 'identity', label: 'Identity', href: '#identity' }],
        },
      ],
    }),
  );
  expect(html).toContain('aria-current="location"');
  expect(html).toContain('aria-label="Sections"');
  expect(html).toContain('<h2');
  expect(html).not.toContain('<h3');
});
