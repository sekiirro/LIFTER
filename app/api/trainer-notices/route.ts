import { readTrainerNoticesAction } from '../../(app)/trainer-actions';
import { say } from '../../../lib/releases/http';

export const dynamic = 'force-dynamic';

/**
 * The coach's own notices, for the bell in the frame. An address of its own, not a server action: a page beside the frame
 * does not come to life while a server action of the frame is on its way, and everything pressed there waits behind it.
 * `?count=1`: the closed bell, which carries only how many are unread, never the notices themselves.
 */
export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams;
  const workspace = asked.get('workspace');
  const notices = await readTrainerNoticesAction(workspace || undefined);
  if (notices.status !== 'ok') return say(notices, 503);
  if (asked.get('count') === '1')
    return say({
      status: 'ok',
      unread: notices.notices.filter((n) => !n.readAt).length,
    });
  return say(notices);
}
