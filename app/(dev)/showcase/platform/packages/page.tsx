import { PackagesStudio } from '../../../../../components/po/packages/PackagesStudio';
import { showcasePackages } from '../../../../../lib/platform-owner/fixtures';

/** Package studio preview: synthetic offers; publishing is simulated. */
export default function ShowcasePlatformPackages() {
  return <PackagesStudio data={showcasePackages()} preview />;
}
