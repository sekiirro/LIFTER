import { CommandCenter } from '../../../../components/po/overview/CommandCenter';
import { parsePeriod } from '../../../../lib/platform-owner/command-center';
import { showcaseCommandCenter } from '../../../../lib/platform-owner/fixtures';

/** Command center preview with synthetic data (approvals/capacity/payroll simulated). */
export default async function ShowcasePlatformHome({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const period = parsePeriod((await searchParams).period);
  return (
    <CommandCenter
      model={showcaseCommandCenter(period)}
      period={period}
      preview
    />
  );
}
