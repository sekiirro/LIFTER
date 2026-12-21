import 'server-only';
import { getActor } from '../auth/actor';
import { sendStaffInvitationEmail } from '../auth/recovery-link';
import { createAdminClient } from '../supabase/admin';
import { createSessionClient } from '../supabase/server';
import { isUuid, type StaffProvisionError, type TeamRole } from './team';

export type StaffProvisionInput = {
  idempotencyKey: string;
  name: string;
  email: string;
  role: TeamRole;
  workspaceIds: string[];
  locale?: 'en' | 'ar';
  salary?: {
    amountMinor: string;
    currency: string;
    market: 'Egypt' | 'International';
    effectiveMonth: string;
  };
};

export type StaffMutationResult =
  | { ok: true; userId: string; setupLinkSent: true }
  | {
      ok: false;
      code: StaffProvisionError;
    };
type StaffErrorCode = Exclude<StaffMutationResult, { ok: true }>['code'];
type StaffActionResult = { ok: true } | { ok: false; code: StaffErrorCode };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function provisionStaff(
  input: StaffProvisionInput,
): Promise<StaffMutationResult> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { ok: false, code: 'not_permitted' };
  if (
    !isUuid(input.idempotencyKey) ||
    !['workspace_owner', 'trainer', 'sales'].includes(input.role) ||
    typeof input.name !== 'string' ||
    input.name.trim().length < 2 ||
    input.name.trim().length > 80 ||
    typeof input.email !== 'string' ||
    input.email.trim().length > 254 ||
    !EMAIL.test(input.email.trim()) ||
    !Array.isArray(input.workspaceIds) ||
    input.workspaceIds.length < 1 ||
    input.workspaceIds.some((id) => !isUuid(id)) ||
    new Set(input.workspaceIds).size !== input.workspaceIds.length ||
    (input.role === 'workspace_owner' && input.salary !== undefined) ||
    (input.role !== 'workspace_owner' &&
      (!input.salary ||
        !/^[1-9]\d{0,15}$/.test(input.salary.amountMinor) ||
        !/^[A-Z]{3}$/.test(input.salary.currency) ||
        !['Egypt', 'International'].includes(input.salary.market) ||
        !/^\d{4}-\d{2}-01$/.test(input.salary.effectiveMonth)))
  )
    return { ok: false, code: 'invalid' };

  const client = await createSessionClient();
  const admin = createAdminClient();
  if (!client || !admin) return { ok: false, code: 'unavailable' };
  const email = input.email.trim().toLowerCase();
  const salary = input.salary ?? null;
  const claim = await client.rpc('po_claim_staff_provision', {
    p_idempotency_key: input.idempotencyKey,
    p_name: input.name.trim(),
    p_email: email,
    p_role: input.role,
    p_workspace_ids: input.workspaceIds,
    p_salary: salary,
  });
  if (claim.error) return { ok: false, code: rpcCode(claim.error.message) };
  const claimData = claim.data as {
    status?: string;
    user_id?: string;
    setup_email_sent?: boolean;
  } | null;
  if (!claimData || claimData.status === 'invalid')
    return { ok: false, code: 'invalid' };
  if (claimData.status === 'workspace_missing')
    return { ok: false, code: 'workspace_missing' };

  let userId = claimData.user_id;
  if (!userId) {
    const orphan = await client.rpc('po_find_staff_provision_orphan', {
      p_email: email,
      p_idempotency_key: input.idempotencyKey,
    });
    if (orphan.error) return { ok: false, code: 'unavailable' };
    userId = typeof orphan.data === 'string' ? orphan.data : undefined;
  }
  if (!userId) {
    const created = await admin.auth.admin.createUser({
      email,
      email_confirm: false,
      user_metadata: {
        display_name: input.name.trim(),
        po_provision_key: input.idempotencyKey,
        ...(input.locale === 'en' || input.locale === 'ar'
          ? { locale: input.locale }
          : {}),
      },
    });
    if (created.error) {
      if (/already|registered|exists/i.test(created.error.message)) {
        const concurrentOrphan = await client.rpc(
          'po_find_staff_provision_orphan',
          { p_email: email, p_idempotency_key: input.idempotencyKey },
        );
        if (concurrentOrphan.error) return { ok: false, code: 'unavailable' };
        userId =
          typeof concurrentOrphan.data === 'string'
            ? concurrentOrphan.data
            : undefined;
        if (!userId) return { ok: false, code: 'email_taken' };
      } else return { ok: false, code: 'unavailable' };
    }
    if (!userId) {
      userId = created.data.user?.id;
      if (!userId) return { ok: false, code: 'unavailable' };
    }
  }

  const provisioned = await client.rpc('po_provision_staff', {
    p_user_id: userId,
    p_name: input.name.trim(),
    p_email: email,
    p_role: input.role,
    p_workspace_ids: input.workspaceIds,
    p_salary: salary,
    p_idempotency_key: input.idempotencyKey,
  });
  if (provisioned.error)
    return { ok: false, code: rpcCode(provisioned.error.message) };
  const provisionData = provisioned.data as { status?: string } | null;
  if (provisionData?.status !== 'ok')
    return { ok: false, code: rpcCode(provisionData?.status) };

  if (salary) {
    const salaryResult = await client.rpc('p7_set_basic_salary', {
      p_employee_id: userId,
      p_effective_month: salary.effectiveMonth,
      p_market: salary.market,
      p_amount_minor: salary.amountMinor,
      p_currency: salary.currency,
      p_expected_revision: 0,
      p_idempotency_key: input.idempotencyKey,
    });
    if (salaryResult.error) return { ok: false, code: 'unavailable' };
    const salaryAudit = await client.rpc('po_audit_staff_salary', {
      p_user_id: userId,
      p_idempotency_key: input.idempotencyKey,
    });
    if (salaryAudit.error || salaryAudit.data !== true)
      return { ok: false, code: 'unavailable' };
  }

  if (!claimData.setup_email_sent) {
    const invitation = await sendStaffInvitationEmail(
      userId,
      input.locale === 'ar' ? 'ar' : 'en',
    );
    if (invitation.status !== 'ok')
      return {
        ok: false,
        code: invitation.status === 'denied' ? 'not_permitted' : 'unavailable',
      };
    const marked = await client.rpc('po_mark_staff_setup_email_sent', {
      p_idempotency_key: input.idempotencyKey,
      p_user_id: userId,
    });
    if (marked.error || marked.data !== true)
      return { ok: false, code: 'unavailable' };
  }
  return { ok: true, userId, setupLinkSent: true };
}

function rpcCode(message: unknown): StaffErrorCode {
  const value = typeof message === 'string' ? message : '';
  if (value === 'not_permitted' || value.includes('42501'))
    return 'not_permitted';
  if (value.includes('capacity_reached') || value === 'limit_reached')
    return 'limit_reached';
  if (value === 'workspace_missing') return 'workspace_missing';
  if (value === 'last_owner') return 'last_owner';
  if (value === 'not_found') return 'not_found';
  if (value === 'email_taken') return 'email_taken';
  if (value === 'invalid' || value === 'invalid_input') return 'invalid';
  return 'unavailable';
}

export async function grantStaffMembership(
  userId: string,
  workspaceId: string,
  idempotencyKey: string,
): Promise<StaffActionResult> {
  return runStaffAction('po_grant_membership', {
    p_user_id: userId,
    p_workspace_id: workspaceId,
    p_idempotency_key: idempotencyKey,
  });
}

export async function revokeStaffMembership(
  userId: string,
  workspaceId: string,
): Promise<StaffActionResult> {
  return runStaffAction('po_revoke_membership', {
    p_user_id: userId,
    p_workspace_id: workspaceId,
  });
}

export async function deactivateStaff(
  userId: string,
): Promise<StaffActionResult> {
  return runStaffAction('po_end_staff_access', { p_user_id: userId });
}

export async function resendStaffSetupEmail(
  userId: string,
): Promise<StaffActionResult> {
  if (!isUuid(userId)) return { ok: false, code: 'invalid' };
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { ok: false, code: 'not_permitted' };
  const sent = await sendStaffInvitationEmail(userId);
  if (sent.status === 'ok') return { ok: true };
  return {
    ok: false,
    code: sent.status === 'denied' ? 'not_permitted' : 'unavailable',
  };
}

async function runStaffAction(name: string, args: Record<string, unknown>) {
  if (!isUuid(args.p_user_id)) return { ok: false, code: 'invalid' } as const;
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { ok: false, code: 'not_permitted' } as const;
  const client = await createSessionClient();
  if (!client) return { ok: false, code: 'unavailable' } as const;
  const { data, error } = await client.rpc(name, args);
  if (error) return { ok: false, code: rpcCode(error.message) } as const;
  const status = (data as { status?: string } | null)?.status;
  if (status !== 'ok') return { ok: false, code: rpcCode(status) } as const;
  return { ok: true } as const;
}

export async function requestStaffDeletion(userId: string) {
  if (!isUuid(userId)) return { ok: false, code: 'invalid' } as const;
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { ok: false, code: 'not_permitted' } as const;
  const client = await createSessionClient();
  if (!client) return { ok: false, code: 'unavailable' } as const;
  const { data, error } = await client.rpc('po_delete_staff', {
    p_user_id: userId,
  });
  if (error) return { ok: false, code: rpcCode(error.message) } as const;
  const status = (data as { status?: string } | null)?.status;
  return status === 'ok'
    ? ({ ok: true } as const)
    : ({ ok: false, code: rpcCode(status) } as const);
}
