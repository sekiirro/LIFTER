import { PlatformReports } from '../../../../../components/po/reports/PlatformReports';
import { showcaseReport } from '../../../../../lib/platform-owner/fixtures';

/** Platform reports preview: synthetic month; nothing is read from the database. */
export default function ShowcasePlatformReports() {
  const report = showcaseReport();
  return (
    <PlatformReports
      report={report}
      month={report.month}
      current={report.current}
      preview
    />
  );
}
