import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export type FormsSendingPolicy = {
  formId: string;
  versionNumber: number;
  audienceKind: 'all_active_clients' | 'new_clients' | 'specific_clients';
  specificClientIds: string[];
  triggerKind: 'manual' | 'joining' | 'onboarding' | 'renewal' | 'recurring';
  timing: Record<string, unknown>;
  stopConditions: Record<string, unknown>;
  configuredAt: string;
  updatedAt: string;
};

export type ApprovedClientOption = { id: string; name: string };

export type FormsSendingRules = {
  policies: FormsSendingPolicy[];
  approvedClients: ApprovedClientOption[];
  schedulerActive: boolean;
};

export type FormsSendingRulesResult =
  | { status: 'ok'; rules: FormsSendingRules }
  | { status: 'not_found' | 'unavailable' };

type RpcResponse = {
  status?: string;
  policies?: FormsSendingPolicy[];
  approvedClients?: ApprovedClientOption[];
  schedulerActive?: boolean;
};

function isResponse(value: unknown): value is RpcResponse {
  if (!value || typeof value !== 'object') return false;
  const response = value as RpcResponse;
  return (
    response.status === 'ok' &&
    Array.isArray(response.policies) &&
    Array.isArray(response.approvedClients) &&
    typeof response.schedulerActive === 'boolean'
  );
}

/** Server-only session adapter; database RPC owns authorization and workspace scope. */
export function createFormsSendingRulesReader(client: SupabaseClient) {
  return {
    async read(workspaceId: string): Promise<FormsSendingRulesResult> {
      const { data, error } = await client.rpc('read_forms_sending_rules', {
        p_workspace_id: workspaceId,
      });
      if (error) return { status: 'unavailable' };
      const response = data as RpcResponse | null;
      if (response?.status === 'not_found') return { status: 'not_found' };
      if (!isResponse(response)) return { status: 'unavailable' };
      return {
        status: 'ok',
        rules: {
          policies: response.policies!,
          approvedClients: response.approvedClients!,
          schedulerActive: response.schedulerActive!,
        },
      };
    },
  };
}
