import 'server-only';
import { createSessionClient } from '../supabase/server';
import {
  projectFormAssignments,
  projectPreparationStatus,
  projectSupportContact,
  type FormAssignment,
  type PreparationStatus,
  type SupportContact,
} from './projections';

type Rpc = {
  rpc(
    name: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
};

async function call<T>(
  name: string,
  project: (raw: unknown) => T | null,
  client?: Rpc | null,
): Promise<T | null> {
  try {
    const c = client ?? (await createSessionClient());
    if (!c) return null;
    const { data, error } = await c.rpc(name);
    if (error) return null;
    return project(data);
  } catch {
    return null;
  }
}

/** CP-BG-01/02 — null on any error: the view falls back to the data-free story. */
export function readPlanPreparationStatus(
  client?: Rpc | null,
): Promise<PreparationStatus | null> {
  return call(
    'client_plan_preparation_status',
    projectPreparationStatus,
    client,
  );
}

/** CP-BG-03 — null unless a usable contact exists. */
export function readSupportContact(
  client?: Rpc | null,
): Promise<SupportContact | null> {
  return call('client_support_contact', projectSupportContact, client);
}

/** CP-BG-06 — null on error (the directory then lists what notices reference). */
export function readFormAssignments(
  client?: Rpc | null,
): Promise<FormAssignment[] | null> {
  return call('client_form_assignments', projectFormAssignments, client);
}
