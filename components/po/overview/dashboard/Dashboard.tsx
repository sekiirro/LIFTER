import { notFound } from 'next/navigation';
import { parsePeriod } from '../../../../lib/platform-owner/command-center';
import {
  FAILED,
  startOverview,
  type LateParts,
  type OverviewPart,
  type OverviewParts,
} from '../../../../lib/platform-owner/command-center-overview.server';
import { DashboardView } from './DashboardView';

/** Parts that answer within this time come with the page; the page does not wait longer for the rest. */
const TOGETHER = 1200;

/** The Platform Owner's Command Center. */
export async function Dashboard({
  query,
}: {
  query: { workspace?: string | string[]; period?: string | string[] };
}) {
  const period = parsePeriod(query.period);
  const started = await startOverview({ period });
  if (started.status === 'not_permitted') notFound();
  if (started.status === 'unavailable')
    return (
      <DashboardView
        page={{
          base: {
            period,
            asOf: new Date().toISOString(),
            month: null,
            previousMonth: null,
            workspaceTotal: null,
          },
          ready: FAILED,
          late: {},
        }}
      />
    );

  const ready: Partial<OverviewParts> = {};
  const keep = async (key: OverviewPart) =>
    Object.assign(ready, { [key]: await started.parts[key] });
  const keys = Object.keys(started.parts) as OverviewPart[];
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(keys.map(keep)),
    new Promise((done) => {
      timer = setTimeout(done, TOGETHER);
    }),
  ]);
  clearTimeout(timer);
  const late = Object.fromEntries(
    keys.flatMap((key) => (key in ready ? [] : [[key, started.parts[key]]])),
  ) as LateParts;
  return (
    <DashboardView
      page={{ base: started.base, ready: { ...ready }, late }}
      start={typeof query.workspace === 'string' ? query.workspace : undefined}
    />
  );
}
