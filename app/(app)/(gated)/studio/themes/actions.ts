'use server';

import { revalidatePath } from 'next/cache';
import { isUuid } from '../../../../../lib/registration-links/validation';
import {
  docErrorCode,
  platformOwnerDocClient,
  type DocumentActionResult,
} from '../../../../../lib/documents/settings.server';
import { validateDocumentConfig } from '../../../../../lib/documents/validation';
import {
  platformOwnerClient,
  themeErrorCode,
  type ThemeActionResult,
} from '../../../../../lib/platform-owner/themes.server';

type ThemeInput = {
  workspaceId: string;
  expectedRevision: number;
  presetId: string;
  color: string;
  cornerStyle: 'tight' | 'standard' | 'soft';
  backgroundTone: 'neutral' | 'warm' | 'cool';
};

export async function saveWorkspaceThemeAction(
  input: ThemeInput,
): Promise<ThemeActionResult> {
  if (
    !input ||
    !isUuid(input.workspaceId) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0 ||
    !/^#[0-9a-f]{6}$/i.test(input.color) ||
    !['tight', 'standard', 'soft'].includes(input.cornerStyle) ||
    !['neutral', 'warm', 'cool'].includes(input.backgroundTone) ||
    typeof input.presetId !== 'string'
  )
    return { ok: false, code: 'invalid' };
  try {
    const client = await platformOwnerClient();
    if (!client) return { ok: false, code: 'not_permitted' };
    const { data, error } = await client.rpc('po_theme_draft_save', {
      workspace_id: input.workspaceId,
      expected_revision: input.expectedRevision,
      preset_id: input.presetId,
      color: input.color.toUpperCase(),
      corner_style: input.cornerStyle,
      background_tone: input.backgroundTone,
    });
    if (error) return { ok: false, code: themeErrorCode(error) };
    revalidatePath('/studio/themes');
    return { ok: true, revision: Number(data) };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

async function runWorkspaceThemeRpc(
  workspaceId: string,
  rpc: 'po_theme_publish' | 'po_theme_reset',
  expectedRevision?: number,
): Promise<ThemeActionResult> {
  if (!isUuid(workspaceId)) return { ok: false, code: 'invalid' };
  try {
    const client = await platformOwnerClient();
    if (!client) return { ok: false, code: 'not_permitted' };
    const result =
      rpc === 'po_theme_publish'
        ? await client.rpc(rpc, {
            workspace_id: workspaceId,
            expected_revision: expectedRevision,
          })
        : await client.rpc(rpc, { workspace_id: workspaceId });
    if (result.error) return { ok: false, code: themeErrorCode(result.error) };
    revalidatePath('/studio/themes');
    return { ok: true, revision: Number(result.data) };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

export async function publishWorkspaceThemeAction(
  workspaceId: string,
  expectedRevision: number,
): Promise<ThemeActionResult> {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
    return { ok: false, code: 'invalid' };
  return runWorkspaceThemeRpc(
    workspaceId,
    'po_theme_publish',
    expectedRevision,
  );
}

export async function resetWorkspaceThemeAction(
  workspaceId: string,
): Promise<ThemeActionResult> {
  return runWorkspaceThemeRpc(workspaceId, 'po_theme_reset');
}

export async function saveWorkspaceLoginAction(input: {
  workspaceId: string;
  expectedRevision: number;
  style: 'smoke' | 'coach';
}): Promise<ThemeActionResult> {
  if (
    !input ||
    !isUuid(input.workspaceId) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0 ||
    !['smoke', 'coach'].includes(input.style)
  )
    return { ok: false, code: 'invalid' };
  try {
    const client = await platformOwnerClient();
    if (!client) return { ok: false, code: 'not_permitted' };
    const { data, error } = await client.rpc('po_login_draft_save', {
      workspace_id: input.workspaceId,
      expected_revision: input.expectedRevision,
      style: input.style,
    });
    if (error) return { ok: false, code: themeErrorCode(error) };
    revalidatePath('/studio/themes');
    return { ok: true, revision: Number(data) };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

export async function publishWorkspaceLoginAction(
  workspaceId: string,
): Promise<ThemeActionResult> {
  if (!isUuid(workspaceId)) return { ok: false, code: 'invalid' };
  try {
    const client = await platformOwnerClient();
    if (!client) return { ok: false, code: 'not_permitted' };
    const { error } = await client.rpc('po_login_publish', {
      workspace_id: workspaceId,
    });
    if (error) return { ok: false, code: themeErrorCode(error) };
    revalidatePath('/studio/themes');
    return { ok: true, revision: 0 };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

export async function resetWorkspaceLoginAction(
  workspaceId: string,
): Promise<ThemeActionResult> {
  if (!isUuid(workspaceId)) return { ok: false, code: 'invalid' };
  try {
    const client = await platformOwnerClient();
    if (!client) return { ok: false, code: 'not_permitted' };
    const { data, error } = await client.rpc('po_login_reset', {
      workspace_id: workspaceId,
    });
    if (error) return { ok: false, code: themeErrorCode(error) };
    revalidatePath('/studio/themes');
    return { ok: true, revision: Number(data) };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

export async function saveWorkspaceDocumentConfigAction(input: {
  workspaceId: string;
  expectedRevision: number;
  config: unknown;
}): Promise<DocumentActionResult> {
  if (
    !input ||
    !isUuid(input.workspaceId) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0
  ) {
    return { ok: false, code: 'invalid' };
  }
  const parsed = validateDocumentConfig(input.config);
  if (!parsed) return { ok: false, code: 'invalid' };
  try {
    const client = await platformOwnerDocClient();
    if (!client) return { ok: false, code: 'not_permitted' };
    const { data, error } = await client.rpc('po_document_draft_save', {
      workspace_id: input.workspaceId,
      expected_revision: input.expectedRevision,
      config: parsed,
    });
    if (error) return { ok: false, code: docErrorCode(error) };
    revalidatePath('/studio/themes');
    return { ok: true, revision: Number(data) };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

export async function publishWorkspaceDocumentConfigAction(
  workspaceId: string,
  expectedRevision: number,
): Promise<DocumentActionResult> {
  if (
    !isUuid(workspaceId) ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0
  ) {
    return { ok: false, code: 'invalid' };
  }
  try {
    const client = await platformOwnerDocClient();
    if (!client) return { ok: false, code: 'not_permitted' };
    const { data, error } = await client.rpc('po_document_publish', {
      workspace_id: workspaceId,
      expected_revision: expectedRevision,
    });
    if (error) return { ok: false, code: docErrorCode(error) };
    revalidatePath('/studio/themes');
    return { ok: true, revision: Number(data) };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

export async function resetWorkspaceDocumentConfigAction(
  workspaceId: string,
): Promise<DocumentActionResult> {
  if (!isUuid(workspaceId)) return { ok: false, code: 'invalid' };
  try {
    const client = await platformOwnerDocClient();
    if (!client) return { ok: false, code: 'not_permitted' };
    const { data, error } = await client.rpc('po_document_reset', {
      workspace_id: workspaceId,
    });
    if (error) return { ok: false, code: docErrorCode(error) };
    revalidatePath('/studio/themes');
    return { ok: true, revision: Number(data) };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}
