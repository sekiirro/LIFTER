/**
 * Lightweight LIFTER design preflight shared by Claude Code hooks, Codex hooks,
 * and the Pi project extension.
 *
 * Enforces on UI edits only (app/ and components/ *.css|*.scss|*.tsx|*.jsx,
 * plus design-system/**):
 *   1. At least one approved design skill was loaded in this session (evidence
 *      from tool calls/results in the transcript or Pi session branch).
 *   2. Loaded skill(s) match design-system/skills-lock.json by local LF hash.
 *   3. Upstream freshness is checked in parallel with a ~3s total deadline via
 *      a cache outside the repository (24h TTL for ok, 1h TTL for failures,
 *      tracked per repository); offline/errors report "could not verify" and
 *      never OK.
 *   4. When added text contains an exact design value (hex/rgb colour, px font
 *      size or line height, or a CSS custom property var(--...)), `design:value`
 *      must have run successfully in this session.
 *
 * Non-deny notes are emitted as top-level `systemMessage` without any
 * `permissionDecision`, so the hook never auto-approves or bypasses the
 * user's normal permission prompts.
 *
 * Exit codes when invoked as a hook CLI:
 *   0  allow (or structured JSON hookSpecificOutput deny for Claude/Codex)
 *   2  internal error (visible stderr message; never silently skipped)
 */
import { execFile } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFolderLF } from './design-skills.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = resolve(SCRIPT_DIR, '..');
export const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_FAILURE_TTL_MS = 60 * 60 * 1000;
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 3000;

const VALID_PROVIDERS = new Set(['claude', 'codex', 'pi']);
const UI_EXT_PATH_RE = /^(?:app|components)\/.+\.(?:css|scss|tsx|jsx)$/i;
const DESIGN_SYSTEM_PATH_RE = /^design-system\/.+$/i;

const HEX_COLOR_RE =
  /(?<!href=["']|to=["'])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;
const RGB_COLOR_RE = /\brgba?\s*\(/i;
const PX_TYPE_RE =
  /(?:font-size|fontSize|line-height|lineHeight)\s*[:=]\s*["'`]?\s*\d+(?:\.\d+)?px\b|(?:text|leading)-\[\d+(?:\.\d+)?px\]/i;
const CSS_VAR_RE = /var\(\s*--[a-z0-9-]+/i;
const DESIGN_VALUE_CMD_RE =
  /\b(?:npm\s+run(?:\s+-{1,2}[\w-]+)*\s+design:value|node\s+(?:["']?[^"'\s]*scripts[\\/])?design-value\.mjs)\b/i;

function toPosix(p) {
  return String(p || '').replaceAll('\\', '/');
}

export function getDefaultCachePath() {
  if (process.env.LIFTER_DESIGN_PREFLIGHT_CACHE) {
    return resolve(process.env.LIFTER_DESIGN_PREFLIGHT_CACHE);
  }
  const base =
    process.platform === 'win32' && process.env.LOCALAPPDATA
      ? process.env.LOCALAPPDATA
      : process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(base, 'lifter-design', 'upstream-check.json');
}

export function normalizeRepoRelative(filePath, repoRoot = DEFAULT_REPO_ROOT) {
  if (!filePath || typeof filePath !== 'string') return '';
  const cleaned = filePath.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return '';
  const abs = isAbsolute(cleaned)
    ? resolve(cleaned)
    : resolve(repoRoot, cleaned);
  const rel = toPosix(relative(resolve(repoRoot), abs));
  if (rel.startsWith('..') || isAbsolute(rel)) {
    return '';
  }
  return rel;
}

export function isUiFilePath(filePath, repoRoot = DEFAULT_REPO_ROOT) {
  const rel = normalizeRepoRelative(filePath, repoRoot);
  if (!rel) return false;
  return UI_EXT_PATH_RE.test(rel) || DESIGN_SYSTEM_PATH_RE.test(rel);
}

/**
 * Parse Codex apply_patch text into [{ path, addedText }].
 */
export function parseApplyPatch(patchText) {
  if (!patchText || typeof patchText !== 'string') return [];
  const files = [];
  let current = null;
  for (const line of patchText.split(/\r?\n/)) {
    const fileHeader = line.match(
      /^\*\*\* (?:Update File|Add File|Delete File|Move to):\s*(.+)$/,
    );
    if (fileHeader) {
      if (current) files.push(current);
      current = { path: fileHeader[1].trim(), addedLines: [] };
      continue;
    }
    if (/^\*\*\* End Patch/.test(line)) {
      if (current) files.push(current);
      current = null;
      continue;
    }
    if (current && line.startsWith('+') && !line.startsWith('+++')) {
      current.addedLines.push(line.slice(1));
    }
  }
  if (current) files.push(current);
  return files.map((f) => ({
    path: f.path,
    addedText: f.addedLines.join('\n'),
  }));
}

function unescapeJsString(raw) {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

/**
 * Extract embedded apply_patch blocks from Codex 0.179.0 custom `exec` JS code.
 */
function extractPatchesFromExecCode(code) {
  if (!code || typeof code !== 'string') return [];
  const patches = [];
  // Double/single-quoted JS string literals containing *** Begin Patch ... *** End Patch
  const quotedRe =
    /(["'])((?:\\.|(?!\1)[\s\S])*?\*\*\* Begin Patch[\s\S]*?\*\*\* End Patch(?:\\.|(?!\1)[\s\S])*?)\1/g;
  for (const m of code.matchAll(quotedRe)) {
    patches.push(unescapeJsString(m[2]));
  }
  // Template literals
  const tplRe =
    /`((?:\\.|[^`])*?\*\*\* Begin Patch[\s\S]*?\*\*\* End Patch(?:\\.|[^`])*?)`/g;
  for (const m of code.matchAll(tplRe)) {
    patches.push(unescapeJsString(m[1]));
  }
  // Raw fallback if already unescaped
  if (patches.length === 0 && code.includes('*** Begin Patch')) {
    patches.push(code);
  }
  return patches;
}

/**
 * Extract shell commands from Codex 0.179.0 `exec` JS code calling
 * `tools.exec_command({ cmd: "..." })` (optionally wrapped in `[label, ...]`).
 */
export function extractCodexExecCommands(code) {
  if (!code || typeof code !== 'string') return [];
  const calls = [];
  const re =
    /tools\.exec_command\s*\(\s*\{[\s\S]*?(?:\bcmd\b|\bcommand\b)\s*:\s*(["'`])((?:\\.|(?!\1)[\s\S])*?)\1/g;
  for (const m of code.matchAll(re)) {
    calls.push(unescapeJsString(m[2]));
  }
  return calls;
}

function diffAddedLines(oldText, newText) {
  if (!newText || typeof newText !== 'string') return '';
  if (!oldText || typeof oldText !== 'string') return newText;
  const oldLines = new Set(oldText.split(/\r?\n/));
  return newText
    .split(/\r?\n/)
    .filter((line) => !oldLines.has(line))
    .join('\n');
}

/**
 * Normalize a Claude, Codex, or Pi tool call into [{ path, addedText }].
 */
export function extractEdits(
  toolName,
  toolInput,
  repoRoot = DEFAULT_REPO_ROOT,
) {
  const input = toolInput && typeof toolInput === 'object' ? toolInput : {};
  const name = String(toolName || '').toLowerCase();

  if (name === 'apply_patch') {
    const patch =
      typeof toolInput === 'string'
        ? toolInput
        : input.command || input.patch || input.input || '';
    return parseApplyPatch(String(patch)).filter((e) =>
      isUiFilePath(e.path, repoRoot),
    );
  }

  if (name === 'exec') {
    const code =
      typeof toolInput === 'string'
        ? toolInput
        : input.command || input.input || input.code || '';
    const patches = extractPatchesFromExecCode(String(code));
    return patches
      .flatMap((p) => parseApplyPatch(p))
      .filter((e) => isUiFilePath(e.path, repoRoot));
  }

  const filePath = input.file_path || input.path || input.filePath || '';
  if (!isUiFilePath(filePath, repoRoot)) return [];

  if (name === 'write' || name === 'create_file') {
    return [{ path: filePath, addedText: String(input.content || '') }];
  }

  if (name === 'multiedit') {
    const edits = Array.isArray(input.edits) ? input.edits : [];
    const addedText = edits
      .map((e) =>
        diffAddedLines(e.old_string ?? e.oldText, e.new_string ?? e.newText),
      )
      .join('\n');
    return [{ path: filePath, addedText }];
  }

  if (name === 'edit') {
    if (Array.isArray(input.edits)) {
      const addedText = input.edits
        .map((e) =>
          diffAddedLines(e.oldText ?? e.old_string, e.newText ?? e.new_string),
        )
        .join('\n');
      return [{ path: filePath, addedText }];
    }
    return [
      {
        path: filePath,
        addedText: diffAddedLines(
          input.old_string ?? input.oldText,
          input.new_string ?? input.newText,
        ),
      },
    ];
  }

  return [];
}

/**
 * Detect exact design values in added text only.
 * Returns array of matched categories (empty if none).
 */
export function findExactDesignValues(addedText) {
  if (!addedText || typeof addedText !== 'string') return [];
  const hits = [];
  if (HEX_COLOR_RE.test(addedText)) hits.push('hex colour');
  if (RGB_COLOR_RE.test(addedText)) hits.push('rgb colour');
  if (PX_TYPE_RE.test(addedText)) hits.push('px font size/line height');
  if (CSS_VAR_RE.test(addedText)) hits.push('design token variable');
  return hits;
}

export function loadLock(repoRoot = DEFAULT_REPO_ROOT) {
  const lockPath = join(repoRoot, 'design-system', 'skills-lock.json');
  const raw = readFileSync(lockPath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.skills)) {
    throw new Error(`Invalid skills lock file: ${lockPath}`);
  }
  return parsed;
}

function matchSkillInPath(filePath, skillNames) {
  const norm = toPosix(filePath).toLowerCase();
  if (!norm.endsWith('/skill.md')) return null;
  const parts = norm.split('/');
  if (parts.length < 2) return null;
  const folder = parts[parts.length - 2];
  return skillNames.find((s) => s.toLowerCase() === folder) || null;
}

function matchSkillsInCommand(command, skillNames) {
  if (!command || typeof command !== 'string') return [];
  const norm = toPosix(command).toLowerCase();
  if (!norm.includes('skill.md')) return [];
  const matched = [];
  for (const name of skillNames) {
    if (norm.includes(`/${name.toLowerCase()}/skill.md`)) {
      matched.push(name);
    }
  }
  return matched;
}

/**
 * Determine whether a Codex tool output represents a failure using ONLY
 * structured exit_code fields or wrapper header lines before command output.
 * Never scans the command output body so SKILL.md prose (e.g. "status 404" or
 * "exit code 1") cannot cause false failures.
 */
function parseCodexOutputError(rawOutput) {
  if (typeof rawOutput === 'string') {
    try {
      const parsed = JSON.parse(rawOutput);
      if (typeof parsed?.exit_code === 'number') return parsed.exit_code !== 0;
      if (typeof parsed?.metadata?.exit_code === 'number') {
        return parsed.metadata.exit_code !== 0;
      }
    } catch {
      // Plain text wrapper: inspect only header lines before Output:
      const header = rawOutput.split(/\r?\nOutput:\r?\n/i)[0] || '';
      const firstLines = header.split(/\r?\n/).slice(0, 3).join('\n');
      if (/^Script failed\b/i.test(firstLines.trim())) return true;
      if (/^Process exited with code [1-9]\d*/im.test(firstLines)) return true;
    }
    return false;
  }

  if (Array.isArray(rawOutput)) {
    const texts = rawOutput
      .map((item) => (typeof item === 'string' ? item : item?.text || ''))
      .filter(Boolean);
    if (texts.length === 0) return false;
    // Codex 0.179.0 custom_tool_call_output puts wrapper status in items[0].
    const header = texts[0].split(/\r?\nOutput:\r?\n/i)[0] || '';
    const headerLines = header.split(/\r?\n/).slice(0, 3).join('\n');
    if (/^Script failed\b/i.test(headerLines.trim())) return true;
    if (/^Process exited with code [1-9]\d*/im.test(headerLines)) return true;

    // Inspect structured exit_code only for the single-result wrapper form.
    if (texts.length === 2) {
      try {
        const item = JSON.parse(texts[1]);
        if (typeof item?.exit_code === 'number') return item.exit_code !== 0;
        if (typeof item?.metadata?.exit_code === 'number') {
          return item.metadata.exit_code !== 0;
        }
      } catch {
        // Non-JSON body; rely on header only.
      }
    }
    return false;
  }

  if (rawOutput && typeof rawOutput === 'object') {
    if (typeof rawOutput.exit_code === 'number') {
      return rawOutput.exit_code !== 0;
    }
    if (typeof rawOutput.metadata?.exit_code === 'number') {
      return rawOutput.metadata.exit_code !== 0;
    }
  }
  return false;
}

/**
 * For Codex `custom_tool_call_output` arrays containing labeled results
 * (e.g. `["skills", { exit_code: 0, output: "..." }]`), return a Map of
 * label -> exit_code when present.
 */
function parseCodexLabeledExitCodes(rawOutput) {
  const map = new Map();
  if (!Array.isArray(rawOutput)) return map;
  for (let i = 1; i < rawOutput.length; i++) {
    const text =
      typeof rawOutput[i] === 'string'
        ? rawOutput[i]
        : rawOutput[i]?.text || '';
    if (!text.startsWith('[')) continue;
    try {
      const pair = JSON.parse(text);
      if (
        Array.isArray(pair) &&
        typeof pair[0] === 'string' &&
        pair[1] &&
        typeof pair[1] === 'object' &&
        typeof pair[1].exit_code === 'number'
      ) {
        map.set(pair[0], pair[1].exit_code);
      }
    } catch {
      // Ignore non-JSON bodies.
    }
  }
  return map;
}

/**
 * Extract verified session evidence from a Claude or Codex JSONL transcript.
 * Returns { loadedSkills: Set<string>, designValueRan: boolean }.
 */
export function scanTranscriptEvidence(transcriptPath, approvedSkillNames) {
  const loadedSkills = new Set();
  let designValueRan = false;
  if (!transcriptPath || !existsSync(transcriptPath)) {
    return { loadedSkills, designValueRan };
  }

  const pendingCalls = new Map();
  const raw = readFileSync(transcriptPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }

    // Claude Code transcript format: rely solely on explicit block.is_error.
    const content = obj?.message?.content;
    if (Array.isArray(content)) {
      for (const block of content) {
        if (!block || typeof block !== 'object') continue;
        if (block.type === 'tool_use' && block.id) {
          pendingCalls.set(block.id, {
            kind: 'claude',
            name: String(block.name || ''),
            input: block.input || {},
          });
        } else if (block.type === 'tool_result' && block.tool_use_id) {
          const call = pendingCalls.get(block.tool_use_id);
          if (!call) continue;
          if (block.is_error === true) continue;
          recordSuccessfulCall(
            call.name,
            call.input,
            approvedSkillNames,
            loadedSkills,
            () => {
              designValueRan = true;
            },
          );
        }
      }
    }

    // Codex rollout format: function_call / custom_tool_call (incl. `exec`).
    const payload = obj?.payload || obj;
    if (
      payload &&
      (payload.type === 'function_call' ||
        payload.type === 'custom_tool_call') &&
      payload.call_id
    ) {
      let args = payload.arguments ?? payload.input ?? {};
      const rawArgs = typeof args === 'string' ? args : '';
      if (typeof args === 'string') {
        try {
          args = JSON.parse(args);
        } catch {
          args = { command: args };
        }
      }
      pendingCalls.set(payload.call_id, {
        kind: 'codex',
        name: String(payload.name || ''),
        input: args,
        rawArgs,
      });
    } else if (
      payload &&
      (payload.type === 'function_call_output' ||
        payload.type === 'custom_tool_call_output') &&
      payload.call_id
    ) {
      const call = pendingCalls.get(payload.call_id);
      if (!call) continue;
      if (parseCodexOutputError(payload.output)) continue;

      if (call.name.toLowerCase() === 'exec') {
        const code =
          call.rawArgs ||
          String(call.input?.command || call.input?.input || '');
        const exitMap = parseCodexLabeledExitCodes(payload.output);
        const commands = extractCodexExecCommands(code);
        for (const cmd of commands) {
          // If the script had labeled exit codes and ALL recorded non-zero, skip.
          if (exitMap.size > 0 && [...exitMap.values()].every((c) => c !== 0)) {
            continue;
          }
          if (DESIGN_VALUE_CMD_RE.test(cmd)) {
            // When a single labeled call exists for design:value, honour its exit code.
            const dvExit = [...exitMap.entries()].find(([label]) =>
              /value|token|exact/i.test(label),
            )?.[1];
            if (dvExit === undefined || dvExit === 0) {
              designValueRan = true;
            }
          }
          for (const s of matchSkillsInCommand(cmd, approvedSkillNames)) {
            loadedSkills.add(s);
          }
        }
        continue;
      }

      recordSuccessfulCall(
        call.name,
        call.input,
        approvedSkillNames,
        loadedSkills,
        () => {
          designValueRan = true;
        },
      );
    }
  }

  return { loadedSkills, designValueRan };
}

/**
 * Extract verified session evidence from a Pi SessionManager branch array.
 * Relies solely on explicit `msg.isError`.
 */
export function scanPiBranchEvidence(branchEntries, approvedSkillNames) {
  const loadedSkills = new Set();
  let designValueRan = false;
  if (!Array.isArray(branchEntries)) {
    return { loadedSkills, designValueRan };
  }

  const pendingCalls = new Map();
  for (const entry of branchEntries) {
    const msg = entry?.message || entry;
    if (!msg || typeof msg !== 'object') continue;
    if (msg.role === 'assistant' && Array.isArray(msg.content)) {
      for (const block of msg.content) {
        if (block?.type === 'toolCall' && block.id) {
          pendingCalls.set(block.id, {
            name: String(block.name || ''),
            input: block.arguments || {},
          });
        }
      }
    } else if (msg.role === 'toolResult' && msg.toolCallId) {
      const call = pendingCalls.get(msg.toolCallId);
      if (!call) continue;
      if (msg.isError === true) continue;
      recordSuccessfulCall(
        call.name,
        call.input,
        approvedSkillNames,
        loadedSkills,
        () => {
          designValueRan = true;
        },
      );
    }
  }
  return { loadedSkills, designValueRan };
}

export function recordSuccessfulCall(
  toolName,
  toolInput,
  approvedSkillNames,
  loadedSkills,
  onDesignValue,
) {
  const name = String(toolName || '').toLowerCase();
  const input = toolInput && typeof toolInput === 'object' ? toolInput : {};

  if (name === 'skill') {
    const requested = String(input.skill || input.name || '').trim();
    const match = approvedSkillNames.find(
      (s) => s.toLowerCase() === requested.toLowerCase(),
    );
    if (match) loadedSkills.add(match);
    return;
  }

  if (name === 'read' || name === 'read_file') {
    const p = input.file_path || input.path || input.Path || '';
    const match = matchSkillInPath(p, approvedSkillNames);
    if (match) loadedSkills.add(match);
    return;
  }

  if (
    name === 'bash' ||
    name === 'shell' ||
    name === 'shell_command' ||
    name === 'exec_command' ||
    name === 'run_command'
  ) {
    const cmd = String(
      input.command || input.cmd || input.CommandLine || '',
    ).trim();
    if (!cmd) return;
    if (DESIGN_VALUE_CMD_RE.test(cmd)) onDesignValue();
    for (const s of matchSkillsInCommand(cmd, approvedSkillNames)) {
      loadedSkills.add(s);
    }
  }
}

export function getSkillDirForProvider(
  provider,
  skillName,
  repoRoot = DEFAULT_REPO_ROOT,
  home = homedir(),
) {
  if (provider === 'claude') {
    return join(home, '.claude', 'skills', skillName);
  }
  if (provider === 'codex') {
    return join(home, '.agents', 'skills', skillName);
  }
  const projPath = join(repoRoot, '.agents', 'skills', skillName);
  return existsSync(projPath)
    ? projPath
    : join(home, '.agents', 'skills', skillName);
}

function readCache(cachePath) {
  try {
    if (!existsSync(cachePath)) return null;
    const raw = readFileSync(cachePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCacheAtomic(cachePath, data) {
  const dir = dirname(cachePath);
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.tmp-${process.pid}-${Date.now()}.json`);
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmp, cachePath);
}

function defaultCheckRepoHead(repoUrl, timeoutMs) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = execFile(
      'git',
      ['ls-remote', repoUrl, 'HEAD'],
      {
        encoding: 'utf8',
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      },
      (err, stdout) => {
        if (err) {
          rejectPromise(err);
          return;
        }
        const sha = String(stdout || '')
          .trim()
          .split(/\s+/)[0];
        if (!/^[a-f0-9]{40}$/.test(sha)) {
          rejectPromise(new Error('invalid ls-remote output'));
          return;
        }
        resolvePromise(sha);
      },
    );
    child.unref?.();
  });
}

/**
 * Check upstream freshness for loaded skills in parallel under a shared
 * total wall-clock deadline (~3s). Per-repository cache TTL: 24h for
 * successes, 1h for failures.
 * Returns { status: 'ok'|'unverifiable', message: string|null }.
 */
export async function checkUpstreamCached(skills, options = {}) {
  const cachePath = options.cachePath || getDefaultCachePath();
  const okTtlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  const failTtlMs = options.failureTtlMs ?? DEFAULT_FAILURE_TTL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_UPSTREAM_TIMEOUT_MS;
  const now = options.now ?? Date.now();
  const checkHead = options.checkRepoHead || defaultCheckRepoHead;

  const cached = readCache(cachePath);
  const repoState = { ...(cached?.repos || {}) };
  const repos = [...new Set(skills.map((s) => s.repository))];

  const staleRepos = repos.filter((repo) => {
    const entry = repoState[repo];
    if (!entry || typeof entry.checkedAt !== 'number') return true;
    const ttl = entry.ok ? okTtlMs : failTtlMs;
    return now - entry.checkedAt >= ttl;
  });

  if (staleRepos.length > 0) {
    let deadlineTimer = null;
    const deadlinePromise = new Promise((resolveDeadline) => {
      deadlineTimer = setTimeout(() => resolveDeadline('deadline'), timeoutMs);
    });
    const checks = Promise.all(
      staleRepos.map(async (repo) => {
        const sample = skills.find((s) => s.repository === repo);
        const repoUrl = sample?.repoUrl || `https://github.com/${repo}.git`;
        try {
          const sha = await Promise.race([
            Promise.resolve().then(() => checkHead(repoUrl, timeoutMs)),
            deadlinePromise.then(() => {
              const err = new Error('deadline');
              err.code = 'ETIMEDOUT';
              throw err;
            }),
          ]);
          repoState[repo] = { ok: true, head: sha, checkedAt: now };
        } catch (err) {
          repoState[repo] = {
            ok: false,
            error:
              err?.code === 'ETIMEDOUT' || err?.killed
                ? 'timeout'
                : 'unreachable',
            checkedAt: now,
          };
        }
      }),
    );
    await checks;
    if (deadlineTimer) clearTimeout(deadlineTimer);
    writeCacheAtomic(cachePath, { repos: repoState });
  }

  const unverifiable = [];
  const headMoved = [];
  for (const skill of skills) {
    const entry = repoState[skill.repository];
    if (!entry || !entry.ok) {
      unverifiable.push(`${skill.name} (${entry?.error || 'offline'})`);
    } else if (skill.repoHeadCommit && entry.head !== skill.repoHeadCommit) {
      headMoved.push(skill.name);
    }
  }

  if (unverifiable.length > 0) {
    return {
      status: 'unverifiable',
      message: `Upstream skill check: could not verify (${unverifiable.join(', ')}). Run npm run design:skills:check when online.`,
    };
  }
  if (headMoved.length > 0) {
    return {
      status: 'unverifiable',
      message: `Upstream repo moved for ${headMoved.join(', ')}; could not verify skill path without check. Run npm run design:skills:check.`,
    };
  }
  return { status: 'ok', message: null };
}

function lstatExists(p) {
  try {
    return Boolean(lstatSync(p));
  } catch {
    return false;
  }
}

/**
 * Evaluate preflight for one tool call.
 * Returns { decision: 'allow'|'deny', reason?: string, note?: string|null }.
 */
export async function evaluatePreflight({
  provider,
  toolName,
  toolInput,
  evidence,
  repoRoot = DEFAULT_REPO_ROOT,
  home = homedir(),
  cachePath = getDefaultCachePath(),
  ttlMs = DEFAULT_CACHE_TTL_MS,
  failureTtlMs = DEFAULT_FAILURE_TTL_MS,
  timeoutMs = DEFAULT_UPSTREAM_TIMEOUT_MS,
  now = Date.now(),
  checkRepoHead = defaultCheckRepoHead,
}) {
  if (!VALID_PROVIDERS.has(provider)) {
    throw new Error(`Invalid provider: ${provider}`);
  }
  const edits = extractEdits(toolName, toolInput, repoRoot);
  if (edits.length === 0) {
    return { decision: 'allow', skipped: true };
  }

  const lock = loadLock(repoRoot);
  const loaded = [...(evidence?.loadedSkills || [])];
  if (loaded.length === 0) {
    return {
      decision: 'deny',
      reason:
        `LIFTER design preflight blocked UI edit (${edits.map((e) => e.path).join(', ')}): no approved design skill was loaded in this session.\n` +
        `Run: npm run design:skills:check -- --provider ${provider} <skill...> and open every SKILL.md path it prints.`,
    };
  }

  const loadedRecords = [];
  for (const skillName of loaded) {
    const skill = lock.skills.find((s) => s.name === skillName);
    if (!skill) continue;
    const skillDir = getSkillDirForProvider(
      provider,
      skillName,
      repoRoot,
      home,
    );
    if (!lstatExists(skillDir)) {
      return {
        decision: 'deny',
        reason:
          `LIFTER design preflight blocked UI edit: skill "${skillName}" is missing at ${skillDir}.\n` +
          `Run: npm run design:skills:update -- --provider ${provider} ${skillName}`,
      };
    }
    const { folderHash } = hashFolderLF(skillDir);
    if (folderHash !== skill.contentHash) {
      return {
        decision: 'deny',
        reason:
          `LIFTER design preflight blocked UI edit: skill "${skillName}" hash diverges from design-system/skills-lock.json.\n` +
          `Run: npm run design:skills:update -- --provider ${provider} ${skillName}`,
      };
    }
    loadedRecords.push(skill);
  }

  const exactHits = [
    ...new Set(edits.flatMap((e) => findExactDesignValues(e.addedText))),
  ];
  if (exactHits.length > 0 && !evidence?.designValueRan) {
    return {
      decision: 'deny',
      reason:
        `LIFTER design preflight blocked UI edit adding exact design value(s) (${exactHits.join(', ')}) before running design:value in this session.\n` +
        `Run: npm run design:value -- <role or token name>`,
    };
  }

  const upstream = await checkUpstreamCached(loadedRecords, {
    cachePath,
    ttlMs,
    failureTtlMs,
    timeoutMs,
    now,
    checkRepoHead,
  });
  return {
    decision: 'allow',
    note: upstream.status === 'ok' ? null : upstream.message,
  };
}

/**
 * Format hook stdout JSON. Notes NEVER include permissionDecision so they
 * cannot auto-approve or bypass the user's normal permission prompts.
 */
export function formatHookOutput(res) {
  if (res.decision === 'deny') {
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: res.reason,
      },
    });
  }
  if (res.note) {
    return JSON.stringify({ systemMessage: res.note });
  }
  return '';
}

function parseProviderArg(argv) {
  const idx = argv.indexOf('--provider');
  if (idx === -1 || !argv[idx + 1]) {
    throw new Error(
      'Usage: node scripts/design-preflight.mjs --provider <claude|codex|pi>',
    );
  }
  const provider = argv[idx + 1];
  if (!VALID_PROVIDERS.has(provider)) {
    throw new Error(`Invalid provider "${provider}"`);
  }
  return provider;
}

function readStdinSync() {
  return readFileSync(0, 'utf8');
}

async function main() {
  const provider = parseProviderArg(process.argv.slice(2));
  const raw = readStdinSync();
  if (!raw.trim()) {
    throw new Error('Empty hook payload on stdin');
  }
  const payload = JSON.parse(raw);
  const repoRoot = DEFAULT_REPO_ROOT;
  const toolName = payload.tool_name || payload.toolName || '';
  const toolInput = payload.tool_input || payload.toolInput || {};

  // Fast exit for non-UI edits before loading lock or transcript.
  if (extractEdits(toolName, toolInput, repoRoot).length === 0) {
    process.exitCode = 0;
    return;
  }

  const lock = loadLock(repoRoot);
  const approvedNames = lock.skills.map((s) => s.name);
  const evidence = scanTranscriptEvidence(
    payload.transcript_path,
    approvedNames,
  );
  const res = await evaluatePreflight({
    provider,
    toolName,
    toolInput,
    evidence,
    repoRoot,
  });

  const out = formatHookOutput(res);
  if (out) {
    process.stdout.write(out + '\n');
  }
  process.exitCode = 0;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (err) {
    process.stderr.write(`[design-preflight error] ${err?.message || err}\n`);
    process.exitCode = 2;
  }
}
