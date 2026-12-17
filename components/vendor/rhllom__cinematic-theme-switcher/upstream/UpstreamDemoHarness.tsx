'use client';

import Demo from './demo';
import { UpstreamThemeProvider } from './theme-adapter';

export function UpstreamDemoHarness() {
  return (
    <UpstreamThemeProvider>
      <Demo />
    </UpstreamThemeProvider>
  );
}
