import type { Release } from '../../../lib/platform-owner/releases';
import {
  checkPublish,
  loadReleaseStudio,
  moveRelease,
  publishRelease,
  releaseAudience,
  releaseHistory,
  releaseWorkspaces,
  removeRelease,
  saveDraft,
  type Hand,
} from '../../../lib/platform-owner/releases.server';
import { bodyOf, fromThisApp, say } from '../../../lib/releases/http';

export const dynamic = 'force-dynamic';

/**
 * Everything the Releases page asks for. An address of its own, not server actions: those wait for each other, and a
 * question like "did it go out?" must not wait behind the very message whose answer never came.
 * Each function checks that the platform owner is asking; the database checks it again.
 */
export async function POST(request: Request) {
  if (!fromThisApp(request)) return say({ status: 'not_permitted' }, 403);
  const body = await bodyOf(request, 500_000);
  if (!body) return say({ status: 'invalid' }, 400);
  const id = String(body.id ?? '');
  const hand = {
    revision: body.revision,
    writer: String(body.writer ?? ''),
    seq: body.seq,
  } as Hand;
  const answer = await (async () => {
    switch (body.do) {
      case 'load': {
        const data = await loadReleaseStudio();
        return 'releases' in data
          ? { status: 'ok', ...data }
          : { status: 'code' in data ? data.code : 'unavailable' };
      }
      case 'save':
        return saveDraft(body.release as Release, hand);
      case 'publish':
        return publishRelease(
          body.release as Release,
          hand,
          String(body.key ?? ''),
          body.at === null ? null : String(body.at),
        );
      case 'check':
        return checkPublish(id, String(body.key ?? ''));
      case 'move':
        return moveRelease(
          id,
          body.to as 'draft' | 'archived',
          Number(body.revision),
        );
      case 'remove':
        return removeRelease(id);
      case 'audience':
        return releaseAudience(
          body.workspaces === null ? null : (body.workspaces as string[]),
        );
      case 'history':
        return releaseHistory(id);
      case 'workspaces':
        return releaseWorkspaces(String(body.text ?? ''));
      default:
        return { status: 'invalid' };
    }
  })();
  return say(
    answer,
    answer.status === 'not_permitted'
      ? 403
      : answer.status === 'unavailable'
        ? 503
        : 200,
  );
}
