import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RawPlan } from '../../lib/plan-discovery/library.server';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';
import { sampleLibrary } from '../fixtures/plan-discovery/samples';

const rpc = vi.fn();
const coachOf = vi.fn();
const readRawPlan = vi.fn();
const writeNutritionLab = vi.fn();
const assignNutritionDraft = vi.fn();
const retireNutritionTemplate = vi.fn();
vi.mock('../../lib/plan-discovery/library.server', () => ({
  coachOf: (...a: unknown[]) => coachOf(...a),
  readRawPlan: (...a: unknown[]) => readRawPlan(...a),
}));
vi.mock('../../components/plans/nutrition/nutrition-lab-actions', () => ({
  writeNutritionLab: (...a: unknown[]) => writeNutritionLab(...a),
}));
vi.mock('../../app/(app)/food-library/actions', () => ({
  assignNutritionDraft: (...a: unknown[]) => assignNutritionDraft(...a),
  retireNutritionTemplate: (...a: unknown[]) => retireNutritionTemplate(...a),
}));
import {
  archiveNutritionTemplate,
  assignNutritionTemplate,
  copyToNutritionTemplate,
  favouriteNutritionTemplate,
  restoreNutritionTemplate,
  saveNutritionTemplateDetails,
} from '../../app/(app)/nutrition-template-actions';

const [workspaceId, templateId, operationKey, clientId] = [
  '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14',
  '2e3577c0-c6c0-47fa-82c5-c1331fbe5b14',
  '3e3577c0-c6c0-47fa-82c5-c1331fbe5b14',
  '4e3577c0-c6c0-47fa-82c5-c1331fbe5b14',
];
const details = {
  workspaceId,
  templateId,
  revision: 2,
  name: ' تنشيف ',
  goal: 'cut' as const,
  tags: ['سريع', 'سريع '],
};
const copy = {
  workspaceId,
  source: 'clients' as const,
  plan: templateId,
  version: 3,
  name: 'تنشيف 1,500',
  goal: 'cut' as const,
  tags: [],
  operationKey,
};
beforeEach(() => {
  vi.clearAllMocks();
  coachOf.mockResolvedValue({ userId: 'u', session: { rpc } });
  rpc.mockResolvedValue({ data: 3, error: null });
  writeNutritionLab.mockResolvedValue({
    status: 'ok',
    id: templateId,
    version: 1,
  });
});

describe('changing a template', () => {
  it('saves name, goal and tags against the revision that was on screen', async () => {
    expect(await saveNutritionTemplateDetails(details)).toEqual({
      status: 'ok',
      revision: 3,
    });
    expect(rpc).toHaveBeenCalledWith('set_nutrition_template_details', {
      p_workspace_id: workspaceId,
      p_template_id: templateId,
      p_expected_revision: 2,
      p_name: 'تنشيف',
      p_goal: 'cut',
      p_tags: ['سريع'],
    });
  });
  it.each([
    ['40001', 'stale'],
    ['42501', 'denied'],
    ['22023', 'invalid'],
    ['55000', 'archived'],
    ['08006', 'failed'],
  ])('says why it was refused: %s', async (code, status) => {
    rpc.mockResolvedValue({ data: null, error: { code } });
    expect(await saveNutritionTemplateDetails(details)).toEqual({ status });
    expect(await restoreNutritionTemplate({ workspaceId, templateId })).toEqual(
      { status },
    );
  });
  it.each([
    [{ name: '  ' }],
    [{ name: 'x'.repeat(201) }],
    [{ goal: 'shred' }],
    [{ tags: ['x'.repeat(30)] }],
    [{ revision: -1 }],
    [{ templateId: 'x' }],
  ])('refuses %j before asking the database', async (wrong) => {
    expect(
      await saveNutritionTemplateDetails({ ...details, ...wrong } as never),
    ).toEqual({ status: 'invalid' });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('does nothing for somebody whose work this is not', async () => {
    coachOf.mockResolvedValue(null);
    for (const reply of [
      await saveNutritionTemplateDetails(details),
      await favouriteNutritionTemplate({ workspaceId, templateId, on: true }),
      await restoreNutritionTemplate({ workspaceId, templateId }),
      await copyToNutritionTemplate(copy),
    ])
      expect(reply).toEqual({ status: 'denied' });
    expect(rpc).not.toHaveBeenCalled();
    expect(writeNutritionLab).not.toHaveBeenCalled();
  });
  it('archives through the rule the product already has', async () => {
    retireNutritionTemplate
      .mockResolvedValueOnce({ status: 'ok' })
      .mockResolvedValueOnce({ status: 'stale_version' });
    const input = { workspaceId, templateId, version: 4, operationKey };
    expect(await archiveNutritionTemplate(input)).toEqual({ status: 'ok' });
    expect(retireNutritionTemplate).toHaveBeenCalledWith({
      workspaceId,
      templateId,
      expectedVersion: 4,
      operationKey,
    });
    expect(await archiveNutritionTemplate(input)).toEqual({ status: 'stale' });
  });
});

describe('a template from a client’s plan', () => {
  const library = sampleLibrary('clients', 'full');
  const entry = library.entries.find((e) => !e.versions[0]!.unreadable)!;
  const document = structuredClone(
    library.document(entry.id, entry.versions[0]!.version)!,
  ) as NutritionDocumentV1;
  document.notes = 'SECRET';
  document.title = { ar: 'SECRET', en: 'SECRET' };
  for (const type of document.dayTypes)
    type.targets = { kcal: '4321', protein: '1', carbs: '1', fat: '1' };
  beforeEach(() =>
    readRawPlan.mockResolvedValue({ entry, document } satisfies RawPlan),
  );
  it('is read and cleaned on the server, whatever the browser says', async () => {
    expect(await copyToNutritionTemplate(copy)).toEqual({
      status: 'ok',
      id: templateId,
      complete: true,
    });
    expect(readRawPlan).toHaveBeenCalledWith(
      expect.anything(),
      workspaceId,
      'clients',
      templateId,
      3,
    );
    const sent = writeNutritionLab.mock.calls[0]![0];
    expect(sent).toMatchObject({
      mode: 'template',
      workspaceId,
      title: 'تنشيف 1,500',
      operationKey,
      version: 0,
    });
    /* The copy gets new random ids, and one of them can hold "4321" by chance. */
    const words = JSON.stringify(sent.document).replace(
      /"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"/g,
      '"id"',
    );
    expect(words).not.toMatch(/SECRET|4321/);
    expect(rpc).toHaveBeenCalledWith(
      'set_nutrition_template_details',
      expect.objectContaining({ p_expected_revision: 0, p_goal: 'cut' }),
    );
  });
  it('says when the template is there but its goal is not', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '08006' } });
    expect(await copyToNutritionTemplate(copy)).toEqual({
      status: 'ok',
      id: templateId,
      complete: false,
    });
  });
  it('makes nothing from a plan that cannot be found or read', async () => {
    readRawPlan.mockResolvedValueOnce(null).mockResolvedValueOnce('failed');
    expect(await copyToNutritionTemplate(copy)).toEqual({ status: 'stale' });
    expect(await copyToNutritionTemplate(copy)).toEqual({ status: 'failed' });
    expect(writeNutritionLab).not.toHaveBeenCalled();
    writeNutritionLab.mockResolvedValue({ status: 'invalid_input' });
    expect(await copyToNutritionTemplate(copy)).toEqual({
      status: 'unreadable',
    });
  });
});

describe('using a template with a client', () => {
  const input = { workspaceId, templateId, clientId, version: 1, operationKey };
  it('counts one use, under the same key as the draft', async () => {
    assignNutritionDraft.mockResolvedValue('plan');
    expect(await assignNutritionTemplate(input)).toEqual({
      status: 'ok',
      plan: 'plan',
    });
    expect(rpc).toHaveBeenCalledWith('record_nutrition_template_use', {
      p_workspace_id: workspaceId,
      p_template_id: templateId,
      p_operation_key: operationKey,
    });
  });
  it('counts nothing when no draft was made', async () => {
    assignNutritionDraft.mockResolvedValue(null);
    expect(await assignNutritionTemplate(input)).toEqual({ status: 'failed' });
    expect(rpc).not.toHaveBeenCalled();
  });
});
