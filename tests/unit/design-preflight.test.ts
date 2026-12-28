import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkUpstreamCached,
  evaluatePreflight,
  extractCodexExecCommands,
  extractEdits,
  findExactDesignValues,
  formatHookOutput,
  isUiFilePath,
  parseApplyPatch,
  scanPiBranchEvidence,
  scanTranscriptEvidence,
} from '../../scripts/design-preflight.mjs';
import { hashFolderLF } from '../../scripts/design-skills.mjs';

// These tests start real programs. On a busy computer that alone can take longer than the 5 s meant for a unit test.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const tempDirs: string[] = [];

function makeSandbox() {
  const root = mkdtempSync(join(tmpdir(), 'lifter-preflight-test-'));
  tempDirs.push(root);
  const home = join(root, 'home');
  const repo = join(root, 'repo');
  const cachePath = join(root, 'cache', 'upstream.json');
  const skillName = 'baseline-ui';
  const skillContent = '---\nname: baseline-ui\n---\n\n# Baseline UI\n';
  const ga = join(home, '.agents', 'skills', skillName);
  const gc = join(home, '.claude', 'skills', skillName);
  const pa = join(repo, '.agents', 'skills', skillName);
  for (const dir of [ga, gc, pa]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), skillContent, 'utf8');
  }
  const { folderHash } = hashFolderLF(ga);
  mkdirSync(join(repo, 'design-system'), { recursive: true });
  writeFileSync(
    join(repo, 'design-system', 'skills-lock.json'),
    JSON.stringify({
      schemaVersion: 1,
      skills: [
        {
          name: skillName,
          repository: 'ibelick/skills',
          repoUrl: 'https://github.com/ibelick/skills',
          path: 'skills/baseline-ui',
          commit: '1111111111111111111111111111111111111111',
          repoHeadCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          contentHash: folderHash,
        },
      ],
    }),
    'utf8',
  );
  return { root, home, repo, cachePath, skillName, ga, gc, pa, folderHash };
}

function writeJsonl(filePath: string, lines: unknown[]) {
  writeFileSync(
    filePath,
    lines.map((l) => JSON.stringify(l)).join('\n') + '\n',
    'utf8',
  );
}

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('design-preflight helpers', () => {
  it('classifies UI file paths and skips everything else', () => {
    const repo = resolve('D:/wt/lifter-lab');
    expect(isUiFilePath('app/page.tsx', repo)).toBe(true);
    expect(isUiFilePath('components/ui/Button.jsx', repo)).toBe(true);
    expect(isUiFilePath('app/design/tokens.css', repo)).toBe(true);
    expect(isUiFilePath('design-system/tokens.source.mjs', repo)).toBe(true);
    expect(isUiFilePath(join(repo, 'app', 'globals.css'), repo)).toBe(true);

    expect(isUiFilePath('lib/auth.ts', repo)).toBe(false);
    expect(isUiFilePath('scripts/design-value.mjs', repo)).toBe(false);
    expect(isUiFilePath('app/api/health/route.ts', repo)).toBe(false);
    expect(isUiFilePath('docs/lifter-design/DESIGN.md', repo)).toBe(false);
  });

  it('parses Codex apply_patch and exec-wrapped apply_patch added lines per file', () => {
    const patch = [
      '*** Begin Patch',
      '*** Update File: app/demo.css',
      '@@',
      ' .box {',
      '-  color: red;',
      '+  color: #0071e3;',
      ' }',
      '*** Update File: README.md',
      '+hello',
      '*** End Patch',
    ].join('\n');
    expect(parseApplyPatch(patch)).toEqual([
      { path: 'app/demo.css', addedText: '  color: #0071e3;' },
      { path: 'README.md', addedText: 'hello' },
    ]);
    const repo = resolve('D:/wt/lifter-lab');
    expect(extractEdits('apply_patch', { command: patch }, repo)).toEqual([
      { path: 'app/demo.css', addedText: '  color: #0071e3;' },
    ]);
    // Trimmed neutral sample matching Codex 0.179.0 custom_tool_call `exec`
    const execCode = `const patch = ${JSON.stringify(patch)};\ntext(await tools.apply_patch(patch));`;
    expect(extractEdits('exec', { input: execCode }, repo)).toEqual([
      { path: 'app/demo.css', addedText: '  color: #0071e3;' },
    ]);
  });

  it('never sets permissionDecision when emitting a non-deny note', () => {
    const noteOut = formatHookOutput({
      decision: 'allow',
      note: 'Upstream skill check: could not verify.',
    });
    const parsed = JSON.parse(noteOut);
    expect(parsed.systemMessage).toContain('could not verify');
    expect(parsed.hookSpecificOutput).toBeUndefined();
    expect(noteOut).not.toContain('permissionDecision');
    expect(formatHookOutput({ decision: 'allow', note: null })).toBe('');
  });

  it('detects exact design values in added text', () => {
    expect(findExactDesignValues('color: #0071e3;')).toContain('hex colour');
    expect(findExactDesignValues('background: rgb(0 0 0 / 0.5);')).toContain(
      'rgb colour',
    );
    expect(findExactDesignValues('font-size: 14px;')).toContain(
      'px font size/line height',
    );
    expect(findExactDesignValues('className="leading-[22px]"')).toContain(
      'px font size/line height',
    );
    expect(findExactDesignValues('color: var(--tint-fill);')).toContain(
      'design token variable',
    );
    expect(findExactDesignValues('<a href="#add">Top</a>')).toEqual([]);
    expect(findExactDesignValues('export const label = "Hello";')).toEqual([]);
  });

  it('ignores failure words inside SKILL.md bodies across all 30 approved skills', () => {
    const sb = makeSandbox();
    const lock = JSON.parse(
      readFileSync('design-system/skills-lock.json', 'utf8'),
    );
    const names = lock.skills.map((s: { name: string }) => s.name);
    const transcript = join(sb.root, 'all-skills.jsonl');
    const lines: unknown[] = [];

    // Synthetic body mentioning status 404 and exit code 1 with explicit ok flag.
    lines.push({
      message: {
        content: [
          {
            type: 'tool_use',
            id: 'synth-1',
            name: 'Read',
            input: { file_path: 'C:/skills/baseline-ui/SKILL.md' },
          },
        ],
      },
    });
    lines.push({
      message: {
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'synth-1',
            is_error: false,
            content: 'Example error: status 404 or exit code 1 in docs.',
          },
        ],
      },
    });

    // Exercise real text of every installed approved SKILL.md file.
    for (const name of names) {
      const p = join(homedir(), '.agents', 'skills', name, 'SKILL.md');
      if (!existsSync(p)) continue;
      const body = readFileSync(p, 'utf8');
      lines.push({
        message: {
          content: [
            {
              type: 'tool_use',
              id: `u-${name}`,
              name: 'Read',
              input: { file_path: p },
            },
          ],
        },
      });
      lines.push({
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: `u-${name}`,
              is_error: false,
              content: body,
            },
          ],
        },
      });
    }
    writeJsonl(transcript, lines);
    const ev = scanTranscriptEvidence(transcript, names);
    for (const name of names) {
      const p = join(homedir(), '.agents', 'skills', name, 'SKILL.md');
      if (existsSync(p)) {
        expect(ev.loadedSkills.has(name)).toBe(true);
      }
    }
  });

  it('requires successful Skill/Read/Bash tool results in Claude transcript', () => {
    const sb = makeSandbox();
    const transcript = join(sb.root, 'claude.jsonl');
    writeJsonl(transcript, [
      {
        message: {
          content: [
            {
              type: 'tool_use',
              id: 'u1',
              name: 'Skill',
              input: { skill: 'baseline-ui' },
            },
          ],
        },
      },
      {
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'u1',
              is_error: true,
              content: 'failed',
            },
          ],
        },
      },
    ]);
    expect(
      scanTranscriptEvidence(transcript, ['baseline-ui']).loadedSkills.size,
    ).toBe(0);

    writeJsonl(transcript, [
      {
        message: {
          content: [
            {
              type: 'tool_use',
              id: 'u2',
              name: 'Skill',
              input: { skill: 'baseline-ui' },
            },
            {
              type: 'tool_use',
              id: 'u3',
              name: 'Bash',
              input: { command: 'npm run design:value -- tint-fill' },
            },
          ],
        },
      },
      {
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'u2',
              is_error: false,
              content: 'ok',
            },
            {
              type: 'tool_result',
              tool_use_id: 'u3',
              is_error: false,
              content: 'tint-fill = #0071E3 (status 404 note ignored)',
            },
          ],
        },
      },
    ]);
    const ev = scanTranscriptEvidence(transcript, ['baseline-ui']);
    expect([...ev.loadedSkills]).toEqual(['baseline-ui']);
    expect(ev.designValueRan).toBe(true);
  });

  it('parses real Codex 0.179.0 custom_tool_call exec and Pi branch formats', () => {
    const sb = makeSandbox();
    const codexLog = join(sb.root, 'codex.jsonl');
    const execCode = [
      'const skill = await tools.exec_command({ cmd: "Get-Content \'C:/skills/baseline-ui/SKILL.md\'" });',
      'const exact = await tools.exec_command({ cmd: "npm run design:value -- tint-fill" });',
      'text(["skill", skill]);',
      'text(["exact", exact]);',
    ].join('\n');
    expect(extractCodexExecCommands(execCode)).toEqual([
      "Get-Content 'C:/skills/baseline-ui/SKILL.md'",
      'npm run design:value -- tint-fill',
    ]);

    // Trimmed neutral sample matching Codex 0.179.0 custom_tool_call_output array
    writeJsonl(codexLog, [
      {
        payload: {
          type: 'custom_tool_call',
          call_id: 'c1',
          name: 'exec',
          input: execCode,
        },
      },
      {
        payload: {
          type: 'custom_tool_call_output',
          call_id: 'c1',
          output: [
            {
              type: 'input_text',
              text: 'Script completed\nWall time 1.1 seconds\nOutput:\n',
            },
            {
              type: 'input_text',
              text: JSON.stringify([
                'skill',
                {
                  exit_code: 0,
                  output: '# Baseline UI\nNote: exit code 1 example',
                },
              ]),
            },
            {
              type: 'input_text',
              text: JSON.stringify([
                'exact',
                { exit_code: 0, output: 'tint-fill = "#0071E3"' },
              ]),
            },
          ],
        },
      },
      // Failed single-command exec must NOT count as design:value success
      {
        payload: {
          type: 'custom_tool_call',
          call_id: 'c2',
          name: 'exec',
          input:
            'text(await tools.exec_command({ cmd: "npm run design:value -- nope" }));',
        },
      },
      {
        payload: {
          type: 'custom_tool_call_output',
          call_id: 'c2',
          output: [
            {
              type: 'input_text',
              text: 'Script completed\nWall time 0.5 seconds\nOutput:\n',
            },
            {
              type: 'input_text',
              text: JSON.stringify({ exit_code: 1, output: 'No match.' }),
            },
          ],
        },
      },
    ]);
    const codexEv = scanTranscriptEvidence(codexLog, ['baseline-ui']);
    expect([...codexEv.loadedSkills]).toEqual(['baseline-ui']);
    expect(codexEv.designValueRan).toBe(true);

    // Failed labeled exact check must not flip designValueRan
    const codexFailLog = join(sb.root, 'codex-fail.jsonl');
    writeJsonl(codexFailLog, [
      {
        payload: {
          type: 'custom_tool_call',
          call_id: 'c3',
          name: 'exec',
          input:
            'text(await tools.exec_command({ cmd: "npm run design:value -- nope" }));',
        },
      },
      {
        payload: {
          type: 'custom_tool_call_output',
          call_id: 'c3',
          output: [
            {
              type: 'input_text',
              text: 'Script completed\nWall time 0.5 seconds\nOutput:\n',
            },
            {
              type: 'input_text',
              text: JSON.stringify({ exit_code: 1, output: 'No match.' }),
            },
          ],
        },
      },
    ]);
    expect(
      scanTranscriptEvidence(codexFailLog, ['baseline-ui']).designValueRan,
    ).toBe(false);

    const branch = [
      {
        type: 'message',
        message: {
          role: 'assistant',
          content: [
            {
              type: 'toolCall',
              id: 'p1',
              name: 'read',
              arguments: {
                path: 'D:/wt/lifter-lab/.agents/skills/baseline-ui/SKILL.md',
              },
            },
            {
              type: 'toolCall',
              id: 'p2',
              name: 'bash',
              arguments: { command: 'npm run design:value -- buttonPrimary' },
            },
          ],
        },
      },
      {
        type: 'message',
        message: {
          role: 'toolResult',
          toolCallId: 'p1',
          toolName: 'read',
          isError: false,
          content: [{ type: 'text', text: '# Baseline UI (status 404 note)' }],
        },
      },
      {
        type: 'message',
        message: {
          role: 'toolResult',
          toolCallId: 'p2',
          toolName: 'bash',
          isError: false,
          content: [{ type: 'text', text: 'type role buttonPrimary' }],
        },
      },
    ];
    const piEv = scanPiBranchEvidence(branch, ['baseline-ui']);
    expect([...piEv.loadedSkills]).toEqual(['baseline-ui']);
    expect(piEv.designValueRan).toBe(true);
  });

  it('denies unloaded UI edit, divergent hash, and unverified exact values; uses per-repo 24h/1h cache TTL', async () => {
    const sb = makeSandbox();
    const denyNoSkill = await evaluatePreflight({
      provider: 'claude',
      toolName: 'Edit',
      toolInput: {
        file_path: 'components/Demo.tsx',
        old_string: 'a',
        new_string: 'b',
      },
      evidence: { loadedSkills: new Set(), designValueRan: false },
      repoRoot: sb.repo,
      home: sb.home,
      cachePath: sb.cachePath,
    });
    expect(denyNoSkill.decision).toBe('deny');
    expect(denyNoSkill.reason).toContain(
      'npm run design:skills:check -- --provider claude',
    );

    const denyExact = await evaluatePreflight({
      provider: 'claude',
      toolName: 'Edit',
      toolInput: {
        file_path: 'components/Demo.tsx',
        old_string: 'color: inherit;',
        new_string: 'color: #0071e3;',
      },
      evidence: {
        loadedSkills: new Set(['baseline-ui']),
        designValueRan: false,
      },
      repoRoot: sb.repo,
      home: sb.home,
      cachePath: sb.cachePath,
    });
    expect(denyExact.decision).toBe('deny');
    expect(denyExact.reason).toContain('npm run design:value');

    let calls = 0;
    const t0 = 1_700_000_000_000;
    const allowOffline = await evaluatePreflight({
      provider: 'claude',
      toolName: 'Edit',
      toolInput: {
        file_path: 'components/Demo.tsx',
        old_string: 'color: inherit;',
        new_string: 'color: #0071e3;',
      },
      evidence: {
        loadedSkills: new Set(['baseline-ui']),
        designValueRan: true,
      },
      repoRoot: sb.repo,
      home: sb.home,
      cachePath: sb.cachePath,
      now: t0,
      checkRepoHead: async () => {
        calls++;
        throw new Error('offline');
      },
    });
    expect(allowOffline.decision).toBe('allow');
    expect(allowOffline.note).toContain('could not verify');
    expect(calls).toBe(1);

    // Failed repo stays cached for 1h (not rechecked at +30m, rechecked at +61m).
    const cached30m = await checkUpstreamCached(
      [
        {
          name: 'baseline-ui',
          repository: 'ibelick/skills',
          repoHeadCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
      ],
      {
        cachePath: sb.cachePath,
        now: t0 + 30 * 60 * 1000,
        checkRepoHead: async () => {
          calls++;
          return 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
        },
      },
    );
    expect(cached30m.status).toBe('unverifiable');
    expect(calls).toBe(1);

    const retried61m = await checkUpstreamCached(
      [
        {
          name: 'baseline-ui',
          repository: 'ibelick/skills',
          repoHeadCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
      ],
      {
        cachePath: sb.cachePath,
        now: t0 + 61 * 60 * 1000,
        checkRepoHead: async () => {
          calls++;
          return 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
        },
      },
    );
    expect(retried61m.status).toBe('ok');
    expect(calls).toBe(2);

    // Successful repo stays cached for 24h (not rechecked at +12h).
    const okCached12h = await checkUpstreamCached(
      [
        {
          name: 'baseline-ui',
          repository: 'ibelick/skills',
          repoHeadCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
      ],
      {
        cachePath: sb.cachePath,
        now: t0 + 12 * 60 * 60 * 1000,
        checkRepoHead: async () => {
          calls++;
          return 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
        },
      },
    );
    expect(okCached12h.status).toBe('ok');
    expect(calls).toBe(2);

    // Divergent local hash must deny.
    writeFileSync(join(sb.gc, 'SKILL.md'), '# Tampered\n', 'utf8');
    const denyHash = await evaluatePreflight({
      provider: 'claude',
      toolName: 'Edit',
      toolInput: {
        file_path: 'components/Demo.tsx',
        old_string: 'a',
        new_string: 'b',
      },
      evidence: {
        loadedSkills: new Set(['baseline-ui']),
        designValueRan: false,
      },
      repoRoot: sb.repo,
      home: sb.home,
      cachePath: sb.cachePath,
    });
    expect(denyHash.decision).toBe('deny');
    expect(denyHash.reason).toContain('hash diverges');
  });

  it('caps parallel upstream checks at the shared deadline', async () => {
    const sb = makeSandbox();
    const start = performance.now();
    const res = await checkUpstreamCached(
      [
        {
          name: 's1',
          repository: 'owner/r1',
          repoHeadCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
        {
          name: 's2',
          repository: 'owner/r2',
          repoHeadCommit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        },
        {
          name: 's3',
          repository: 'owner/r3',
          repoHeadCommit: 'cccccccccccccccccccccccccccccccccccccccc',
        },
      ],
      {
        cachePath: sb.cachePath,
        timeoutMs: 120,
        checkRepoHead: async () => {
          await new Promise((r) => setTimeout(r, 2000));
          return 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
        },
      },
    );
    const elapsed = performance.now() - start;
    expect(res.status).toBe('unverifiable');
    expect(res.message).toContain('could not verify');
    expect(elapsed).toBeLessThan(600);
  });

  it('exits 2 visibly on malformed stdin payload', () => {
    const res = spawnSync(
      process.execPath,
      ['scripts/design-preflight.mjs', '--provider', 'claude'],
      {
        input: '{not-json',
        encoding: 'utf8',
      },
    );
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('[design-preflight error]');
  });

  it('runs a non-UI hook invocation cleanly in under 300 ms', () => {
    const start = performance.now();
    const out = execFileSync(
      process.execPath,
      ['scripts/design-preflight.mjs', '--provider', 'claude'],
      {
        input: JSON.stringify({
          tool_name: 'Edit',
          tool_input: {
            file_path: 'lib/example.ts',
            old_string: 'a',
            new_string: 'b',
          },
        }),
        encoding: 'utf8',
      },
    );
    const elapsedMs = performance.now() - start;
    expect(out).toBe('');
    expect(elapsedMs).toBeLessThan(300);
  });
});
