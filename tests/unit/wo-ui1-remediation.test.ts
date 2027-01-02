import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('UI-1 overlay layering (F02-002)', () => {
  it('floating layers use the shared popover layer above every modal scrim', () => {
    const css = read('app/globals.css');
    const layer = Number(/--z-popover:\s*(\d+)/.exec(css)?.[1]);
    expect(layer).toBeGreaterThan(100);
    for (const file of [
      'components/ui/Select.tsx',
      'components/ds/Overlays.tsx',
    ])
      expect(read(file)).toContain('z-[var(--z-popover)]');
    expect(read('components/ui/Select.tsx')).not.toMatch(/z-50/);
  });
});

describe('UI-1 Arabic copy', () => {
  it('uses الاستمارات, never الفورمز/فورم, for form navigation and copy', () => {
    for (const file of [
      'components/forms-studio/Library.tsx',
      'components/forms-studio/Editor.tsx',
      'components/forms-studio/live/words.ts',
      'components/forms-studio/master/MasterIntake.tsx',
      'lib/client-portal/copy.ts',
      'lib/platform-owner/features.ts',
      'lib/trainer-portal/copy.ts',
      'lib/i18n/messages/ar.ts',
    ])
      expect(read(file), file).not.toMatch(/الفورمز|فورمات|فورم(?! الدخول)/);
  });
  it('uses Western digits in approvals copy', () => {
    for (const file of [
      'components/po/approvals/copy.ts',
      'components/po/approval-detail/copy.ts',
    ])
      expect(read(file), file).not.toMatch(/[٠-٩۰-۹]/);
  });
});

describe('UI-1 accessible names (WCAG 2.5.3)', () => {
  it('client card trigger keeps visible initials in its accessible name', () => {
    const src = read('components/client-record/ClientHeader.tsx');
    expect(src).not.toMatch(/<span aria-hidden>\{initials\}<\/span>/);
  });
  it('mobile text inputs are at least 16px', () => {
    expect(read('components/ds/TextField.tsx')).toContain(
      'max-lg:[font-size:max(16px,var(--type-body-size))]',
    );
  });
});
