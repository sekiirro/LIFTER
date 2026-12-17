import Link from 'next/link';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import {
  loadCommandCenter,
  parsePeriod,
} from '../../../lib/platform-owner/command-center.server';
import { poCopy } from '../../../lib/platform-owner/copy';
import { CommandCenter } from './CommandCenter';

/** Server entry for `/` when the actor is the Platform Owner (P4-1). */
export async function CommandCenterPage({
  query,
}: {
  query: { workspace?: string | string[]; period?: string | string[] };
}) {
  const period = parsePeriod(query.period);
  const workspace =
    typeof query.workspace === 'string' && query.workspace !== 'all'
      ? query.workspace
      : undefined;
  const result = await loadCommandCenter({ period, workspaceId: workspace });
  if (result.status !== 'ok') {
    const t = poCopy(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));
    return (
      <div className="po-cc-error" role="alert">
        <h1 className="m-0 text-title-2 text-label">{t.ccTitle}</h1>
        <p className="m-0 text-body text-label-secondary">{t.ccUnavailable}</p>
        <Link className="po-link-btn" href="/">
          {t.ccRetry}
        </Link>
      </div>
    );
  }
  return <CommandCenter model={result.model} period={period} />;
}
