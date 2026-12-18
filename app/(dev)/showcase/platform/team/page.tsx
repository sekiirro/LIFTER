import { TeamDirectory } from '../../../../../components/po/team/TeamDirectory';
import {
  SHOWCASE_PICKER,
  showcaseTeam,
} from '../../../../../lib/platform-owner/fixtures';
import { parseTeamQuery } from '../../../../../lib/platform-owner/team';

/** People directory preview: synthetic staff; account creation is simulated. */
export default async function ShowcasePlatformTeam({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseTeamQuery(await searchParams);
  return (
    <TeamDirectory
      directory={showcaseTeam(query)}
      previewWorkspaces={SHOWCASE_PICKER}
    />
  );
}
