import { readTrainerNoticesAction } from '../../(app)/trainer-actions';
import { say } from '../../../lib/releases/http';

export const dynamic = 'force-dynamic';

/**
 * The coach's own notices, for the bell in the frame. An address of its own, not a server action: a page beside the frame
 * does not come to life while a server action of the frame is on its way, and everything pressed there waits behind it.
 */
export async function GET(request: Request) {
  const workspace = new URL(request.url).searchParams.get('workspace');
  const notices = await readTrainerNoticesAction(workspace || undefined);
  return say(notices, notices.status === 'ok' ? 200 : 503);
}
