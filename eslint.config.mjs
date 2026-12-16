import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  {
    files: [
      'lib/auth/**',
      'lib/packages/**',
      'lib/registration-links/**',
      'components/registration-links/**',
      'app/register/**',
      'lib/supabase/**',
      'app/login/**',
      'app/auth/**',
      'app/(app)/**',
      'middleware.ts',
    ],
    rules: { 'no-console': 'error' },
  },
  {
    files: [
      'components/**',
      'app/(app)/packages/PackagesManager.tsx',
      'app/login/LoginForm.tsx',
      'app/auth/recovery/RecoveryForm.tsx',
      'app/(dev)/showcase/ComponentDemos.tsx',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '@supabase/*',
            '**/lib/supabase/admin',
            '@/lib/supabase/admin',
          ],
        },
      ],
    },
  },
  globalIgnores([
    'components/vendor/**',
    'app/dev/vendor/_gen/**',
    'app/dev/vendor/_shadcn/**',
    '.next/**',
    '.open-next/**',
    '.wrangler/**',
    'node_modules/**',
    '.agents/skills/impeccable/**',
    '.agents/skills/hallmark/**',
    '.agents/skills/design-taste-frontend/**',
    '.agents/skills/baseline-ui/**',
    '.agents/skills/agent-browser/**',
    '.agents/skills/better-interface/**',
    '.agents/skills/better-accessibility/**',
    '.agents/skills/better-layout/**',
    '.agents/skills/better-writing/**',
    '.agents/skills/better-typography/**',
    '.agents/skills/better-colors/**',
    '.agents/skills/better-ui/**',
    '.agents/skills/better-motion/**',
    '.agents/skills/interface-review/**',
    'vendor/glisse/**',
    'components/vendor/**',
    'coverage/**',
    'test-results/**',
    'playwright-report/**',
  ]),
]);
