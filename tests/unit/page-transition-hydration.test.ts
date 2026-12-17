import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// UI-4a: React's server renderer drops `viewTransitionClass`, so passing it in
// the PageTransition wrapper's style prop caused a hydration attribute mismatch
// on every WO page. It must be applied after mount instead.
describe('PageTransition hydration safety', () => {
  const src = readFileSync('components/animate-ui/page-transition.tsx', 'utf8');
  const pageBlock = src.slice(
    src.indexOf('function PageTransition('),
    src.indexOf('function PageTransitionShared') > 0
      ? src.indexOf('function PageTransitionShared')
      : undefined,
  );
  it('does not render viewTransitionClass in the SSR style prop', () => {
    expect(pageBlock).not.toMatch(/viewTransitionClass:\s*`page-transition/);
  });
  it('sets view-transition-class after mount', () => {
    expect(pageBlock).toContain("'view-transition-class'");
  });
});
