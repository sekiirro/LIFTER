'use server';

import { parsePeriod } from '../../lib/platform-owner/command-center';
import {
  loadDueDay,
  loadOverviewParts,
  loadWorkspaceHistory,
  OVERVIEW_PARTS,
} from '../../lib/platform-owner/command-center-overview.server';

/* Every loader checks for a Platform Owner itself and reads under that person's session. */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function readDashboardPartsAction(input: {
  period: string;
  parts: string[];
}) {
  const asked = Array.isArray(input?.parts) ? input.parts : [];
  return loadOverviewParts({
    period: parsePeriod(input?.period),
    parts: OVERVIEW_PARTS.filter((part) => asked.includes(part)),
  });
}
export async function readWorkspaceHistoryAction(input: {
  workspaceId: string;
  period: string;
}) {
  return UUID.test(String(input?.workspaceId))
    ? loadWorkspaceHistory({
        workspaceId: input.workspaceId,
        period: parsePeriod(input.period),
      })
    : null;
}
export async function readDueDayAction(input: { day: string; today: string }) {
  return DAY.test(String(input?.day)) && DAY.test(String(input?.today))
    ? loadDueDay({ day: input.day, today: input.today })
    : null;
}
