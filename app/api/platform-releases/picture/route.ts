import {
  MAX_PICTURE,
  poClient,
  savePicture,
} from '../../../../lib/platform-owner/releases.server';
import { fromThisApp, say } from '../../../../lib/releases/http';

export const dynamic = 'force-dynamic';

/** A picture for an update, as the file itself. */
export async function POST(request: Request) {
  if (!fromThisApp(request)) return say({ status: 'not_permitted' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > MAX_PICTURE)
    return say({ status: 'invalid' }, 413);
  // Whoever may not put one here is told before anything is read.
  if ('error' in (await poClient()))
    return say({ status: 'not_permitted' }, 403);
  const answer = await savePicture(Buffer.from(await request.arrayBuffer()));
  return say(
    answer,
    answer.status === 'ok'
      ? 200
      : answer.status === 'invalid'
        ? 415
        : answer.status === 'not_permitted'
          ? 403
          : 503,
  );
}
