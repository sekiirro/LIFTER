'use server';

import { requireActor } from '../../../../lib/auth/actor';
import { createSessionClient } from '../../../../lib/supabase/server';
import { isUuid } from '../../../../lib/workforce/manual-points';
import type { TrainerCheckinRow } from '../../../../lib/workforce/types';
import {
  toBoardRow,
  type BoardRow,
} from '../../../../lib/workforce/checkin-board-model';

export type CheckinDetail =
  | {
      status: 'ok';
      answers: { label: string; value: string }[];
      history: BoardRow[];
    }
  | { status: 'denied' }
  | { status: 'error' };

type Locale = 'en' | 'ar';

function localized(value: unknown, locale: Locale): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    return localized(v[locale] ?? v.en ?? v.ar, locale);
  }
  return null;
}

/** Answers in the order of the published form, labelled from the version snapshot the client answered. */
function labelledAnswers(
  answers: Record<string, unknown>,
  snapshot: unknown,
  locale: Locale,
) {
  const list = (snapshot as { questions?: unknown[] } | null)?.questions;
  const questions = (Array.isArray(list) ? list : []).filter(
    (q): q is Record<string, unknown> =>
      typeof (q as { id?: unknown })?.id === 'string',
  );
  const text = (value: unknown, options: unknown[]): string => {
    if (Array.isArray(value))
      return value
        .map((item) => text(item, options))
        .join(locale === 'ar' ? '، ' : ', ');
    if (value === null || value === undefined || value === '') return '';
    const option = options.find((o) => {
      const opt = o as Record<string, unknown>;
      return String(opt?.id ?? opt?.value ?? '') === String(value);
    }) as Record<string, unknown> | undefined;
    const label = option ? localized(option.label, locale) : null;
    if (label) return label;
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  };
  const known = new Set(questions.map((q) => q.id as string));
  return [
    ...questions.map((q) => ({
      label:
        localized(q.label, locale) ??
        localized(q.title, locale) ??
        String(q.id),
      value: text(
        answers[q.id as string],
        Array.isArray(q.options) ? q.options : [],
      ),
    })),
    ...Object.entries(answers)
      .filter(([id]) => !known.has(id))
      .map(([id, value]) => ({ label: id, value: text(value, []) })),
  ];
}

export async function loadCheckinDetailAction(input: {
  workspaceId: string;
  clientId: string;
  assignmentId: string;
  locale: Locale;
}): Promise<CheckinDetail> {
  const actor = await requireActor();
  if (
    actor.role !== 'workspace_owner' ||
    !actor.activeWorkspaceIds.includes(input.workspaceId) ||
    !isUuid(input.clientId) ||
    !isUuid(input.assignmentId)
  )
    return { status: 'denied' };
  const client = await createSessionClient();
  if (!client) return { status: 'denied' };

  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const [history, forms] = await Promise.all([
    client.rpc('get_client_checkins', {
      p_workspace_id: input.workspaceId,
      p_client_id: input.clientId,
      p_from: day(-365),
      p_to: day(30),
    }),
    client.rpc('list_client_form_submissions', {
      p_workspace_id: input.workspaceId,
      p_client_id: input.clientId,
    }),
  ]);
  if (history.error)
    return { status: history.error.code === '42501' ? 'denied' : 'error' };
  // Without the version snapshot the answers would be labelled with raw question ids.
  if (forms.error) return { status: 'error' };

  const rows = (history.data ?? []) as TrainerCheckinRow[];
  const current = rows.find((row) => row.assignment_id === input.assignmentId);
  const answers = current?.answer_history.at(-1)?.answers ?? {};
  const snapshot = (
    (forms.data ?? []) as { assignment_id: string; version_snapshot: unknown }[]
  ).find((row) => row.assignment_id === input.assignmentId)?.version_snapshot;

  return {
    status: 'ok',
    answers: labelledAnswers(answers, snapshot, input.locale),
    history: rows
      .filter((row) => row.assignment_id !== input.assignmentId)
      .map(toBoardRow)
      .sort((a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt))
      .slice(0, 8),
  };
}
