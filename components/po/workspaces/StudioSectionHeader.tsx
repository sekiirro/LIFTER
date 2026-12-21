import { type ReactNode } from 'react';
import { InfoTooltip } from '../../ds/InfoTooltip';

export function StudioSectionHeader({
  id,
  title,
  info,
  actions,
  status,
}: {
  id: string;
  title: string;
  info: string;
  actions?: ReactNode;
  status?: string;
}) {
  return (
    <header
      className="po-studio-section-header"
      data-sticky={actions ? 'true' : undefined}
    >
      <div className="po-studio-section-bar">
        <div className="po-studio-info-title">
          <h2 id={id} className="m-0 text-title-3 text-label">
            {title}
          </h2>
          <InfoTooltip label={title} text={info} />
        </div>
        {actions ? (
          <div className="po-studio-edit-actions">{actions}</div>
        ) : null}
      </div>
      {actions ? (
        <p
          className="po-studio-edit-status m-0 text-xs text-label-secondary"
          role="status"
        >
          {status}
        </p>
      ) : null}
    </header>
  );
}
