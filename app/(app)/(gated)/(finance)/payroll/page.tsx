import { cookies } from 'next/headers';
import { PermissionDenied } from '../../../../../components/shell/wo/states';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { stateWords } from '../../../../../components/system-states/words';

/** Salaries are the platform owner's, and the layout draws them. Nobody else gets anything here, and nothing is read for them. */
export default async function PayrollPage() {
  const actor = await requireActor();
  if (actor.role === 'platform_owner') return null;
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const owner = actor.role === 'workspace_owner';
  const { title, body, act, other } =
    stateWords[locale][owner ? 'denied' : 'closed'];
  return (
    <div
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="payroll-denied"
    >
      <PermissionDenied
        title={title}
        body={body}
        links={
          owner
            ? [
                { href: '/team', label: act },
                { href: '/', label: other! },
              ]
            : undefined
        }
      />
    </div>
  );
}
