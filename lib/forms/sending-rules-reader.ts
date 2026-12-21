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
  active?: boolean;
};

export type FormsDraftSendingRule = {
  formId: string;
  draftRevision: number;
  audienceKind: FormsSendingPolicy['audienceKind'];
  specificClientIds: string[];
  triggerKind: FormsSendingPolicy['triggerKind'];
  timing: Record<string, unknown>;
  stopConditions: Record<string, unknown>;
  configuredAt: string;
  updatedAt: string;
};

export type ApprovedClientOption = { id: string; name: string };

export type FormsSendingRules = {
  policies: FormsSendingPolicy[];
  draftRules?: FormsDraftSendingRule[];
  deactivatedFormIds?: string[];
  approvedClients: ApprovedClientOption[];
  schedulerActive: boolean;
  alertsSchedulerActive?: boolean;
  lastDeliveryRunAt?: string | null;
  lastDeliveryRunStatus?: 'ok' | 'partial_error' | null;
};

export type FormsSendingRulesResult =
  | { status: 'ok'; rules: FormsSendingRules }
  | { status: 'not_found' | 'unavailable' };

type RpcResponse = {
  status?: string;
  policies?: FormsSendingPolicy[];
  draftRules?: FormsDraftSendingRule[];
  deactivatedFormIds?: string[];
  approvedClients?: ApprovedClientOption[];
  schedulerActive?: boolean;
  alertsSchedulerActive?: boolean;
  lastDeliveryRunAt?: string | null;
  lastDeliveryRunStatus?: 'ok' | 'partial_error' | null;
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
          ...(Array.isArray(response.draftRules)
            ? { draftRules: response.draftRules }
            : {}),
          ...(Array.isArray(response.deactivatedFormIds)
            ? { deactivatedFormIds: response.deactivatedFormIds }
            : {}),
          ...(typeof response.alertsSchedulerActive === 'boolean'
            ? { alertsSchedulerActive: response.alertsSchedulerActive }
            : {}),
          ...(typeof response.lastDeliveryRunAt === 'string'
            ? { lastDeliveryRunAt: response.lastDeliveryRunAt }
            : {}),
          ...(response.lastDeliveryRunStatus === 'ok' ||
          response.lastDeliveryRunStatus === 'partial_error'
            ? { lastDeliveryRunStatus: response.lastDeliveryRunStatus }
            : {}),
        },
      };
    },
  };
}
