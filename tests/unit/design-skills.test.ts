import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EXIT_CODES,
  hashFolderLF,
  runCheck,
  runUpdate,
  stripHooksBlock,
} from '../../scripts/design-skills.mjs';

const tempDirs: string[] = [];

function makeSandbox() {
  // Include a space in the directory name to exercise Windows spaced paths.
  const root = mkdtempSync(join(tmpdir(), 'lifter design skills '));
  tempDirs.push(root);
  const home = join(root, 'home');
  const project = join(root, 'project');
  const lockPath = join(project, 'design-system', 'skills-lock.json');
  mkdirSync(join(home, '.agents', 'skills'), { recursive: true });
  mkdirSync(join(home, '.claude', 'skills'), { recursive: true });
  mkdirSync(join(home, '.pi', 'agent', 'skills'), { recursive: true });
  mkdirSync(join(project, '.agents', 'skills'), { recursive: true });
  mkdirSync(join(project, '.claude', 'skills'), { recursive: true });
  mkdirSync(join(project, 'design-system'), { recursive: true });
  return { root, home, project, lockPath };
}

function writeSkill(dir: string, content: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), content, 'utf8');
}

function setupFreshSkill(
  sb: ReturnType<typeof makeSandbox>,
  name = 'demo-skill',
  content = '---\nname: demo-skill\n---\n\n# Demo\n',
  commit = '1111111111111111111111111111111111111111',
) {
  const ga = join(sb.home, '.agents', 'skills', name);
  const gc = join(sb.home, '.claude', 'skills', name);
  const pa = join(sb.project, '.agents', 'skills', name);
  const pc = join(sb.project, '.claude', 'skills', name);
  writeSkill(ga, content);
  writeSkill(pa, content);
  writeSkill(pc, content);
  symlinkSync(ga, gc, process.platform === 'win32' ? 'junction' : 'dir');
  const { folderHash } = hashFolderLF(ga);
  const lock = {
    schemaVersion: 1,
    skills: [
      {
        name,
        repository: 'owner/repo',
        path: `skills/${name}`,
        commit,
        commitDate: '2026-12-22T00:00:00Z',
        repoHeadCommit: commit,
        contentHash: folderHash,
        fileCount: 1,
        expectedLocations: {
          globalAgents: `~/.agents/skills/${name}`,
          globalClaude: `~/.claude/skills/${name}`,
          labAgents: `.agents/skills/${name}`,
          labClaude: `.claude/skills/${name}`,
        },
      },
    ],
  };
  writeFileSync(sb.lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
  return { ga, gc, pa, pc, commit, folderHash };
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('design-skills script', () => {
  it('returns OK (0) when fresh, CRLF-tolerant, and upstream matches lock', async () => {
    const sb = makeSandbox();
    const { commit, pa } = setupFreshSkill(sb);
    // Rewrite project copy with CRLF to prove LF normalization works.
    writeSkill(pa, '---\r\nname: demo-skill\r\n---\r\n\r\n# Demo\r\n');

    const res = await runCheck({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      checkUpstream: async () =>
        new Map([['demo-skill', { ok: true, commit, head: commit }]]),
    });
    expect(res.exitCode).toBe(EXIT_CODES.OK);
    expect(res.issues).toEqual([]);
    expect(res.unverifiable).toEqual([]);
  });

  it('prints global open path for claude and codex, and project path for pi', async () => {
    const sb = makeSandbox();
    const { commit, ga, gc, pa } = setupFreshSkill(sb);
    const up = async () =>
      new Map([['demo-skill', { ok: true, commit, head: commit }]]);

    const claude = await runCheck({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      provider: 'claude',
      checkUpstream: up,
    });
    const codex = await runCheck({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      provider: 'codex',
      checkUpstream: up,
    });
    const pi = await runCheck({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      provider: 'pi',
      checkUpstream: up,
    });

    expect(claude.rows[0]?.openPaths).toEqual([
      join(gc, 'SKILL.md').replaceAll('\\', '/'),
    ]);
    expect(codex.rows[0]?.openPaths).toEqual([
      join(ga, 'SKILL.md').replaceAll('\\', '/'),
    ]);
    expect(pi.rows[0]?.openPaths).toEqual([
      join(pa, 'SKILL.md').replaceAll('\\', '/'),
    ]);
  });

  it('returns ISSUE (1) when a skill is missing from a provider', async () => {
    const sb = makeSandbox();
    const { commit, gc } = setupFreshSkill(sb);
    rmSync(gc, { recursive: true, force: true });

    const res = await runCheck({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      provider: 'claude',
      checkUpstream: async () =>
        new Map([['demo-skill', { ok: true, commit, head: commit }]]),
    });
    expect(res.exitCode).toBe(EXIT_CODES.ISSUE);
    expect(res.issues.some((m) => m.includes('missing'))).toBe(true);
  });

  it('returns ISSUE (1) when upstream has a newer commit for the skill path', async () => {
    const sb = makeSandbox();
    setupFreshSkill(sb);
    const newer = '2222222222222222222222222222222222222222';

    const res = await runCheck({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      checkUpstream: async () =>
        new Map([['demo-skill', { ok: true, commit: newer, head: newer }]]),
    });
    expect(res.exitCode).toBe(EXIT_CODES.ISSUE);
    expect(res.issues.some((m) => m.includes('outdated upstream'))).toBe(true);
  });

  it('returns ISSUE (1) when a divergent duplicate exists', async () => {
    const sb = makeSandbox();
    const { commit, pc } = setupFreshSkill(sb);
    writeSkill(pc, '---\nname: demo-skill\n---\n\n# Tampered Copy\n');

    const res = await runCheck({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      provider: 'claude',
      checkUpstream: async () =>
        new Map([['demo-skill', { ok: true, commit, head: commit }]]),
    });
    expect(res.exitCode).toBe(EXIT_CODES.ISSUE);
    expect(res.issues.some((m) => m.includes('hash-mismatch'))).toBe(true);
  });

  it('returns UNVERIFIABLE (2) when upstream cannot be reached and never reports OK', async () => {
    const sb = makeSandbox();
    setupFreshSkill(sb);

    const res = await runCheck({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      checkUpstream: async () =>
        new Map([['demo-skill', { ok: false, error: 'rate limited' }]]),
    });
    expect(res.exitCode).toBe(EXIT_CODES.UNVERIFIABLE);
    expect(res.unverifiable.some((m) => m.includes('rate limited'))).toBe(true);
  });

  it('strips hooks block deterministically from SKILL.md frontmatter', () => {
    const raw = [
      '---',
      'name: design-taste-frontend',
      'description: Test skill',
      'hooks:',
      '  Stop:',
      '    - hooks:',
      '        - type: command',
      '          command: echo bad',
      '---',
      '',
      '# Body',
      'hooks: kept in body',
      '',
    ].join('\n');
    const out = stripHooksBlock(raw);
    expect(out).not.toContain('echo bad');
    expect(out).toContain('name: design-taste-frontend');
    expect(out).toContain('hooks: kept in body');
  });

  it('updates cleanly and restores previous copy on failure', async () => {
    const sb = makeSandbox();
    const oldContent = '---\nname: demo-skill\n---\n\n# Old\n';
    const newContent = '---\nname: demo-skill\n---\n\n# New\n';
    const { ga } = setupFreshSkill(sb, 'demo-skill', oldContent);
    const newer = '3333333333333333333333333333333333333333';

    // Failed update must restore old content and leave lock unchanged.
    const failed = await runUpdate({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      backupDir: join(sb.root, 'bkp-fail'),
      injectFailureAt: 'projectAgents',
      extractSkill: async (_skill: unknown, stageDir: string) => {
        writeSkill(stageDir, newContent);
        return {
          headCommit: newer,
          commit: newer,
          commitDate: '2026-12-23T00:00:00Z',
          changedFiles: ['M\tskills/demo-skill/SKILL.md'],
        };
      },
    });
    expect(failed.exitCode).toBe(EXIT_CODES.ISSUE);
    expect(readFileSync(join(ga, 'SKILL.md'), 'utf8')).toBe(oldContent);
    expect(JSON.parse(readFileSync(sb.lockPath, 'utf8')).skills[0].commit).toBe(
      '1111111111111111111111111111111111111111',
    );

    // Successful update applies new content and updates lock.
    const ok = await runUpdate({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      backupDir: join(sb.root, 'bkp-ok'),
      extractSkill: async (_skill: unknown, stageDir: string) => {
        writeSkill(stageDir, newContent);
        return {
          headCommit: newer,
          commit: newer,
          commitDate: '2026-12-23T00:00:00Z',
          changedFiles: ['M\tskills/demo-skill/SKILL.md'],
        };
      },
    });
    expect(ok.exitCode).toBe(EXIT_CODES.OK);
    expect(readFileSync(join(ga, 'SKILL.md'), 'utf8')).toBe(newContent);
    expect(JSON.parse(readFileSync(sb.lockPath, 'utf8')).skills[0].commit).toBe(
      newer,
    );
  });

  it('extracts from a real git checkout into a drive-letter path', async () => {
    const sb = makeSandbox();
    const { ga } = setupFreshSkill(
      sb,
      'demo-skill',
      '---\nname: demo-skill\n---\n\n# Old\n',
    );
    const lock = JSON.parse(readFileSync(sb.lockPath, 'utf8'));
    const { path, repository } = lock.skills[0];
    const content = '---\nname: demo-skill\n---\n\n# Upstream\n';
    const repo = join(sb.root, 'upstream');
    writeSkill(join(repo, path), content);
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-C',
          repo,
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.invalid',
          '-c',
          'commit.gpgsign=false',
          '-c',
          'core.autocrlf=false',
          ...args,
        ],
        { stdio: 'pipe' },
      );
    git('init', '-q');
    git('add', '.');
    git('commit', '-qm', 'fixture');

    const res = await runUpdate({
      lockPath: sb.lockPath,
      home: sb.home,
      project: sb.project,
      backupDir: join(sb.root, 'bkp-git'),
      upstreamRepos: { [repository]: repo },
    });
    expect(res.results[0]).not.toHaveProperty('error');
    expect(res.exitCode).toBe(EXIT_CODES.OK);
    expect(readFileSync(join(ga, 'SKILL.md'), 'utf8')).toBe(content);
  }, 90_000);
});
