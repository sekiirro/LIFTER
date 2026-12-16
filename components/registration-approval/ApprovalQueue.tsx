import type { Messages } from '../../lib/i18n';
import { Bidi } from '../ui/Bidi';
import { EmptyState } from '../ui/States';
import { StatusBadge } from './StatusBadge';
import styles from './registration-approval.module.css';
import type { Locale } from '../../lib/design/preferences';
import { formatMinorUnits } from '../../lib/packages/money';

type Item = {
  client_id: string;
  name: string;
  signup_time: string;
  approval_state: string;
  offer_version_label: string;
  price_minor: string;
  currency: string;
};

function formatSignupTime(raw: string, locale: Locale): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Africa/Cairo',
    },
  ).format(date);
}

export function ApprovalQueue({
  items,
  workspaceId,
  messages,
  locale = 'en',
  westernDigits = false,
}: {
  items: Item[];
  workspaceId: string;
  messages: Messages;
  locale?: Locale;
  westernDigits?: boolean;
}) {
  if (!items.length)
    return <EmptyState title={messages['registrationApproval.empty']} />;
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table} role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              {messages['registrationApproval.name']}
            </th>
            <th scope="col" role="columnheader">
              {messages['registrationApproval.signupTime']}
            </th>
            <th scope="col" role="columnheader">
              {messages['registrationApproval.offer']}
            </th>
            <th scope="col" role="columnheader">
              {messages['registrationApproval.amount']}
            </th>
            <th scope="col" role="columnheader">
              {messages['registrationApproval.title']}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {items.map((item) => (
            <tr role="row" key={item.client_id}>
              <td role="cell">
                <span className={styles.mobileCellLabel} aria-hidden="true">
                  {messages['registrationApproval.name']}
                </span>
                <div className={styles.cellValue}>
                  <a
                    href={`/registration-approvals/${item.client_id}?workspace=${encodeURIComponent(workspaceId)}`}
                  >
                    <Bidi>{item.name}</Bidi>
                  </a>
                </div>
              </td>
              <td role="cell">
                <span className={styles.mobileCellLabel} aria-hidden="true">
                  {messages['registrationApproval.signupTime']}
                </span>
                <div className={styles.cellValue}>
                  <Bidi>{formatSignupTime(item.signup_time, locale)}</Bidi>
                </div>
              </td>
              <td role="cell">
                <span className={styles.mobileCellLabel} aria-hidden="true">
                  {messages['registrationApproval.offer']}
                </span>
                <div className={styles.cellValue}>
                  <Bidi>{item.offer_version_label}</Bidi>
                </div>
              </td>
              <td role="cell">
                <span className={styles.mobileCellLabel} aria-hidden="true">
                  {messages['registrationApproval.amount']}
                </span>
                <div className={styles.cellValue}>
                  <Bidi>
                    {formatMinorUnits(
                      item.price_minor,
                      item.currency,
                      locale,
                      westernDigits,
                    )}
                  </Bidi>
                </div>
              </td>
              <td role="cell">
                <span className={styles.mobileCellLabel} aria-hidden="true">
                  {messages['registrationApproval.title']}
                </span>
                <div className={styles.cellValue}>
                  <StatusBadge
                    status={item.approval_state}
                    messages={messages}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
