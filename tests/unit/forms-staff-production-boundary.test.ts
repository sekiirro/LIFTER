import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');

function sourceFiles(directory: string): string[] {
  return readdirSync(resolve(root, directory)).flatMap((entry) => {
    const relative = `${directory}/${entry}`;
    const absolute = resolve(root, relative);
    if (statSync(absolute).isDirectory()) return sourceFiles(relative);
    return /\.(ts|tsx)$/u.test(entry) ? [relative] : [];
  });
}

describe('production staff Forms route boundary', () => {
  it('binds the authenticated routes to the server, without sample data', () => {
    const route = [
      'app/(app)/(gated)/forms/page.tsx',
      'app/(app)/(gated)/studio/forms/page.tsx',
      'app/(app)/forms/loadFormsStudio.tsx',
    ]
      .map(read)
      .join('\n');
    expect(route).toContain('requireCachedActor');
    expect(route).toContain('author_forms');
    expect(route).toContain('activeWorkspaceIds');

    const actions = read('app/(app)/forms/studio-actions.ts');
    expect(actions).toContain("'use server'");
    expect(actions).toContain('createSessionClient');
    expect(actions).toContain("'author_forms'");
    expect(actions).toContain("'assign_intake_form'");

    const live = read('components/forms-studio/live/LiveStudio.tsx');
    expect(live).not.toMatch(/@supabase\//u);
    expect(live).not.toContain('createBrowserClient');
    expect(`${route}\n${live}`).not.toMatch(/shared\/sample|SampleStudio/u);

    const appHome = read('app/(app)/(gated)/(home)/page.tsx');
    expect(appHome).toContain("roleHasCapability(actor.role, 'author_forms')");
    expect(appHome).toContain("m['forms.staffTitle']");
  });

  it('has one studio: nothing leads to an earlier one', () => {
    const earlier =
      /tp\/forms-studio|FormsStaffConsole|components\/forms\/FormBuilder|mock-staff-adapter/u;
    expect(
      [
        ...sourceFiles('app'),
        ...sourceFiles('components'),
        ...sourceFiles('lib'),
      ].filter((file) => earlier.test(read(file))),
    ).toEqual([]);
    expect(read('app/(app)/forms/loadFormsStudio.tsx')).not.toContain('legacy');
  });

  it('keeps the master intake with the platform owner, on the page and on the server', () => {
    expect(read('app/(app)/forms/loadFormsStudio.tsx')).toContain(
      "const master = role === 'po' && tab === 'master'",
    );
    const actions = read('app/(app)/forms/actions.ts');
    for (const name of ['Read', 'SaveDraft', 'Publish']) {
      const at = actions.indexOf(`function formsMasterIntake${name}(`);
      expect(at, name).toBeGreaterThan(-1);
      expect(actions.slice(at, actions.indexOf('\n}\n', at)), name).toContain(
        "if (actor?.role !== 'platform_owner') return { status: 'forbidden' };",
      );
    }
  });

  it('submits the latest answer snapshot after waiting for autosave', () => {
    const questionFlow = readFileSync(
      resolve(root, 'components/forms/QuestionFlow.tsx'),
      'utf8',
    );
    const submitAction = questionFlow.slice(
      questionFlow.indexOf('async function submit('),
      questionFlow.indexOf("if (state === 'loading')"),
    );

    expect(submitAction).toContain('latestAnswers.current');
    expect(submitAction).toContain('answers: submissionAnswers');
    expect(submitAction).toContain('setSubmitting(true)');
  });
});
