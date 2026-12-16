import { afterAll, beforeAll, expect, it } from 'vitest';
import { portalFixture, type PortalFixture } from './client-portal-fixture';

let portal: PortalFixture;

beforeAll(async () => {
  portal = await portalFixture();
});

afterAll(async () => portal?.close());

it('keeps the public directory page limit at 100', async () => {
  const { data, error } = await portal.fixture.woA.client.rpc(
    'staff_client_directory_v2',
    {
      p_workspace_id: portal.fixture.wsA.id,
      p_query: {
        search_tokens: [],
        filters: {},
        sort: { field: 'status', direction: 'asc' },
        page: { limit: 101, cursor: null },
      },
    },
  );

  expect(error).toBeNull();
  expect(data).toMatchObject({ status: 'invalid_input' });
});

it('restores the internal page flag after reading priorities', async () => {
  const priorityRead = await portal.fixture.woA.client.rpc('read_priorities', {
    p_workspace_id: portal.fixture.wsA.id,
    p_cursor: null,
    p_page_size: 100,
  });
  expect(priorityRead.error).toBeNull();
  expect(priorityRead.data).toMatchObject({ status: 'ok' });

  const { data, error } = await portal.fixture.woA.client.rpc(
    'staff_client_directory_v2',
    {
      p_workspace_id: portal.fixture.wsA.id,
      p_query: {
        search_tokens: [],
        filters: {},
        sort: { field: 'status', direction: 'asc' },
        page: { limit: 101, cursor: null },
      },
    },
  );

  expect(error).toBeNull();
  expect(data).toMatchObject({ status: 'invalid_input' });
});
