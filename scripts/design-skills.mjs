import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXIT_CODES = {
  OK: 0,
  ISSUE: 1,
  UNVERIFIABLE: 2,
};

const VALID_PROVIDERS = new Set(['claude', 'codex', 'pi']);

function globToRegex(glob) {
  const esc = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '(?:.*/)?')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*');
  return new RegExp(`^${esc}$`);
}

function isBinary(buf) {
  const len = Math.min(buf.length, 8192);
  for (let i = 0; i < len; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

export function normalizeLF(buf) {
  if (isBinary(buf)) return buf;
  const text = buf.toString('utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return Buffer.from(text, 'utf8');
}

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

export function stripHooksBlock(text) {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---([\s\S]*)$/);
  if (!match) return normalized;
  const [, fm, body] = match;
  const lines = fm.split('\n');
  const out = [];
  let skipping = false;
  for (const line of lines) {
    if (/^hooks:\s*(?:#.*)?$/.test(line)) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (line === '' || /^[ \t]/.test(line)) continue;
      skipping = false;
    }
    out.push(line);
  }
  return `---\n${out.join('\n')}\n---${body}`;
}

export function hashFolderLF(dir) {
  const files = [];
  function walk(cur, rel) {
    const entries = readdirSync(cur, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      const full = join(cur, entry.name);
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, nextRel);
      } else if (entry.isFile()) {
        const raw = readFileSync(full);
        files.push({
          path: nextRel,
          sha256: sha256(normalizeLF(raw)),
          rawSha256: sha256(raw),
        });
      }
    }
  }
  walk(dir, '');
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const manifest = files.map((f) => `${f.sha256}  ${f.path}`).join('\n') + '\n';
  return {
    folderHash: sha256(Buffer.from(manifest, 'utf8')),
    files,
  };
}

function lstatOrNull(p) {
  try {
    return lstatSync(p);
  } catch {
    return null;
  }
}

function safeCopyDir(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const sp = join(src, entry.name);
    const dp = join(dst, entry.name);
    if (entry.isDirectory()) {
      safeCopyDir(sp, dp);
    } else if (entry.isFile()) {
      copyFileSync(sp, dp);
    }
  }
}

export function replaceDirAtomic(src, dst, options = {}) {
  const parent = dirname(dst);
  mkdirSync(parent, { recursive: true });
  const stamp = `${Date.now()}-${process.pid}-${Math.random().toString(16).slice(2, 8)}`;
  const tmpNew = join(parent, `.tmp-new-${basename(dst)}-${stamp}`);
  const tmpOld = join(parent, `.tmp-old-${basename(dst)}-${stamp}`);
  safeCopyDir(src, tmpNew);

  let hadOld = false;
  const oldStat = lstatOrNull(dst);
  if (oldStat) {
    if (oldStat.isSymbolicLink()) {
      unlinkSync(dst);
    } else {
      renameSync(dst, tmpOld);
      hadOld = true;
    }
  }

  try {
    if (options.beforeCommit) options.beforeCommit(tmpNew, dst);
    renameSync(tmpNew, dst);
  } catch (err) {
    if (hadOld && existsSync(tmpOld)) {
      try {
        renameSync(tmpOld, dst);
      } catch {
        // Best-effort restore.
      }
    }
    try {
      rmSync(tmpNew, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup failure.
    }
    throw err;
  }

  if (hadOld) {
    rmSync(tmpOld, { recursive: true, force: true });
  }
}

function ensureLink(linkPath, targetPath) {
  const st = lstatOrNull(linkPath);
  if (st) {
    if (st.isSymbolicLink()) {
      const existing = resolve(readlinkSync(linkPath));
      if (existing.toLowerCase() === resolve(targetPath).toLowerCase()) {
        return 'kept';
      }
      unlinkSync(linkPath);
    } else if (st.isDirectory()) {
      rmSync(linkPath, { recursive: true, force: true });
    } else {
      unlinkSync(linkPath);
    }
  }
  mkdirSync(dirname(linkPath), { recursive: true });
  symlinkSync(
    targetPath,
    linkPath,
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  return 'linked';
}

function resolveSkillSelection(lockSkills, requestedNames) {
  if (!requestedNames || requestedNames.length === 0) return lockSkills;
  const byKey = new Map();
  for (const s of lockSkills) {
    byKey.set(s.name, s);
    if (s.registryAlias) byKey.set(s.registryAlias, s);
  }
  const selected = [];
  const seen = new Set();
  for (const rawName of requestedNames) {
    const match = byKey.get(rawName);
    if (!match) {
      throw new Error(
        `Unknown or unapproved skill "${rawName}". Run the check again with approved names only: ${lockSkills.map((s) => s.name).join(', ')}.`,
      );
    }
    if (!seen.has(match.name)) {
      seen.add(match.name);
      selected.push(match);
    }
  }
  return selected;
}

function getProviderDirs(provider, home, project) {
  if (provider === 'claude') {
    return {
      requiredGlobal: join(home, '.claude', 'skills'),
      extraGlobal: [],
      projectDir: join(project, '.claude', 'skills'),
      projectLockField: 'labClaude',
    };
  }
  if (provider === 'codex') {
    return {
      requiredGlobal: join(home, '.agents', 'skills'),
      extraGlobal: [join(home, '.codex', 'skills')],
      projectDir: join(project, '.agents', 'skills'),
      projectLockField: 'labAgents',
    };
  }
  return {
    requiredGlobal: join(home, '.agents', 'skills'),
    extraGlobal: [join(home, '.pi', 'agent', 'skills')],
    projectDir: join(project, '.agents', 'skills'),
    projectLockField: 'labAgents',
  };
}

function loadLock(lockPath) {
  const raw = readFileSync(lockPath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.skills)) {
    throw new Error(`Invalid lock file: ${lockPath}`);
  }
  return parsed;
}

async function fetchJsonWithTimeout(url, headers, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (res.status === 403 || res.status === 429) {
      const msg =
        res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0'
          ? 'rate limited'
          : `HTTP ${res.status}`;
      return { ok: false, error: msg };
    }
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err?.name === 'AbortError' ? 'timeout' : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function defaultCheckUpstream(skills, options = {}) {
  if (options.offline) {
    const map = new Map();
    for (const s of skills) {
      map.set(s.name, { ok: false, error: 'offline' });
    }
    return map;
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'lifter-design-skills-checker/1.0',
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  const repos = [...new Set(skills.map((s) => s.repository))];
  const repoHeads = new Map();

  // Prefer `git ls-remote` for HEAD checks so unauthenticated runs do not exhaust GitHub's REST rate limit.
  await Promise.all(
    repos.map(async (repo) => {
      const sample = skills.find((s) => s.repository === repo);
      const repoUrl = sample?.repoUrl || `https://github.com/${repo}.git`;
      try {
        const out = execFileSync('git', ['ls-remote', repoUrl, 'HEAD'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 15000,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        }).trim();
        const sha = out.split(/\s+/)[0];
        if (/^[a-f0-9]{40}$/.test(sha)) {
          repoHeads.set(repo, { ok: true, sha });
          return;
        }
      } catch {
        // Fall through to GitHub REST API check below.
      }
      const res = await fetchJsonWithTimeout(
        `https://api.github.com/repos/${repo}/commits?per_page=1`,
        headers,
      );
      if (!res.ok || !Array.isArray(res.data) || !res.data[0]?.sha) {
        repoHeads.set(repo, {
          ok: false,
          error: res.ok ? 'invalid API response' : res.error,
        });
      } else {
        repoHeads.set(repo, { ok: true, sha: res.data[0].sha });
      }
    }),
  );

  const results = new Map();
  const needPathCheck = [];
  for (const s of skills) {
    const head = repoHeads.get(s.repository);
    if (!head.ok) {
      results.set(s.name, { ok: false, error: head.error });
    } else if (s.repoHeadCommit && head.sha === s.repoHeadCommit) {
      results.set(s.name, { ok: true, commit: s.commit, head: head.sha });
    } else {
      needPathCheck.push({ skill: s, head: head.sha });
    }
  }

  const concurrency = 6;
  let index = 0;
  async function worker() {
    while (index < needPathCheck.length) {
      const item = needPathCheck[index++];
      const { skill, head } = item;
      const url = `https://api.github.com/repos/${skill.repository}/commits?path=${encodeURIComponent(skill.path)}&per_page=1`;
      const res = await fetchJsonWithTimeout(url, headers);
      if (!res.ok || !Array.isArray(res.data) || !res.data[0]?.sha) {
        results.set(skill.name, {
          ok: false,
          error: res.ok ? 'path commit not found' : res.error,
        });
      } else {
        results.set(skill.name, {
          ok: true,
          commit: res.data[0].sha,
          head,
        });
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, needPathCheck.length) }, worker),
  );
  return results;
}

function verifyDirHash(dirPath, expectedHash) {
  const st = lstatOrNull(dirPath);
  if (!st) return { ok: false, reason: 'missing' };
  if (st.isSymbolicLink()) {
    try {
      const target = resolve(readlinkSync(dirPath));
      if (!existsSync(target)) {
        return { ok: false, reason: `broken-link:${target}` };
      }
    } catch {
      return { ok: false, reason: 'unreadable-link' };
    }
  }
  try {
    const { folderHash } = hashFolderLF(dirPath);
    if (folderHash !== expectedHash) {
      return { ok: false, reason: 'hash-mismatch', actual: folderHash };
    }
    return { ok: true, actual: folderHash, isLink: st.isSymbolicLink() };
  } catch (err) {
    return { ok: false, reason: `read-error:${err.message}` };
  }
}

export async function runCheck(options = {}) {
  const lockPath = resolve(
    options.lockPath ||
      join(process.cwd(), 'design-system', 'skills-lock.json'),
  );
  const home = resolve(options.home || homedir());
  const project = resolve(options.project || process.cwd());
  const providers = options.provider
    ? [options.provider]
    : ['claude', 'codex', 'pi'];
  for (const p of providers) {
    if (!VALID_PROVIDERS.has(p)) {
      throw new Error(
        `Invalid provider "${p}". Expected claude, codex, or pi.`,
      );
    }
  }

  const lock = loadLock(lockPath);
  const selected = resolveSkillSelection(lock.skills, options.skills);
  const upstreamChecker = options.checkUpstream || defaultCheckUpstream;
  const upstreamResults = await upstreamChecker(selected, {
    offline: Boolean(options.offline),
  });

  const issues = [];
  const unverifiable = [];
  const rows = [];

  for (const skill of selected) {
    const skillIssues = [];
    const skillUnverifiable = [];
    const openPaths = [];

    for (const provider of providers) {
      const cfg = getProviderDirs(provider, home, project);
      const reqPath = join(cfg.requiredGlobal, skill.name);
      const reqCheck = verifyDirHash(reqPath, skill.contentHash);
      if (!reqCheck.ok) {
        skillIssues.push(
          `[${provider}] global ${reqCheck.reason} at ${reqPath}`,
        );
      }

      for (const extraDir of cfg.extraGlobal) {
        const extraPath = join(extraDir, skill.name);
        if (lstatOrNull(extraPath)) {
          const extraCheck = verifyDirHash(extraPath, skill.contentHash);
          if (!extraCheck.ok) {
            skillIssues.push(
              `[${provider}] divergent duplicate (${extraCheck.reason}) at ${extraPath}`,
            );
          } else if (provider === 'pi') {
            skillIssues.push(
              `[${provider}] duplicate copy present at ${extraPath} (already discovered via ~/.agents/skills)`,
            );
          }
        }
      }

      const projPath = join(cfg.projectDir, skill.name);
      // Claude and Codex resolve the user-level copy; Pi lists the project copy.
      const skillDir =
        provider === 'pi' && lstatOrNull(projPath) ? projPath : reqPath;
      openPaths.push(join(skillDir, 'SKILL.md').replaceAll('\\', '/'));
      const expectedProj = Boolean(
        skill.expectedLocations &&
        skill.expectedLocations[cfg.projectLockField],
      );
      if (expectedProj || lstatOrNull(projPath)) {
        const projCheck = verifyDirHash(projPath, skill.contentHash);
        if (!projCheck.ok) {
          skillIssues.push(
            `[${provider}] project ${projCheck.reason} at ${projPath}`,
          );
        }
      }
    }

    const up = upstreamResults.get(skill.name);
    if (!up || !up.ok) {
      skillUnverifiable.push(
        `upstream unverifiable (${up?.error || 'no result'})`,
      );
    } else if (up.commit !== skill.commit) {
      skillIssues.push(
        `outdated upstream: locked=${skill.commit.slice(0, 8)} latest=${up.commit.slice(0, 8)}`,
      );
    }

    issues.push(...skillIssues.map((m) => `${skill.name}: ${m}`));
    unverifiable.push(...skillUnverifiable.map((m) => `${skill.name}: ${m}`));
    rows.push({
      name: skill.name,
      lockedCommit: skill.commit.slice(0, 8),
      upstreamCommit: up?.ok ? up.commit.slice(0, 8) : 'UNVERIFIED',
      status:
        skillIssues.length > 0
          ? 'ISSUE'
          : skillUnverifiable.length > 0
            ? 'UNVERIFIED'
            : 'OK',
      issues: skillIssues,
      unverifiable: skillUnverifiable,
      openPaths: [...new Set(openPaths)],
    });
  }

  let exitCode = EXIT_CODES.OK;
  if (issues.length > 0) exitCode = EXIT_CODES.ISSUE;
  else if (unverifiable.length > 0) exitCode = EXIT_CODES.UNVERIFIABLE;

  return { exitCode, providers, rows, issues, unverifiable };
}

function defaultExtractSkill(skill, stageDir, workRoot, options = {}) {
  const repoSlug = skill.repository.replace('/', '__');
  const repoDir = options.upstreamRepos?.[skill.repository]
    ? resolve(options.upstreamRepos[skill.repository])
    : join(workRoot, 'repos', repoSlug);

  if (!existsSync(repoDir)) {
    mkdirSync(dirname(repoDir), { recursive: true });
    execFileSync(
      'git',
      [
        'clone',
        '--filter=blob:none',
        '--no-checkout',
        '--single-branch',
        skill.repoUrl || `https://github.com/${skill.repository}.git`,
        repoDir,
      ],
      { stdio: 'pipe', timeout: 120000 },
    );
  } else if (!options.upstreamRepos?.[skill.repository]) {
    execFileSync('git', ['-C', repoDir, 'fetch', '--depth=50', 'origin'], {
      stdio: 'pipe',
      timeout: 120000,
    });
  }

  const headCommit = execFileSync('git', ['-C', repoDir, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  const pathMeta = execFileSync(
    'git',
    ['-C', repoDir, 'log', '-1', '--format=%H|%cI', 'HEAD', '--', skill.path],
    { encoding: 'utf8' },
  ).trim();
  if (!pathMeta) {
    throw new Error(
      `Path "${skill.path}" not found in ${skill.repository} HEAD`,
    );
  }
  const [newCommit, newCommitDate] = pathMeta.split('|');

  let changedFiles = [];
  if (skill.commit && skill.commit !== newCommit) {
    try {
      const diffOut = execFileSync(
        'git',
        [
          '-C',
          repoDir,
          'diff',
          '--name-status',
          skill.commit,
          newCommit,
          '--',
          skill.path,
        ],
        { encoding: 'utf8' },
      ).trim();
      changedFiles = diffOut ? diffOut.split(/\r?\n/) : [];
    } catch {
      changedFiles = [
        `diff-unavailable (${skill.commit.slice(0, 8)}..${newCommit.slice(0, 8)})`,
      ];
    }
  }

  const incRegexes = (skill.include || []).map(globToRegex);
  const excRegexes = (skill.exclude || []).map(globToRegex);
  let upstreamSkillMdSha256 = null;

  // Batch fetch blobs via `git archive` to avoid one HTTP request per file on partial clones.
  const archiveArgs = ['archive', '--format=tar', 'HEAD'];
  if (skill.include && skill.include.length > 0) {
    const added = new Set();
    for (const pattern of skill.include) {
      if (pattern.includes('*')) {
        if (pattern.endsWith('/**')) {
          const base = pattern.slice(0, -3);
          if (base && !base.includes('*')) {
            const target = `${skill.path}/${base}`;
            if (!added.has(target)) {
              added.add(target);
              archiveArgs.push(target);
            }
          }
        }
        continue;
      }
      const target = `${skill.path}/${pattern}`;
      if (!added.has(target)) {
        added.add(target);
        archiveArgs.push(target);
      }
    }
    const lsRoot = execFileSync(
      'git',
      ['-C', repoDir, 'ls-tree', '--name-only', 'HEAD', `${skill.path}/`],
      { encoding: 'utf8' },
    ).trim();
    for (const line of lsRoot ? lsRoot.split(/\r?\n/) : []) {
      const rel = line.slice(skill.path.length + 1);
      if (incRegexes.some((re) => re.test(rel)) && !added.has(line)) {
        added.add(line);
        archiveArgs.push(line);
      }
    }
  } else {
    archiveArgs.push(skill.path);
  }

  const tarDir = join(workRoot, 'archive', skill.name);
  rmSync(tarDir, { recursive: true, force: true });
  mkdirSync(tarDir, { recursive: true });
  const tarBuf = execFileSync(
    'git',
    [
      '-C',
      repoDir,
      '-c',
      'core.autocrlf=false',
      '-c',
      'core.eol=lf',
      ...archiveArgs,
    ],
    {
      maxBuffer: 100 * 1024 * 1024,
    },
  );
  // Extract through cwd: Git Bash resolves GNU tar, which reads "C:\\..." as a remote host.
  const tarRes = spawnSync('tar', ['-xf', '-'], {
    cwd: tarDir,
    input: tarBuf,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  if (tarRes.status !== 0) {
    throw new Error(`tar extract failed: ${tarRes.stderr?.toString()}`);
  }

  const extractedRoot = join(tarDir, skill.path);
  mkdirSync(stageDir, { recursive: true });

  function copyExtracted(cur, rel) {
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      const sp = join(cur, entry.name);
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        copyExtracted(sp, nextRel);
      } else if (entry.isFile()) {
        if (
          incRegexes.length > 0 &&
          !incRegexes.some((re) => re.test(nextRel))
        ) {
          continue;
        }
        if (
          excRegexes.length > 0 &&
          excRegexes.some((re) => re.test(nextRel))
        ) {
          continue;
        }
        let buf = readFileSync(sp);
        if (nextRel === 'SKILL.md' && skill.transform === 'strip-hooks-block') {
          upstreamSkillMdSha256 = sha256(normalizeLF(buf));
          buf = Buffer.from(stripHooksBlock(buf.toString('utf8')), 'utf8');
        }
        const dst = join(stageDir, nextRel);
        mkdirSync(dirname(dst), { recursive: true });
        writeFileSync(dst, buf);
      }
    }
  }
  copyExtracted(extractedRoot, '');

  return {
    headCommit,
    commit: newCommit,
    commitDate: newCommitDate,
    changedFiles,
    upstreamSkillMdSha256,
  };
}

export async function runUpdate(options = {}) {
  const lockPath = resolve(
    options.lockPath ||
      join(process.cwd(), 'design-system', 'skills-lock.json'),
  );
  const home = resolve(options.home || homedir());
  const project = resolve(options.project || process.cwd());
  const providers = options.provider
    ? [options.provider]
    : ['claude', 'codex', 'pi'];
  for (const p of providers) {
    if (!VALID_PROVIDERS.has(p)) {
      throw new Error(
        `Invalid provider "${p}". Expected claude, codex, or pi.`,
      );
    }
  }

  const lock = loadLock(lockPath);
  const selected = resolveSkillSelection(lock.skills, options.skills);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = resolve(
    options.backupDir || join(tmpdir(), 'design-skills-backups', stamp),
  );
  const workRoot = join(backupDir, 'work');
  mkdirSync(workRoot, { recursive: true });

  const extractFn = options.extractSkill || defaultExtractSkill;
  const globalAgentsDir = join(home, '.agents', 'skills');
  const globalClaudeDir = join(home, '.claude', 'skills');
  const globalPiDir = join(home, '.pi', 'agent', 'skills');
  const projectAgentsDir = join(project, '.agents', 'skills');
  const projectClaudeDir = join(project, '.claude', 'skills');

  const results = [];
  let lockChanged = false;
  let hadFailure = false;

  for (const skill of selected) {
    const stageDir = join(workRoot, 'staged', skill.name);
    const oldCommit = skill.commit;
    const savedBackups = [];

    try {
      const meta = await extractFn(skill, stageDir, workRoot, options);
      const { folderHash, files } = hashFolderLF(stageDir);

      // Back up existing targets before mutating anything.
      const targets = [
        {
          key: 'globalAgents',
          path: join(globalAgentsDir, skill.name),
          type: 'dir',
        },
      ];
      if (providers.includes('claude')) {
        targets.push({
          key: 'globalClaude',
          path: join(globalClaudeDir, skill.name),
          type: 'link',
        });
      }
      if (providers.includes('pi')) {
        const piPath = join(globalPiDir, skill.name);
        if (lstatOrNull(piPath)) {
          targets.push({ key: 'globalPiRemove', path: piPath, type: 'remove' });
        }
      }
      if (
        (providers.includes('codex') || providers.includes('pi')) &&
        (skill.expectedLocations?.labAgents ||
          lstatOrNull(join(projectAgentsDir, skill.name)))
      ) {
        targets.push({
          key: 'projectAgents',
          path: join(projectAgentsDir, skill.name),
          type: 'dir',
        });
      }
      if (
        providers.includes('claude') &&
        (skill.expectedLocations?.labClaude ||
          lstatOrNull(join(projectClaudeDir, skill.name)))
      ) {
        targets.push({
          key: 'projectClaude',
          path: join(projectClaudeDir, skill.name),
          type: 'dir',
        });
      }

      for (const t of targets) {
        const st = lstatOrNull(t.path);
        if (!st) continue;
        if (st.isSymbolicLink()) {
          savedBackups.push({
            ...t,
            wasLink: true,
            linkTarget: readlinkSync(t.path),
          });
        } else if (st.isDirectory()) {
          const bkp = join(backupDir, 'files', t.key, skill.name);
          safeCopyDir(t.path, bkp);
          savedBackups.push({ ...t, wasLink: false, backupPath: bkp });
        }
      }

      // Install atomically; restore all backed-up targets if any step throws.
      try {
        for (const t of targets) {
          if (t.type === 'dir') {
            replaceDirAtomic(stageDir, t.path, {
              beforeCommit:
                options.injectFailureAt === t.key
                  ? () => {
                      throw new Error(`Injected failure at ${t.key}`);
                    }
                  : undefined,
            });
          } else if (t.type === 'link') {
            ensureLink(t.path, join(globalAgentsDir, skill.name));
          } else if (t.type === 'remove') {
            const st = lstatOrNull(t.path);
            if (st?.isSymbolicLink()) unlinkSync(t.path);
            else if (st?.isDirectory())
              rmSync(t.path, { recursive: true, force: true });
          }
        }
      } catch (installErr) {
        for (const b of savedBackups) {
          try {
            if (b.wasLink) {
              ensureLink(b.path, b.linkTarget);
            } else if (b.backupPath && existsSync(b.backupPath)) {
              replaceDirAtomic(b.backupPath, b.path);
            }
          } catch {
            // Best-effort restore.
          }
        }
        throw installErr;
      }

      // Update lock entry.
      skill.commit = meta.commit;
      skill.commitDate = meta.commitDate;
      skill.repoHeadCommit = meta.headCommit;
      skill.fileCount = files.length;
      skill.contentHash = folderHash;
      if (meta.upstreamSkillMdSha256) {
        skill.upstreamSkillMdSha256 = meta.upstreamSkillMdSha256;
      }
      lockChanged = true;

      results.push({
        name: skill.name,
        status: oldCommit === meta.commit ? 'UP_TO_DATE' : 'UPDATED',
        oldCommit: oldCommit?.slice(0, 8) || 'none',
        newCommit: meta.commit.slice(0, 8),
        changedFiles: meta.changedFiles || [],
      });
    } catch (err) {
      hadFailure = true;
      results.push({
        name: skill.name,
        status: 'FAILED_RESTORED',
        oldCommit: oldCommit?.slice(0, 8) || 'none',
        newCommit: null,
        error: String(err?.message || err),
        changedFiles: [],
      });
    }
  }

  if (lockChanged) {
    // JSON.stringify output is not Prettier-stable, so the lock is in .prettierignore.
    lock.updatedAt = new Date().toISOString();
    writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
  }

  return {
    exitCode: hadFailure ? EXIT_CODES.ISSUE : EXIT_CODES.OK,
    backupDir,
    providers,
    results,
  };
}

export function parseArgs(argv) {
  const args = [...argv];
  let mode = null;
  let provider = null;
  let offline = false;
  let json = false;
  let lockPath = null;
  let home = null;
  let project = null;
  let backupDir = null;
  const skills = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === 'check' || a === 'update') {
      if (!mode) mode = a;
      else skills.push(a);
    } else if (a === '--provider') {
      provider = args[++i];
    } else if (a === '--lock') {
      lockPath = args[++i];
    } else if (a === '--home') {
      home = args[++i];
    } else if (a === '--project') {
      project = args[++i];
    } else if (a === '--backup-dir') {
      backupDir = args[++i];
    } else if (a === '--offline') {
      offline = true;
    } else if (a === '--json') {
      json = true;
    } else if (a.startsWith('-')) {
      throw new Error(`Unknown flag: ${a}`);
    } else {
      skills.push(a);
    }
  }
  if (!mode) mode = 'check';
  return {
    mode,
    provider,
    offline,
    json,
    lockPath,
    home,
    project,
    backupDir,
    skills,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === 'check') {
    const res = await runCheck(opts);
    if (opts.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(
        `design-skills check (providers: ${res.providers.join(', ')}, skills: ${res.rows.length})`,
      );
      for (const r of res.rows) {
        console.log(
          `  ${r.status.padEnd(10)} ${r.name.padEnd(28)} lock=${r.lockedCommit} upstream=${r.upstreamCommit}`,
        );
        for (const msg of r.issues) console.log(`    ISSUE: ${msg}`);
        for (const msg of r.unverifiable) console.log(`    UNVERIFIED: ${msg}`);
        for (const file of r.openPaths) console.log(`    open: "${file}"`);
      }
      if (res.exitCode === EXIT_CODES.OK)
        console.log(
          'Result: OK. Hashes match the lock. Now open each file above before design work.',
        );
      else if (res.exitCode === EXIT_CODES.UNVERIFIABLE)
        console.log(
          'Result: COULD NOT VERIFY (upstream unreachable/rate-limited)',
        );
      else console.log('Result: ISSUES FOUND (missing/outdated/divergent)');
    }
    process.exitCode = res.exitCode;
    return;
  }

  const res = await runUpdate(opts);
  if (opts.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(
      `design-skills update (providers: ${res.providers.join(', ')}, backup: ${res.backupDir})`,
    );
    for (const r of res.results) {
      console.log(
        `  ${r.status.padEnd(15)} ${r.name.padEnd(28)} ${r.oldCommit} -> ${r.newCommit || 'RESTORED'}`,
      );
      if (r.error) console.log(`    ERROR: ${r.error}`);
      if (r.changedFiles.length > 0) {
        console.log('    Changed files:');
        for (const f of r.changedFiles) console.log(`      ${f}`);
      }
    }
  }
  process.exitCode = res.exitCode;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (err) {
    console.error(String(err?.message || err));
    process.exitCode = EXIT_CODES.ISSUE;
  }
}
