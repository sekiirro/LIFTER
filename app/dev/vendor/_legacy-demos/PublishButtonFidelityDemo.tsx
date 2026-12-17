'use client';

import { useState } from 'react';
import { PublishButton, type PublishButtonCopy } from './PublishButton';
import { s89KpiEn as messages } from '../../../../lib/i18n/messages/s89-kpi.en';

const copy: PublishButtonCopy = {
  approveAll: messages['s89.kpi.approvals.approveAll'],
  confirm: messages['s89.kpi.approvals.confirm'],
  publishing: messages['s89.kpi.approvals.publishing'],
  published: messages['s89.kpi.approvals.published'],
  failed: messages['s89.kpi.approvals.failed'],
  holdInstruction: messages['s89.kpi.approvals.holdInstruction'],
};

export function PublishButtonFidelityDemo() {
  const [message, setMessage] = useState(
    'Demo only: this does not approve registrations.',
  );
  return (
    <div className="surface flex max-w-sm flex-col gap-3 p-6">
      <PublishButton
        copy={copy}
        describedBy="publish-button-demo-note"
        onPublish={async () => {
          await new Promise((resolve) => window.setTimeout(resolve, 400));
          setMessage('Demo confirmation complete. No data changed.');
        }}
      />
      <p
        id="publish-button-demo-note"
        className="m-0 type-body text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        {message}
      </p>
    </div>
  );
}
