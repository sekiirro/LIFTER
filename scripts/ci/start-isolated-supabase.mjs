#!/usr/bin/env node
/**
 * Starts the ephemeral local Supabase stack on CI with guaranteed port isolation.
 *
 * Root cause of prior CI failures (#574 job 164884577896):
 *   Default Supabase ports (54320..54329) fall inside Linux's kernel ephemeral
 *   port range (32768..60999), so unrelated runner keep-alive sockets can hold
 *   54322 or 54324 for the duration of a job.
 *
 * Strategy:
 *   1. Probe TCP bind availability on 0.0.0.0 for all configured ports.
 *   2. If all default ports are free, use them untouched.
 *   3. Otherwise pick the first completely free port block outside Linux's
 *      ephemeral range (15420..29429) and update supabase/config.toml in this
 *      ephemeral checkout so supabase CLI, scripts/local-stack.mjs, and all
 *      tests/scripts share the exact same isolated ports.
 *   4. Never terminate unrelated processes. On failure, emit sanitized
 *      listening-port diagnostics and fail fast.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';

const CONFIG_PATH = 'supabase/config.toml';
const PORT_SLOTS = [
  ['api', 'port', 1],
  ['db', 'port', 2],
  ['db', 'shadow_port', 0],
  ['studio', 'port', 3],
  ['inbucket', 'port', 4],
  ['inbucket', 'smtp_port', 5],
  ['inbucket', 'pop3_port', 6],
  ['analytics', 'port', 7],
  ['edge_runtime', 'inspector_port', 8],
  ['db.pooler', 'port', 9],
];

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => resolve(false));
    srv.listen({ port, host: '0.0.0.0', exclusive: true }, () => {
      srv.close(() => resolve(true));
    });
  });
}

async function allPortsFree(ports) {
  const results = await Promise.all(ports.map((p) => isPortFree(p)));
  return results.every(Boolean);
}

function readConfigPort(text, section, key) {
  const header = `[${section}]`;
  const start = text.indexOf(header);
  if (start < 0) return null;
  const rest = text.slice(start + header.length);
  const next = rest.search(/^\s*\[[^\]]+\]/m);
  const body = next < 0 ? rest : rest.slice(0, next);
  const m = body.match(new RegExp(`^\\s*${key}\\s*=\\s*(\\d+)\\s*$`, 'm'));
  return m ? Number(m[1]) : null;
}

function replaceConfigPort(text, section, key, newPort) {
  const header = `[${section}]`;
  const start = text.indexOf(header);
  if (start < 0) {
    throw new Error(`Missing [${section}] in ${CONFIG_PATH}`);
  }
  const bodyStart = start + header.length;
  const rest = text.slice(bodyStart);
  const next = rest.search(/^\s*\[[^\]]+\]/m);
  const bodyEnd = next < 0 ? text.length : bodyStart + next;
  const body = text.slice(bodyStart, bodyEnd);
  const re = new RegExp(`^(\\s*${key}\\s*=\\s*)\\d+(\\s*)$`, 'm');
  if (!re.test(body)) {
    throw new Error(`Missing ${key} in [${section}] of ${CONFIG_PATH}`);
  }
  const updated = body.replace(re, `$1${newPort}$2`);
  return text.slice(0, bodyStart) + updated + text.slice(bodyEnd);
}

function printSanitizedDiagnostics(ports) {
  console.error(
    `[isolated-supabase] Port diagnostics for requested ports: ${ports.join(', ')}`,
  );
  for (const cmd of [
    ['ss', ['-tln']],
    ['docker', ['ps', '--format', '{{.Names}} {{.Ports}}']],
  ]) {
    const res = spawnSync(cmd[0], cmd[1], { encoding: 'utf8' });
    if (res.status === 0 && res.stdout) {
      const interesting = res.stdout
        .split('\n')
        .filter((line) =>
          ports.some(
            (p) => line.includes(`:${p}`) || line.includes('supabase'),
          ),
        )
        .slice(0, 25);
      console.error(
        `[isolated-supabase] ${cmd[0]} matches:\n${interesting.join('\n') || '(none)'}`,
      );
    }
  }
}

async function main() {
  // Clean up only our own Supabase project containers if any exist from a prior step.
  spawnSync('supabase', ['stop', '--no-backup'], { stdio: 'inherit' });

  let configText = readFileSync(CONFIG_PATH, 'utf8');
  const defaultPorts = PORT_SLOTS.map(([section, key]) =>
    readConfigPort(configText, section, key),
  );
  if (defaultPorts.some((p) => !Number.isInteger(p))) {
    throw new Error(`Invalid port configuration in ${CONFIG_PATH}`);
  }

  let selectedPorts = defaultPorts;
  if (!(await allPortsFree(defaultPorts))) {
    console.log(
      `[isolated-supabase] Default port block (${defaultPorts.join(',')}) has an occupied host port; selecting a free non-ephemeral block (<32768)...`,
    );
    let found = null;
    for (let base = 15420; base <= 29420; base += 1000) {
      const candidate = PORT_SLOTS.map(([, , offset]) => base + offset);
      if (await allPortsFree(candidate)) {
        found = candidate;
        break;
      }
    }
    if (!found) {
      printSanitizedDiagnostics(defaultPorts);
      throw new Error(
        'No free non-ephemeral port block found in 15420..29429 for isolated Supabase stack',
      );
    }
    selectedPorts = found;
    for (let i = 0; i < PORT_SLOTS.length; i++) {
      const [section, key] = PORT_SLOTS[i];
      configText = replaceConfigPort(
        configText,
        section,
        key,
        selectedPorts[i],
      );
    }
    writeFileSync(CONFIG_PATH, configText, 'utf8');
    console.log(
      `[isolated-supabase] Rebound supabase/config.toml to isolated non-ephemeral block: api=${selectedPorts[0]} db=${selectedPorts[1]} inbucket=${selectedPorts[4]} smtp=${selectedPorts[5]}`,
    );
  } else {
    console.log(
      `[isolated-supabase] Default port block is free (api=${selectedPorts[0]} db=${selectedPorts[1]}).`,
    );
  }

  const startRes = spawnSync(
    'supabase',
    [
      'start',
      '-x',
      'studio,edge-runtime,logflare,vector,supavisor,realtime,postgres-meta',
    ],
    { stdio: 'inherit' },
  );
  if (startRes.status !== 0) {
    printSanitizedDiagnostics(selectedPorts);
    process.exit(startRes.status || 1);
  }

  // Verify supabase status responds cleanly
  const statusOut = execFileSync('supabase', ['status', '-o', 'env'], {
    encoding: 'utf8',
  });
  if (!statusOut.includes('API_URL=') || !statusOut.includes('DB_URL=')) {
    throw new Error('supabase status -o env did not emit API_URL and DB_URL');
  }
  console.log('[isolated-supabase] Local Supabase stack started and healthy.');
}

main().catch((err) => {
  console.error('[isolated-supabase] Fatal:', err?.message || err);
  process.exit(1);
});
