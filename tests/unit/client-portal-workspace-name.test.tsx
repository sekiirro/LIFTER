import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  WorkspaceMark,
  WorkspaceName,
  WorkspaceNamesProvider,
} from '../../components/cp/core/WorkspaceName';
import { nameToShow } from '../../lib/client-portal/workspace-name';

const both = { en: 'Iron House', ar: 'بيت الحديد', name: 'iron-1' };
describe('the name at the top of the client app', () => {
  it.each([
    [both, 'en', 'Iron House'],
    [both, 'ar', 'بيت الحديد'],
    [{ ...both, ar: '' }, 'ar', 'Iron House'],
    [{ ...both, en: '' }, 'en', 'بيت الحديد'],
    [{ en: '', ar: '', name: 'Cairo Lift' }, 'ar', 'Cairo Lift'],
    [{ en: '', ar: '', name: '' }, 'en', null],
    [null, 'en', null],
  ] as const)('%o in %s is %s', (names, locale, shown) =>
    expect(nameToShow(names, locale)).toBe(shown),
  );
  it('is LIFTER, with its own mark, only when there is no name at all', () => {
    const none = renderToStaticMarkup(<WorkspaceName locale="en" />);
    expect(none).toContain('LIFTER');
    const own = renderToStaticMarkup(
      <WorkspaceNamesProvider names={both}>
        <WorkspaceMark locale="ar" />
        <WorkspaceName locale="ar" />
      </WorkspaceNamesProvider>,
    );
    expect(own).toContain('title="بيت الحديد"');
    expect(own).toContain('dir="auto"');
    expect(own).toMatch(/aria-hidden="true">ب</);
    expect(own).not.toContain('LIFTER');
  });
});
