import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  prepareLocalBrandingCredential,
  prepareLocalBrandingProxyCredential,
} from './local-playwright-credential.mjs';
import { resolvePlaywrightBaseUrl } from '../playwright-port.mjs';

// The Stack-safe CLI exports new and legacy keys while Next's server helpers
// keep the established SUPABASE_* variable names.
if (process.env.SUPABASE_URL === undefined && process.env.API_URL !== undefined)
  process.env.SUPABASE_URL = process.env.API_URL;
process.env.SUPABASE_ANON_KEY ??=
  process.env.PUBLISHABLE_KEY || process.env.ANON_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY ??=
  process.env.SECRET_KEY || process.env.SERVICE_ROLE_KEY;
process.env.APP_ORIGIN ??= new URL(resolvePlaywrightBaseUrl()).origin;
process.env.LIFTER_E2E_ALLOW_HTTP ??= 'true';

const credential = await prepareLocalBrandingProxyCredential();
if (credential) process.env.BRANDING_PROXY_JWT = credential;
if (!process.env.BRANDING_VALIDATOR_JWT) {
  const validatorCredential =
    await prepareLocalBrandingCredential('branding_validator');
  if (validatorCredential)
    process.env.BRANDING_VALIDATOR_JWT = validatorCredential;
}

const server = spawn(
  process.execPath,
  [
    fileURLToPath(
      new URL('../../tests/e2e/start-server-capture.mjs', import.meta.url),
    ),
  ],
  { cwd: process.cwd(), env: process.env, stdio: 'inherit' },
);
process.once('SIGTERM', () => server.kill('SIGTERM'));
process.once('SIGINT', () => server.kill('SIGINT'));
server.on('error', () => {
  process.exitCode = 1;
});
server.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
