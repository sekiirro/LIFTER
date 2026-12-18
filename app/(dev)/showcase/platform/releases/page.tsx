import { ReleaseStudio } from '../../../../../components/po/releases/ReleaseStudio';
import {
  showcaseReleaseWorkspaces,
  showcaseReleases,
  showcaseTours,
} from '../../../../../lib/platform-owner/fixtures/releases';

/** Changelog Studio preview: synthetic releases; publishing is simulated. */
export default function ShowcasePlatformReleases() {
  return (
    <ReleaseStudio
      mode="preview"
      initialReleases={showcaseReleases()}
      initialTours={showcaseTours()}
      previewWorkspaces={showcaseReleaseWorkspaces}
    />
  );
}
