import { bodyOf, fromThisApp, say } from '../../../lib/releases/http';
import { keepNews, readNews } from '../../../lib/releases/news.server';

export const dynamic = 'force-dynamic';

/**
 * What's New of the person who is signed in. An address of its own, not a server action: those wait for each other, and
 * nothing somebody presses may wait behind this. What they did with an update is sent even while the page is closing.
 */
export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams;
  const news = await readNews(
    asked.get('app') ?? '',
    asked.get('workspace') || null,
  );
  return say(
    news,
    news.state === 'refused' ? 403 : news.state === 'failed' ? 503 : 200,
  );
}

export async function POST(request: Request) {
  if (!fromThisApp(request)) return say({ state: 'refused' }, 403);
  const body = await bodyOf(request, 1000);
  if (!body) return say({ state: 'refused' }, 400);
  const state = await keepNews(body.id, body.event, body.step);
  return say({ state }, state === 'ok' ? 200 : state === 'refused' ? 403 : 503);
}
