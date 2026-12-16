import { defineConfig } from 'vitest/config';
import {
  HOOK_TIMEOUT_MS,
  listMutantFiles,
  TEST_TIMEOUT_MS,
} from './tests/integration/support/safety';

// Files that install mutants run in their own serial phase, after the rest.
const mutantFiles = listMutantFiles();

const shared = {
  environment: 'node',
  testTimeout: TEST_TIMEOUT_MS,
  hookTimeout: HOOK_TIMEOUT_MS,
} as const;

export default defineConfig({
  test: {
    globalSetup: ['./tests/integration/function-drift-guard.ts'],
    fileParallelism: false,
    passWithNoTests: false,
    projects: [
      {
        test: {
          ...shared,
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          exclude: mutantFiles,
          setupFiles: ['./tests/integration/support/setup-normal.ts'],
          // Not 0: with one worker Vitest moves group 0 to the end.
          sequence: { groupOrder: 1 },
        },
      },
      {
        test: {
          ...shared,
          name: 'integration-mutants',
          include: mutantFiles,
          setupFiles: ['./tests/integration/support/setup-mutant.ts'],
          sequence: { groupOrder: 2 },
        },
      },
    ],
  },
});
