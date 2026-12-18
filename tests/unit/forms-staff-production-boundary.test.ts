import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();

function sourceFiles(directory: string): string[] {
  return readdirSync(resolve(root, directory)).flatMap((entry) => {
    const relative = `${directory}/${entry}`;
    const absolute = resolve(root, relative);
    if (statSync(absolute).isDirectory()) return sourceFiles(relative);
    return /\.(ts|tsx)$/u.test(entry) ? [relative] : [];
  });
}

describe('production staff Forms route boundary', () => {
  it('binds the authenticated route to the persisted adapter without mock modules', () => {
    const route = [
      'app/(app)/(gated)/forms/page.tsx',
      'app/(app)/(gated)/studio/forms/page.tsx',
      'app/(app)/forms/loadFormsStudio.tsx',
    ]
      .map((file) => readFileSync(resolve(root, file), 'utf8'))
      .join('\n');
    const productionClient = readFileSync(
      resolve(root, 'components/tp/forms-studio/LiveFormsStudio.tsx'),
      'utf8',
    );
    const serverActions = readFileSync(
      resolve(root, 'app/(app)/forms/actions.ts'),
      'utf8',
    );
    const staffConsole = readFileSync(
      resolve(root, 'components/forms/FormsStaffConsole.tsx'),
      'utf8',
    );
    const appHome = readFileSync(
      resolve(root, 'app/(app)/(gated)/(home)/page.tsx'),
      'utf8',
    );
    const mockImports = [
      ...sourceFiles('app'),
      ...sourceFiles('components'),
    ].filter((file) =>
      readFileSync(resolve(root, file), 'utf8').includes(
        "from '../../lib/forms/mock-staff-adapter'",
      ),
    );

    expect(route).toContain('requireCachedActor');
    expect(route).toContain('author_forms');
    expect(route).toContain('activeWorkspaceIds');
    expect(serverActions).toContain("'use server'");
    expect(serverActions).toContain('createSessionClient');
    expect(serverActions).toContain('createPersistedFormsStaffAdapter');
    expect(serverActions).toContain('author_forms');
    expect(productionClient).not.toMatch(/@supabase\//u);
    expect(productionClient).not.toContain('createBrowserClient');
    expect(productionClient).not.toContain('mock-staff-adapter');
    expect(productionClient).not.toContain('FormsStaffDemo');
    expect(staffConsole).not.toContain('mock-staff-adapter');
    // The shared studio has no demo mode at all (stronger than demo={false}).
    expect(productionClient).toContain('<FormsStudio');
    expect(productionClient).not.toMatch(/demo/iu);
    expect(mockImports).toEqual(['components/forms/FormsStaffDemo.tsx']);
    expect(appHome).toContain("roleHasCapability(actor.role, 'author_forms')");
    expect(appHome).toContain("m['forms.staffTitle']");
  });

  it('keeps role simulation and the preview notice behind demo mode', () => {
    const staffConsole = readFileSync(
      resolve(root, 'components/forms/FormsStaffConsole.tsx'),
      'utf8',
    );
    expect(staffConsole).toMatch(/\{demo\s*&&\s*\(\s*<label/u);
    expect(staffConsole).toMatch(
      /\{demo\s*&&\s*\(\s*<p className=\{styles\.previewNotice\}/u,
    );
  });

  it('accepts the saved draft before starting publish', () => {
    const staffConsole = readFileSync(
      resolve(root, 'components/forms/FormsStaffConsole.tsx'),
      'utf8',
    );
    const publishAction = staffConsole.slice(
      staffConsole.indexOf('async function publish()'),
      staffConsole.indexOf('async function retire()'),
    );

    // The failed-save branch must report the failure and return before publish;
    // only the success path may accept the saved draft and then publish it.
    // Searching from the failed-save return proves this is the success-path
    // acceptResult, not the earlier failed-save call that the old assertion
    // could match.
    const failureGuard = publishAction.indexOf("if (saved.status !== 'ok')");
    const failureReturn = publishAction.indexOf('return;', failureGuard);
    const successAccept = publishAction.indexOf(
      'acceptResult(saved,',
      failureReturn,
    );
    const publishCall = publishAction.indexOf('adapter.publish(');

    expect(failureGuard).toBeGreaterThan(-1);
    expect(failureReturn).toBeGreaterThan(failureGuard);
    expect(successAccept).toBeGreaterThan(failureReturn);
    expect(publishCall).toBeGreaterThan(successAccept);
  });

  it('preserves the active draft when changing the default form', () => {
    const staffConsole = readFileSync(
      resolve(root, 'components/forms/FormsStaffConsole.tsx'),
      'utf8',
    );
    const selectionAction = staffConsole.slice(
      staffConsole.indexOf('async function selectDefaultOnboardingForm('),
      staffConsole.indexOf('async function create()'),
    );

    expect(selectionAction).not.toContain('setForm(');
    expect(selectionAction).toContain('defaultOnboardingFormId: formId');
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
