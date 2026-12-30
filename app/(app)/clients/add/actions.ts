'use server';

/** What the window for adding people asks of the server. The server code comes in when it is called (data-loading rule 8). */
import type {
  Added,
  AddFirst,
  InUse,
} from '../../../../lib/client-accounts/add';

export async function openAddAction(
  ws: string,
): Promise<AddFirst | 'denied' | null> {
  const { readAddFirst } =
    await import('../../../../lib/client-accounts/add.server');
  return readAddFirst(ws);
}
export async function inUseAction(
  ws: string,
  people: unknown,
): Promise<InUse[] | null> {
  const { readInUse } =
    await import('../../../../lib/client-accounts/add.server');
  return readInUse(ws, people);
}
export async function addPeopleAction(
  ws: string,
  people: unknown,
): Promise<Added[] | null> {
  const { addPeople } =
    await import('../../../../lib/client-accounts/add.server');
  return addPeople(ws, people);
}
