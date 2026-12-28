import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandScope } from '../../components/ui/BrandScope';
import { deriveBrand } from '../../lib/design/color';

const html = (props: object) =>
  renderToStaticMarkup(<BrandScope {...props}>page</BrandScope>);

describe('a page that belongs to a workspace', () => {
  it('wears its colour at the root, in both themes, so dialogs follow', () => {
    const page = html({ page: true, color: '#2E7D4F' });
    const b = deriveBrand('#2E7D4F');
    expect(page).toContain(`--tint-fill:${b.light.fill}`);
    expect(page).toContain(`--tint-text:${b.dark.text}`);
    expect(page).toContain('html:root[data-theme=');
  });
  it('leaves the page alone without a colour, with a broken one, or as a preview inside a page', () => {
    for (const props of [
      { page: true },
      { page: true, color: '}</style><script>' },
      { color: '#2E7D4F' },
    ])
      expect(html(props)).not.toContain('<style>');
  });
  it('puts the chosen background behind staff pages, and keeps theirs when it is neutral', () => {
    expect(html({ backgroundTone: 'warm' })).toContain(
      '--workspace-canvas:light-dark(#F6F3EE, #0D0B09)',
    );
    expect(html({ backgroundTone: 'neutral' })).not.toContain(
      '--workspace-canvas',
    );
  });
});
