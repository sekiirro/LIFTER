import { beforeEach, describe, expect, it, vi } from 'vitest';

const read = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('../../app/(app)/trainer-actions', () => ({
  readTrainerNoticesAction: read,
}));
import { noticesIn } from '../../lib/trainer-portal/notices';
import { GET } from '../../app/api/trainer-notices/route';

const ask = (query = '') =>
  GET(new Request(`http://localhost/api/trainer-notices${query}`));
beforeEach(() => read.mockReset());

describe('the coach’s notices for the bell', () => {
  it('are those of the workspace on the screen, and kept nowhere on the way', async () => {
    read.mockResolvedValue({ status: 'ok', notices: [{ noticeId: 'n' }] });
    const answer = await ask('?workspace=w');
    expect(read).toHaveBeenCalledExactlyOnceWith('w');
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toContain('no-store');
    expect(await answer.json()).toEqual({
      status: 'ok',
      notices: [{ noticeId: 'n' }],
    });
  });
  it('are asked for all workspaces where none is open', async () => {
    read.mockResolvedValue({ status: 'ok', notices: [] });
    await ask('?workspace=');
    expect(read).toHaveBeenCalledExactlyOnceWith(undefined);
  });
  it('say so when they may not or cannot be read', async () => {
    read.mockResolvedValue({ status: 'unavailable' });
    const answer = await ask();
    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({ status: 'unavailable' });
  });
});

describe('what the bell takes from an answer', () => {
  const notice = {
    noticeId: 'n',
    workspaceId: 'w',
    requestId: 'r',
    kind: 'plan_overdue',
    createdAt: '2026-12-21T23:16:16.264Z',
    readAt: null,
    dueAt: '2026-12-22T23:16:16.264Z',
  };
  it('is a list in which every notice can be drawn', () => {
    expect(noticesIn({ status: 'ok', notices: [notice] })).toEqual([notice]);
    expect(noticesIn({ status: 'ok', notices: [] })).toEqual([]);
  });
  it.each([
    null,
    '<html>',
    { status: 'unavailable' },
    { status: 'ok' },
    { status: 'ok', notices: [null] },
    { status: 'ok', notices: [{ ...notice, kind: 'toString' }] },
    { status: 'ok', notices: [{ ...notice, createdAt: 'soon' }] },
    { status: 'ok', notices: [{ ...notice, readAt: undefined }] },
    { status: 'ok', notices: [{ ...notice, dueAt: null }] },
    { status: 'ok', notices: [notice, { ...notice, clientName: {} }] },
  ])('is nothing when it is something else: %j', (answer) => {
    expect(noticesIn(answer)).toBeNull();
  });
});
