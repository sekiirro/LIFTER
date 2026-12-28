import Link from 'next/link';
import type { Actor } from '../../lib/auth/authorize';
import { roleHasCapability } from '../../lib/auth/capabilities';
import { getMessages } from '../../lib/i18n';
import { NewsEntry } from '../releases/whats-new/Entry';
import { SignOutForm } from '../auth/SignOutForm';
import styles from '../../app/login/login.module.css';

export function SalesHomeView({
  role,
  messages,
  preview = false,
}: {
  role: Actor['role'];
  messages: ReturnType<typeof getMessages>;
  preview?: boolean;
}) {
  const sample = preview ? '/showcase/sales' : '';
  return (
    <main className={styles.main} data-tour="sales-home-title">
      <h1>{messages['auth.signedIn']}</h1>
      {role && roleHasCapability(role, 'generate_registration_link') && (
        <a
          href={
            preview ? `${sample}/registration-links` : '/registration-links'
          }
          data-tour="sales-home-links"
        >
          {messages['registration.title']}
        </a>
      )}
      {role && roleHasCapability(role, 'author_forms') && (
        <Link href={preview ? `${sample}/registration-links` : '/forms'}>
          {messages['forms.staffTitle']}
        </Link>
      )}
      {role && roleHasCapability(role, 'record_payment') && (
        <Link
          href={preview ? '/showcase/wo/payments' : '/payments'}
          data-tour="sales-home-payments"
        >
          {messages['registrationApproval.dashboardPayments']}
        </Link>
      )}
      <NewsEntry icon={false} className="wn-plain" />
      {role === null && (
        <Link href="/account/status">
          {messages['registrationApproval.clientStatus']}
        </Link>
      )}
      {role && roleHasCapability(role, 'coaching_work') && (
        <Link href={preview ? '/showcase/wo/clients' : '/clients'}>
          {messages['staff.clientDirectory.title']}
        </Link>
      )}
      {role === null && (
        <Link href="/plans">{messages['client.portal.nav']}</Link>
      )}
      <SignOutForm
        label={messages['auth.signOut']}
        failureLabel={messages['states.error.description']}
        pendingLabel={messages['button.loading']}
        preview={preview}
      />
    </main>
  );
}
