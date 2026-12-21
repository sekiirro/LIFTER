import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Automated deployment and rollback tool for Supabase hosted Auth email
 * templates and subjects.
 *
 * Field names verified against Supabase Management API OpenAPI 1.0.0
 * (https://api.supabase.com/api/v1-json, PATCH /v1/projects/{ref}/config/auth,
 * schema UpdateAuthConfigBody):
 *   - mailer_templates_{invite,recovery,confirmation,magic_link,email_change,reauthentication}_content
 *   - mailer_subjects_{invite,recovery,confirmation,magic_link,email_change,reauthentication}
 *   - mailer_otp_exp (integer, only sent when --otp-expiry is explicitly passed)
 */

export const TEMPLATE_KEYS = Object.freeze([
  'invite',
  'recovery',
  'confirmation',
  'magic_link',
  'email_change',
  'reauthentication',
]);

export const MANAGEMENT_API_BASE = 'https://api.supabase.com';
const LOGO_RELATIVE_PATH = 'public/email/lifter-logo.png';
const CONFIG_RELATIVE_PATH = 'supabase/config.toml';
const PROJECT_REF_RE = /^[a-z0-9-]+$/i;
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;

export function contentFieldName(key) {
  return `mailer_templates_${key}_content`;
}

export function subjectFieldName(key) {
  return `mailer_subjects_${key}`;
}

export function sha256Hex(input) {
  const hash = createHash('sha256');
  if (typeof input === 'string') {
    hash.update(input, 'utf8');
  } else {
    hash.update(input);
  }
  return hash.digest('hex');
}

function unescapeTomlBasicString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i += 1;
    if (i >= raw.length) {
      throw new Error('Unterminated escape sequence in TOML basic string');
    }
    const esc = raw[i];
    if (esc === 'b') out += '\b';
    else if (esc === 't') out += '\t';
    else if (esc === 'n') out += '\n';
    else if (esc === 'f') out += '\f';
    else if (esc === 'r') out += '\r';
    else if (esc === '"') out += '"';
    else if (esc === '\\') out += '\\';
    else if (esc === 'u' || esc === 'U') {
      const len = esc === 'u' ? 4 : 8;
      const hex = raw.slice(i + 1, i + 1 + len);
      if (hex.length !== len || !/^[0-9a-fA-F]+$/.test(hex)) {
        throw new Error(`Invalid \\${esc} escape sequence in TOML string`);
      }
      out += String.fromCodePoint(parseInt(hex, 16));
      i += len;
    } else {
      throw new Error(`Unsupported escape sequence \\${esc} in TOML string`);
    }
  }
  return out;
}

function parseTomlStringValue(rawValue, lineNo) {
  const trimmed = rawValue.trim();
  if (trimmed.length < 2) {
    throw new Error(`Expected quoted TOML string on line ${lineNo}`);
  }
  const quote = trimmed[0];
  if (quote !== "'" && quote !== '"') {
    throw new Error(
      `Expected quoted TOML string on line ${lineNo}, got ${quote}`,
    );
  }

  // Scan to matching closing quote, respecting escapes only for basic strings.
  let endIdx = -1;
  for (let i = 1; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (quote === '"' && ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === quote) {
      endIdx = i;
      break;
    }
  }
  if (endIdx === -1) {
    throw new Error(`Unterminated TOML string on line ${lineNo}`);
  }
  const trailing = trimmed.slice(endIdx + 1).trim();
  if (trailing.length > 0 && !trailing.startsWith('#')) {
    throw new Error(`Unexpected trailing content on TOML line ${lineNo}`);
  }
  const inner = trimmed.slice(1, endIdx);
  return quote === "'" ? inner : unescapeTomlBasicString(inner);
}

/**
 * Minimal, dependency-free TOML parser that extracts only the six
 * `[auth.email.template.<key>]` tables (`subject` and `content_path`).
 */
export function parseEmailTemplatesConfig(tomlText) {
  const templates = {};
  let currentKey = null;
  const lines = tomlText.replace(/^\uFEFF/, '').split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNo = idx + 1;
    const raw = lines[idx].trim();
    if (!raw || raw.startsWith('#')) continue;

    if (raw.startsWith('[')) {
      const match = /^\[auth\.email\.template\.([a-z_]+)\](?:\s*#.*)?$/.exec(
        raw,
      );
      if (match) {
        currentKey = match[1];
        if (!templates[currentKey]) templates[currentKey] = {};
      } else {
        currentKey = null;
      }
      continue;
    }

    if (!currentKey) continue;

    const eqIdx = raw.indexOf('=');
    if (eqIdx === -1) {
      throw new Error(`Invalid assignment in TOML on line ${lineNo}`);
    }
    const prop = raw.slice(0, eqIdx).trim();
    const val = raw.slice(eqIdx + 1);
    if (prop === 'subject' || prop === 'content_path') {
      templates[currentKey][prop] = parseTomlStringValue(val, lineNo);
    }
  }

  for (const key of TEMPLATE_KEYS) {
    const entry = templates[key];
    if (!entry) {
      throw new Error(
        `Missing [auth.email.template.${key}] table in supabase/config.toml`,
      );
    }
    if (typeof entry.subject !== 'string' || entry.subject.length === 0) {
      throw new Error(
        `Missing subject for [auth.email.template.${key}] in supabase/config.toml`,
      );
    }
    if (
      typeof entry.content_path !== 'string' ||
      entry.content_path.length === 0
    ) {
      throw new Error(
        `Missing content_path for [auth.email.template.${key}] in supabase/config.toml`,
      );
    }
  }

  return TEMPLATE_KEYS.map((key) => ({
    key,
    subject: templates[key].subject,
    contentPath: templates[key].content_path,
  }));
}

export function parseArgs(argv) {
  const opts = {
    apply: false,
    releaseSha: null,
    backupDir: null,
    rollbackDir: null,
    otpExpiry: null,
    repoRoot: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') {
      opts.apply = true;
    } else if (arg === '--release-sha') {
      const val = argv[++i];
      if (!val) throw new Error('--release-sha requires a value');
      opts.releaseSha = val.trim();
    } else if (arg === '--backup-dir') {
      const val = argv[++i];
      if (!val) throw new Error('--backup-dir requires a value');
      opts.backupDir = val;
    } else if (arg === '--rollback') {
      const val = argv[++i];
      if (!val) throw new Error('--rollback requires a value');
      opts.rollbackDir = val;
    } else if (arg === '--otp-expiry') {
      const val = argv[++i];
      if (!val || !/^\d+$/.test(val)) {
        throw new Error('--otp-expiry requires a positive integer (seconds)');
      }
      const parsed = Number.parseInt(val, 10);
      if (parsed <= 0) {
        throw new Error('--otp-expiry must be greater than 0');
      }
      opts.otpExpiry = parsed;
    } else if (arg === '--repo-root') {
      const val = argv[++i];
      if (!val) throw new Error('--repo-root requires a value');
      opts.repoRoot = val;
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }

  if (opts.releaseSha !== null && !HEX_SHA_RE.test(opts.releaseSha)) {
    throw new Error('--release-sha must be a 7-40 character hexadecimal SHA');
  }

  if (opts.rollbackDir && opts.otpExpiry !== null) {
    throw new Error('--otp-expiry cannot be combined with --rollback');
  }

  if (opts.apply && !opts.rollbackDir && !opts.releaseSha) {
    throw new Error('--apply requires --release-sha <sha>');
  }

  if (!opts.apply && !opts.rollbackDir && opts.releaseSha) {
    throw new Error('--release-sha is only used with --apply');
  }

  return opts;
}

export async function loadDesiredFromRepo(repoRoot, otpExpiry = null) {
  const configPath = path.join(repoRoot, CONFIG_RELATIVE_PATH);
  const tomlText = await readFile(configPath, 'utf8');
  const entries = parseEmailTemplatesConfig(tomlText);
  const payload = {};

  for (const entry of entries) {
    const absPath = path.resolve(repoRoot, entry.contentPath);
    const html = await readFile(absPath, 'utf8');
    payload[contentFieldName(entry.key)] = html;
    payload[subjectFieldName(entry.key)] = entry.subject;
  }

  if (otpExpiry !== null) {
    payload.mailer_otp_exp = otpExpiry;
  }

  return payload;
}

export async function writeBackup(backupDir, config) {
  await mkdir(backupDir, { recursive: true });
  const subjects = {};
  for (const key of TEMPLATE_KEYS) {
    const cField = contentFieldName(key);
    const sField = subjectFieldName(key);
    const body = typeof config[cField] === 'string' ? config[cField] : '';
    const subject = typeof config[sField] === 'string' ? config[sField] : '';
    await writeFile(path.join(backupDir, `${key}.html`), body, 'utf8');
    subjects[sField] = subject;
  }
  await writeFile(
    path.join(backupDir, 'subjects.json'),
    `${JSON.stringify(subjects, null, 2)}\n`,
    'utf8',
  );
}

export async function readBackup(backupDir) {
  const subjectsRaw = await readFile(
    path.join(backupDir, 'subjects.json'),
    'utf8',
  );
  const subjects = JSON.parse(subjectsRaw);
  const payload = {};

  for (const key of TEMPLATE_KEYS) {
    const cField = contentFieldName(key);
    const sField = subjectFieldName(key);
    if (typeof subjects[sField] !== 'string') {
      throw new Error(`Backup missing ${sField} in subjects.json`);
    }
    const underscoreFile = path.join(backupDir, `${key}.html`);
    const hyphenFile = path.join(backupDir, `${key.replaceAll('_', '-')}.html`);
    let body;
    try {
      body = await readFile(underscoreFile, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT' && hyphenFile !== underscoreFile) {
        body = await readFile(hyphenFile, 'utf8');
      } else {
        throw err;
      }
    }
    payload[cField] = body;
    payload[sField] = subjects[sField];
  }

  return payload;
}

export function diffFields(currentConfig, desiredPayload) {
  const rows = [];
  for (const field of Object.keys(desiredPayload)) {
    const current = currentConfig[field];
    const target = desiredPayload[field];

    if (typeof target === 'number') {
      const changed = current !== target;
      rows.push({
        field,
        kind: 'number',
        status: changed ? 'changed' : 'unchanged',
        currentValue: current ?? null,
        targetValue: target,
        currentSha256: null,
        targetSha256: null,
      });
      continue;
    }

    const currentStr = typeof current === 'string' ? current : null;
    const currentSha = currentStr !== null ? sha256Hex(currentStr) : null;
    const targetSha = sha256Hex(target);
    rows.push({
      field,
      kind: 'string',
      status: currentSha === targetSha ? 'unchanged' : 'changed',
      currentValue: null,
      targetValue: null,
      currentSha256: currentSha,
      targetSha256: targetSha,
    });
  }
  return rows;
}

function sanitizeForOutput(text, secrets) {
  let out = String(text ?? '');
  for (const secret of secrets) {
    if (secret && secret.length >= 4) {
      out = out.split(secret).join('<redacted>');
    }
  }
  return out;
}

function normalizeOrigin(rawOrigin) {
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('APP_ORIGIN must be a valid URL');
  }
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('APP_ORIGIN must use https://');
  }
  return parsed.origin;
}

function defaultGetHeadSha(repoRoot) {
  return execFileSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
}

function formatDiffSummary(rows) {
  const lines = [];
  let changed = 0;
  for (const row of rows) {
    if (row.status === 'changed') changed += 1;
    if (row.kind === 'number') {
      lines.push(
        `  ${row.field}: ${row.status} (current=${row.currentValue ?? '<absent>'} target=${row.targetValue})`,
      );
    } else {
      lines.push(
        `  ${row.field}: ${row.status} (current=${row.currentSha256 ?? '<absent>'} target=${row.targetSha256})`,
      );
    }
  }
  lines.push(`Summary: ${changed} changed, ${rows.length - changed} unchanged`);
  return lines.join('\n');
}

function defaultRepoRoot() {
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(thisDir, '..', '..');
}

async function fetchAuthConfig(fetchFn, apiBase, projectRef, token, secrets) {
  const url = `${apiBase}/v1/projects/${projectRef}/config/auth`;
  const res = await fetchFn(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    const body = sanitizeForOutput(await res.text(), secrets).slice(0, 200);
    throw new Error(`GET auth config failed: HTTP ${res.status} ${body}`);
  }
  return res.json();
}

async function patchAuthConfig(
  fetchFn,
  apiBase,
  projectRef,
  token,
  payload,
  secrets,
) {
  const url = `${apiBase}/v1/projects/${projectRef}/config/auth`;
  const res = await fetchFn(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = sanitizeForOutput(await res.text(), secrets).slice(0, 200);
    throw new Error(`PATCH auth config failed: HTTP ${res.status} ${body}`);
  }
}

async function verifyLogo(fetchFn, appOrigin, repoRoot) {
  const repoLogoPath = path.join(repoRoot, LOGO_RELATIVE_PATH);
  const expectedBytes = await readFile(repoLogoPath);
  const expectedSha = sha256Hex(expectedBytes);
  const logoUrl = `${appOrigin}/email/lifter-logo.png`;

  const res = await fetchFn(logoUrl, { method: 'GET' });
  if (res.status !== 200) {
    throw new Error(
      `Logo precheck failed: ${logoUrl} returned HTTP ${res.status}`,
    );
  }
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.startsWith('image/png')) {
    throw new Error(
      `Logo precheck failed: expected image/png content-type, got "${contentType || '<absent>'}"`,
    );
  }
  const actualBytes = Buffer.from(await res.arrayBuffer());
  const actualSha = sha256Hex(actualBytes);
  if (actualSha !== expectedSha) {
    throw new Error(
      `Logo precheck failed: sha256 mismatch (live=${actualSha} repo=${expectedSha})`,
    );
  }
  return { logoUrl, sha256: actualSha };
}

export async function runDeployEmailTemplates({
  argv = process.argv.slice(2),
  env = process.env,
  fetchFn = globalThis.fetch,
  getHeadSha = defaultGetHeadSha,
  stdout = (line) => process.stdout.write(`${line}\n`),
  stderr = (line) => process.stderr.write(`${line}\n`),
} = {}) {
  let token = '';
  const printOut = (line) => stdout(sanitizeForOutput(line, [token]));
  const printErr = (line) => stderr(sanitizeForOutput(line, [token]));

  try {
    const opts = parseArgs(argv);
    const repoRoot = opts.repoRoot
      ? path.resolve(opts.repoRoot)
      : defaultRepoRoot();

    token = (env.SUPABASE_ACCESS_TOKEN ?? '').trim();
    const projectRef = (env.SUPABASE_PROJECT_REF ?? '').trim();
    const rawOrigin = (env.APP_ORIGIN ?? '').trim();

    if (!token) {
      throw new Error('Missing required env var: SUPABASE_ACCESS_TOKEN');
    }
    if (!projectRef) {
      throw new Error('Missing required env var: SUPABASE_PROJECT_REF');
    }
    if (!PROJECT_REF_RE.test(projectRef)) {
      throw new Error('Invalid SUPABASE_PROJECT_REF format');
    }

    const mode = opts.rollbackDir
      ? opts.apply
        ? 'rollback-apply'
        : 'rollback-dry-run'
      : opts.apply
        ? 'apply'
        : 'dry-run';

    const desiredPayload = opts.rollbackDir
      ? await readBackup(path.resolve(opts.rollbackDir))
      : await loadDesiredFromRepo(repoRoot, opts.otpExpiry);

    if (mode === 'apply') {
      if (!rawOrigin) {
        throw new Error('Missing required env var: APP_ORIGIN');
      }
      const appOrigin = normalizeOrigin(rawOrigin);

      const headSha = getHeadSha(repoRoot).trim();
      if (headSha.toLowerCase() !== opts.releaseSha.toLowerCase()) {
        throw new Error(
          `Release SHA mismatch: HEAD=${headSha} --release-sha=${opts.releaseSha}`,
        );
      }

      const logo = await verifyLogo(fetchFn, appOrigin, repoRoot);
      printOut(`Precheck logo OK: ${logo.logoUrl} (sha256=${logo.sha256})`);
      printOut(`Precheck HEAD SHA OK: ${headSha}`);
    }

    const currentConfig = await fetchAuthConfig(
      fetchFn,
      MANAGEMENT_API_BASE,
      projectRef,
      token,
      [token],
    );
    const diffRows = diffFields(currentConfig, desiredPayload);

    printOut(`Mode: ${mode} (project=${projectRef})`);
    printOut(formatDiffSummary(diffRows));

    if (opts.backupDir) {
      const resolvedBackup = path.resolve(opts.backupDir);
      await writeBackup(resolvedBackup, currentConfig);
      printOut(`Backup written: ${resolvedBackup}`);
    }

    if (mode === 'dry-run' || mode === 'rollback-dry-run') {
      printOut('Dry-run complete: no PATCH request sent.');
      return 0;
    }

    await patchAuthConfig(
      fetchFn,
      MANAGEMENT_API_BASE,
      projectRef,
      token,
      desiredPayload,
      [token],
    );

    const afterConfig = await fetchAuthConfig(
      fetchFn,
      MANAGEMENT_API_BASE,
      projectRef,
      token,
      [token],
    );
    const verifyRows = diffFields(afterConfig, desiredPayload);
    const mismatches = verifyRows.filter((row) => row.status === 'changed');
    if (mismatches.length > 0) {
      printErr(
        `Post-apply verification failed for ${mismatches.length} field(s):`,
      );
      printErr(formatDiffSummary(mismatches));
      return 1;
    }

    printOut(
      `Post-apply verification OK: ${verifyRows.length}/${verifyRows.length} fields matched.`,
    );
    return 0;
  } catch (err) {
    printErr(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(fileURLToPath(import.meta.url)) ===
    path.resolve(process.argv[1]);

if (isMain) {
  const code = await runDeployEmailTemplates();
  process.exitCode = code;
}
