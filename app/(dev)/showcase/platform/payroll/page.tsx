import { PayrollStudio } from '../../../../../components/po/payroll/PayrollStudio';
import { showcasePayroll } from '../../../../../lib/platform-owner/fixtures';

/** Payroll studio preview: synthetic people; every step is simulated. */
export default function ShowcasePlatformPayroll() {
  const data = showcasePayroll();
  return (
    <PayrollStudio
      employees={data.employees}
      initialMonth={data.month}
      initialState={data.state}
      preview
    />
  );
}
