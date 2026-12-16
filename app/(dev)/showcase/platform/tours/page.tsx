import { TourStudio } from '../../../../../components/po/releases/TourStudio';
import {
  showcaseReleases,
  showcaseTours,
} from '../../../../../lib/platform-owner/fixtures/releases';

/** Tour builder preview: synthetic tours over synthetic sample pages. */
export default function ShowcasePlatformTours() {
  return (
    <TourStudio
      mode="preview"
      initialTours={showcaseTours()}
      initialReleases={showcaseReleases()}
    />
  );
}
