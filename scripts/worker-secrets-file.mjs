import { chmod, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const REQUIRED_SECRETS = {
  web: [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'APP_ORIGIN',
    'SIGNUP_RATE_KEY',
    'SIGNUP_ATTEST_KEY',
  ],
  cron: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
};

export async function writeWorkerSecretsFile(
  worker,
  outputPath,
  env = process.env,
) {
  if (!Object.hasOwn(REQUIRED_SECRETS, worker)) {
    throw new Error('Worker must be "web" or "cron"');
  }
  const requiredNames = REQUIRED_SECRETS[worker];

  const secrets = {};
  const missingNames = [];
  for (const name of requiredNames) {
    const value = env[name];
    if (typeof value !== 'string' || value.length === 0) {
      missingNames.push(name);
    } else {
      secrets[name] = value;
    }
  }
  if (missingNames.length > 0) {
    throw new Error(`Missing required secrets: ${missingNames.join(', ')}`);
  }

  const previousUmask = process.umask(0o077);
  try {
    await writeFile(outputPath, `${JSON.stringify(secrets)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
    await chmod(outputPath, 0o600);
  } finally {
    process.umask(previousUmask);
  }
}

function readArgument(name, args) {
  const index = args.indexOf(name);
  if (index === -1 || !args[index + 1]) {
    throw new Error(`Missing argument ${name}`);
  }
  return args[index + 1];
}

async function runCli(args) {
  const worker = readArgument('--worker', args);
  const outputPath = readArgument('--output', args);
  await writeWorkerSecretsFile(worker, outputPath);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  runCli(process.argv.slice(2)).catch((error) => {
    console.error(`Unable to write Worker secrets file: ${error.message}`);
    process.exitCode = 1;
  });
}
