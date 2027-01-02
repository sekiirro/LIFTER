import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    maxWorkers: 4,
    include: [
      'tests/unit/**/*.test.ts',
      'tests/unit/**/*.test.tsx',
      'tests/golden/**/*.ts',
      'tests/contracts/**/*.test.ts',
      'tests/contract/**/*.test.ts',
    ],
    passWithNoTests: false,
  },
});
