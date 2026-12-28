/**
 * What the app itself knows about tours, for the scripts beside this file: they read the same TypeScript the studio is
 * built from, so there is no second list to keep true. Node strips the types; only the missing ".ts" has to be added.
 */
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && context.parentURL?.endsWith('.ts'))
      for (const end of ['.ts', '/index.ts']) {
        const url = new URL(specifier + end, context.parentURL);
        if (existsSync(fileURLToPath(url)))
          return {
            url: url.href,
            shortCircuit: true,
            format: 'module-typescript',
          };
      }
    const found = next(specifier, context);
    return found.url.endsWith('.ts')
      ? { ...found, format: 'module-typescript' }
      : found;
  },
});

const lib = (path) => import(new URL(`../../lib/${path}.ts`, import.meta.url));
export const { EVERY_PORTAL } = await lib('tours/portals/index');
export const { PLACES, nameNow } = await lib('tours/places');
export const { likelyMatch, tourHealth } = await lib('tours/health');
export const { effectiveStatus } = await lib('platform-owner/releases');
