import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));
import {
  useWorkspaceThemeAsset,
  WorkspaceThemeAssets,
} from '../../components/cp/core/WorkspaceThemeAssets';
import { resolveClientBrand } from '../../lib/client-portal/brand';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const answer = (data: unknown, error: unknown = null) =>
  rpc.mockResolvedValue({ data, error });
beforeEach(() => rpc.mockReset());

describe('the look a client sees', () => {
  it('is what their own workspace published, asked of the database and not of the team list', async () => {
    answer({
      status: 'ok',
      workspaceId: WS,
      color: '#2e7d4f',
      cornerStyle: 'soft',
      backgroundTone: 'warm',
      slots: ['mascot'],
    });
    expect(await resolveClientBrand()).toEqual({
      workspaceId: WS,
      color: '#2E7D4F',
      cornerStyle: 'rounded',
      backgroundTone: 'warm',
      slots: ['mascot'],
    });
    expect(rpc).toHaveBeenCalledWith('client_workspace_look_read');
  });
  it('is LIFTER’s own without a published colour, without a workspace and when reading fails', async () => {
    answer({
      status: 'ok',
      workspaceId: WS,
      color: null,
      cornerStyle: 'standard',
      backgroundTone: 'neutral',
      slots: [],
    });
    expect(await resolveClientBrand()).toEqual({
      workspaceId: WS,
      cornerStyle: 'standard',
      backgroundTone: 'neutral',
      slots: [],
    });
    answer({ status: 'not_permitted' });
    expect(await resolveClientBrand()).toEqual({});
    answer(null, { message: 'down' });
    expect(await resolveClientBrand()).toEqual({});
  });
  it('asks only for pictures the workspace has', () => {
    const Two = () => (
      <>
        {useWorkspaceThemeAsset('mascot') ?? 'own'}|
        {useWorkspaceThemeAsset('chef') ?? 'own'}
      </>
    );
    expect(
      renderToStaticMarkup(
        <WorkspaceThemeAssets workspaceId={WS} slots={['mascot']}>
          <Two />
        </WorkspaceThemeAssets>,
      ),
    ).toMatch(/slot=mascot\|own$/);
  });
});
