import { describe, expect, it } from 'vitest';
import { buttonVariants } from '../../components/ds/Button';

describe('DS Button filled variant brand scope (UI-14)', () => {
  const cls = buttonVariants({ variant: 'filled' });

  it('follows the scoped brand fill, hover and on-fill, falling back to tint', () => {
    expect(cls).toContain('bg-[var(--brand-fill,var(--tint-fill))]');
    expect(cls).toContain('text-[var(--brand-on-fill,var(--on-tint))]');
    expect(cls).toContain(
      'hover:bg-[var(--brand-fill-hover,var(--tint-fill-hover))]',
    );
  });

  it('keeps the destructive override', () => {
    expect(cls).toContain('data-[destructive]:bg-[var(--destructive-fill)]');
  });
});
