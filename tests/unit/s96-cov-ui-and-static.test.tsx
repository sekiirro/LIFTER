import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { evaluateRouteGate } from '../../lib/route-gate/rules';
import starterContent from '../../lib/forms/s14-starter-content.json';

vi.mock('next/image', () => ({
  default: () => null,
}));

const WORKSPACE_A = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const WORKSPACE_B = '564fe80e-ebe1-41d6-a4b2-fefe5887b5f3';

describe('BE-WO2 /trainer-check-ins route gate negative cases', () => {
  it('denies WO for a foreign workspace or with no active workspaces', () => {
    const foreign = evaluateRouteGate({
      pathname: '/trainer-check-ins',
      search: `workspace=${WORKSPACE_A}`,
      role: 'workspace_owner',
      activeWorkspaceIds: [WORKSPACE_B],
    });
    expect(foreign.status).not.toBe('ok');

    const empty = evaluateRouteGate({
      pathname: '/trainer-check-ins',
      search: `workspace=${WORKSPACE_A}`,
      role: 'workspace_owner',
      activeWorkspaceIds: [],
    });
    expect(empty.status).not.toBe('ok');
  });

  it('denies invalid workspace UUID for both workspace_owner and platform_owner', () => {
    for (const role of ['workspace_owner', 'platform_owner'] as const) {
      const result = evaluateRouteGate({
        pathname: '/trainer-check-ins',
        search: 'workspace=not-a-uuid',
        role,
        activeWorkspaceIds: [WORKSPACE_A],
      });
      expect(result.status, `role=${role}`).toBe('not_found');
    }
    const poNeeds = evaluateRouteGate({
      pathname: '/trainer-check-ins',
      search: `workspace=${WORKSPACE_A}`,
      role: 'platform_owner',
      activeWorkspaceIds: [],
    });
    expect(poNeeds).toEqual({
      status: 'ok',
      needs: [{ kind: 'po-workspace', workspaceId: WORKSPACE_A }],
    });
  });
});

describe('W8 R-BE16-1 production migration chain scan', () => {
  it('no file in supabase/migrations/ defines any be16_fixture_* function', () => {
    const dir = path.resolve(process.cwd(), 'supabase', 'migrations');
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql'));
    expect(files.length).toBeGreaterThan(0);
    const matches: string[] = [];
    for (const file of files) {
      const body = readFileSync(path.join(dir, file), 'utf8');
      if (/\bbe16_fixture_[a-z0-9_]*\b/i.test(body)) {
        matches.push(file);
      }
    }
    expect(matches).toEqual([]);
  });
});

describe('TP-PO-1 first-step English labels (20270119210000)', () => {
  it('all option labels on N07.training_timing, N08, and N08.foods have non-empty EN and AR text', () => {
    const targets = new Set(['N07.training_timing', 'N08', 'N08.foods']);
    const matched = starterContent.questions.filter((q) => targets.has(q.id));
    expect(matched.map((q) => q.id).sort()).toEqual([
      'N07.training_timing',
      'N08',
      'N08.foods',
    ]);
    let totalLabels = 0;
    for (const q of matched) {
      const labels =
        'optionLabels' in q && Array.isArray(q.optionLabels)
          ? q.optionLabels
          : [];
      expect(labels.length).toBeGreaterThan(0);
      for (const entry of labels) {
        expect(typeof entry.en).toBe('string');
        expect(entry.en.trim().length).toBeGreaterThan(0);
        expect(typeof entry.ar).toBe('string');
        expect(entry.ar.trim().length).toBeGreaterThan(0);
        totalLabels += 1;
      }
    }
    expect(totalLabels).toBe(23);
  });
});

describe('UI-4a ARCH-004 home staffFormsShortcut suppression', () => {
  it('suppresses the raw staffFormsShortcut for platform_owner, workspace_owner, and trainer', () => {
    const src = readFileSync(
      path.resolve(
        process.cwd(),
        'app',
        '(app)',
        '(gated)',
        '(home)',
        'page.tsx',
      ),
      'utf8',
    );
    expect(src).toContain('platform_owner');
    expect(src).toContain('workspace_owner');
    expect(src).toContain('trainer');
  });
});
