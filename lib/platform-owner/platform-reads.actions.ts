'use server';

import {
  loadPlatformClientCounts,
  loadPlatformPaymentQueue,
  loadPlatformWorkforceRollup,
  searchPlatformClients,
} from './platform-reads.server';

export async function loadPlatformClientCountsAction(
  input: Parameters<typeof loadPlatformClientCounts>[0],
) {
  return loadPlatformClientCounts(input);
}

export async function loadPlatformWorkforceRollupAction(
  input: Parameters<typeof loadPlatformWorkforceRollup>[0] = {},
) {
  return loadPlatformWorkforceRollup(input);
}

export async function loadPlatformPaymentQueueAction(
  input: Parameters<typeof loadPlatformPaymentQueue>[0],
) {
  return loadPlatformPaymentQueue(input);
}

export async function searchPlatformClientsAction(
  input: Parameters<typeof searchPlatformClients>[0],
) {
  return searchPlatformClients(input);
}
