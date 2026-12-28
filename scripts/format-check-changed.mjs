import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

/** Parses Git's NUL-delimited name-status output and omits deleted paths. */
export function formatCandidatesFromStatus(raw) {
  const parts = Buffer.isBuffer(raw)
    ? raw.toString('utf8').split('\0')
    : String(raw).split('\0');
  if (parts.at(-1) === '') parts.pop();
  if (parts.length % 2 !== 0)
    throw new Error('Malformed Git name-status output');
  const candidates = [];
  for (let index = 0; index < parts.length; index += 2) {
    const [status, file] = [parts[index], parts[index + 1]];
    if (!status || !file) throw new Error('Malformed Git name-status entry');
    if (status === 'D') continue;
    if (['.md', '.yaml', '.yml', '.json'].includes(extname(file).toLowerCase()))
      candidates.push(file);
  }
  return candidates;
}

/**
 * Resolves the comparison base for changed-file checks. Pull_request uses the
 * PR merge commit's first parent because the event base SHA can lag the base
 * the merge ref was built on; other events use the provided base.
 */
export function resolveFormatBase(options = {}) {
  const { eventName, envBase, git } = options;
  if (eventName === 'pull_request') {
    try {
      const [, ...parents] = git(['rev-list', '--parents', '-n', '1', 'HEAD'])
        .trim()
        .split(/\s+/);
      if (parents.length >= 2) return parents[0];
    } catch {
      // Fall back to the provided base below.
    }
  }
  if (envBase) return envBase;
  if (eventName === 'workflow_dispatch')
    return git(['rev-parse', 'HEAD^1']).trim();
  return null;
}

const VENDORED_MANIFEST_PATH = '.agents/skills/P9-SKILLS-LOCK.json';
const PINNED_UPSTREAM_PAYLOADS = new Map([
  [
    'components/vendor/lavikatiyar__activity-stats-card/get.json',
    'e940453f0fdc708953f1b052a53c6d0d2b1d73fafd31bd20e254222c815a2a48',
  ],
  [
    'components/vendor/sean0205__area-charts-1/get.json',
    '3650945f75de2265b62aea1028e482c0412235a395ed07e69a2989c09707ca91',
  ],
]);

// S91-PO-4 item 4: byte-identical upstream sources under components/vendor/<slug>/commit-a are never format-checked.
export function isVendorCommitAPath(file) {
  return (
    typeof file === 'string' &&
    /^components\/vendor\/[^/]+\/commit-a\//.test(file) &&
    !file.includes('..') &&
    !file.includes('\\')
  );
}

export function shouldSkipPinnedUpstreamPayload(file, currentSha256) {
  return PINNED_UPSTREAM_PAYLOADS.get(file) === currentSha256;
}

function isNormalizedVendoredPath(file) {
  if (typeof file !== 'string' || file.includes('\\')) return false;
  const segments = file.split('/');
  return (
    (file.startsWith('.agents/skills/') ||
      file.startsWith('.claude/skills/')) &&
    segments.length >= 4 &&
    segments.every((segment) => segment && segment !== '.' && segment !== '..')
  );
}

/** Parses and validates all installed-file provenance entries; invalid data fails closed. */
export function parseVendoredManifest(text) {
  try {
    const parsed = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    if (!parsed || !Array.isArray(parsed.skills)) return null;
    const files = new Map();
    for (const skill of parsed.skills) {
      if (!skill || !Array.isArray(skill.installed_files)) return null;
      for (const entry of skill.installed_files) {
        if (
          !entry ||
          !isNormalizedVendoredPath(entry.path) ||
          typeof entry.upstream_sha256 !== 'string' ||
          !/^[a-f0-9]{64}$/.test(entry.upstream_sha256) ||
          files.has(entry.path)
        )
          return null;
        files.set(entry.path, entry.upstream_sha256);
      }
    }
    return files;
  } catch {
    return null;
  }
}

/** Pure decision: skip only a listed, normalized vendored file with an exact hash match. */
export function shouldSkipVendoredFile(file, currentSha256, manifest) {
  if (
    file === VENDORED_MANIFEST_PATH ||
    !isNormalizedVendoredPath(file) ||
    !(manifest instanceof Map)
  )
    return false;
  return manifest.get(file) === currentSha256;
}

const LOCKED_PACKAGE = 'docs/lifter-design/';

/** Reads a package's own SHA256SUMS; a row that is not `<sha256>  <path>` makes the whole list invalid. */
export function parsePackageSums(text) {
  const files = new Map();
  for (const row of String(text).trim().split(/\r?\n/)) {
    const match = /^([a-f0-9]{64}) [ *](\S.*)$/.exec(row);
    if (!match || match[2].split('/').includes('..') || files.has(match[2]))
      return null;
    files.set(match[2], match[1]);
  }
  return files;
}

/** The locked RC2 design package: skip only a listed file whose bytes are the listed ones. */
export function shouldSkipLockedPackageFile(file, currentSha256, sums) {
  if (!(sums instanceof Map) || !file.startsWith(LOCKED_PACKAGE)) return false;
  return sums.get(file.slice(LOCKED_PACKAGE.length)) === currentSha256;
}

/** Checks changed Markdown, YAML, and JSON files without honoring broad ignore rules. */
async function main() {
  const repo = process.cwd();
  const git = (args) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  const base = resolveFormatBase({
    eventName: process.env.GITHUB_EVENT_NAME,
    envBase: process.env.FORMAT_BASE_SHA,
    git,
  });
  if (!base)
    throw new Error(
      'A base revision is required to check changed documentation/config files',
    );
  const changed = execFileSync(
    'git',
    [
      'diff',
      '--no-renames',
      '--name-status',
      '--diff-filter=ACMRTUXB',
      '-z',
      `${base}...HEAD`,
    ],
    { cwd: repo, encoding: 'buffer' },
  );
  const candidates = formatCandidatesFromStatus(changed);
  let vendoredSkipped = 0;
  let upstreamPayloadsSkipped = 0;
  const failures = [];
  let vendoredManifest = null;
  try {
    vendoredManifest = parseVendoredManifest(
      readFileSync(VENDORED_MANIFEST_PATH, 'utf8'),
    );
  } catch {
    // Missing or unreadable manifests never grant exemptions.
  }
  let lockedSkipped = 0;
  let lockedSums = null;
  try {
    lockedSums = parsePackageSums(
      readFileSync(`${LOCKED_PACKAGE}SHA256SUMS`, 'utf8'),
    );
  } catch {
    // Without the list nothing in the package is exempt.
  }
  let commitASkipped = 0;
  for (const file of candidates) {
    if (isVendorCommitAPath(file)) {
      commitASkipped++;
      continue;
    }
    const bytes = readFileSync(file);
    const currentSha256 = createHash('sha256').update(bytes).digest('hex');
    if (shouldSkipVendoredFile(file, currentSha256, vendoredManifest)) {
      vendoredSkipped++;
      continue;
    }
    if (shouldSkipPinnedUpstreamPayload(file, currentSha256)) {
      upstreamPayloadsSkipped++;
      continue;
    }
    if (shouldSkipLockedPackageFile(file, currentSha256, lockedSums)) {
      lockedSkipped++;
      continue;
    }
    const text = bytes.toString('utf8');
    const options = (await prettier.resolveConfig(file)) ?? {};
    if (!(await prettier.check(text, { ...options, filepath: file })))
      failures.push(file);
  }
  console.log(
    `format-check-changed: ${commitASkipped} Commit A upstream files skipped (S91-PO-4)`,
  );
  console.log(
    `format-check-changed: ${vendoredSkipped} vendored files skipped (byte-identical to pinned upstream)`,
  );
  console.log(
    `format-check-changed: ${upstreamPayloadsSkipped} upstream metadata files skipped (pinned SHA-256 match)`,
  );
  console.log(
    `format-check-changed: ${lockedSkipped} locked design package files skipped (SHA256SUMS match)`,
  );
  if (failures.length) {
    console.error(
      `Prettier check failed for changed files:\n${failures.join('\n')}`,
    );
    process.exitCode = 1;
  } else if (candidates.length === 0)
    console.log('No changed Markdown, YAML, or JSON files.');
  else
    console.log(
      `Prettier check passed for ${candidates.length} changed Markdown/YAML/JSON files.`,
    );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main();
