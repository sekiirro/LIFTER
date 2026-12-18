import { ApprovalsCard } from './ApprovalsCard';
import { s89KpiEn as messages } from '../../../../lib/i18n/messages/s89-kpi.en';

export function ActivityStatsFidelityDemo() {
  return (
    <div className="max-w-sm">
      <ApprovalsCard
        count={3}
        href="#demo-approvals"
        locale="en"
        copy={{
          zeroPending: messages['s89.kpi.approvals.zero'],
          countUnavailable: messages['s89.kpi.approvals.countUnavailable'],
          approvalCount: messages['s89.kpi.pendingApprovals'],
          actionUnavailable: messages['s89.kpi.approvals.actionUnavailable'],
          actionLoading: messages['s89.kpi.approvals.actionLoading'],
          actionSuccess: messages['s89.kpi.approvals.actionSuccess'],
          actionFailure: messages['s89.kpi.approvals.actionFailure'],
          approveAll: messages['s89.kpi.approvals.approveAll'],
          confirm: messages['s89.kpi.approvals.confirm'],
          publishing: messages['s89.kpi.approvals.publishing'],
          published: messages['s89.kpi.approvals.published'],
          failed: messages['s89.kpi.approvals.failed'],
          holdInstruction: messages['s89.kpi.approvals.holdInstruction'],
        }}
      />
    </div>
  );
}
