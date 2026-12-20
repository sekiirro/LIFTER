import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { BrandScope } from '../../../../components/ui/BrandScope';
import { CpRoot } from '../../../../components/cp/core/CpRoot';
import { CpClientForm } from '../../../../components/cp/questionnaire/CpClientForm';
import { QuestionnaireHeader } from '../../../../components/cp/questionnaire/QuestionnaireHeader';
import { resolveClientBrand } from '../../../../lib/client-portal/brand';
import { isPendingIntakeAssignment } from '../../../../lib/client-portal/intake';
import { ClientFormUnavailable } from '../../../../components/forms/ClientFormUnavailable';
import { loadClientAssignment } from '../../../../lib/forms/client-assignment';
import {
  LOCALE_COOKIE,
  THEME_COOKIE,
  parseLocale,
  parseTheme,
} from '../../../../lib/design/preferences';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export default async function ClientFormAssignmentPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const [{ assignmentId }, preferences] = await Promise.all([
    params,
    cookies(),
  ]);
  const locale = parseLocale(preferences.get(LOCALE_COOKIE)?.value);
  const theme = parseTheme(preferences.get(THEME_COOKIE)?.value);
  if (!uuidPattern.test(assignmentId)) notFound();
  const assignment = await loadClientAssignment(assignmentId);
  if (assignment.status === 'not_found') notFound();
  if (assignment.status === 'unavailable')
    return <ClientFormUnavailable locale={locale} />;

  const [brand, pendingIntake] = await Promise.all([
    resolveClientBrand(),
    assignment.initialState === 'ready'
      ? isPendingIntakeAssignment(assignmentId)
      : Promise.resolve(false),
  ]);
  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <CpClientForm
          assignmentId={assignmentId}
          locale={locale}
          assignment={assignment}
          header={<QuestionnaireHeader locale={locale} theme={theme} />}
          introOnSubmit={pendingIntake}
        />
      </CpRoot>
    </BrandScope>
  );
}
