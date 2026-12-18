import { cookies } from 'next/headers';
import starter from '../../../../../lib/forms/s14-starter-content.json';
import type { LabeledQuestion } from '../../../../../components/forms/QuestionFlow';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { IntakeShowcase } from '../../../../../components/cp/questionnaire/IntakeShowcase';
import { QuestionnaireHeader } from '../../../../../components/cp/questionnaire/QuestionnaireHeader';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';

export const dynamic = 'force-dynamic';

const STATES = ['ready', 'submitted', 'conflict'] as const;
type S = (typeof STATES)[number];

// Same shape the authorized loader produces: localized copy moves to `title`.
const questions = (
  starter.questions as unknown as Array<Record<string, unknown>>
).map(
  ({ label, ...q }) =>
    ({ ...q, title: q.title ?? label }) as unknown as LabeledQuestion,
);

export default async function IntakeShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const active: S = (STATES as readonly string[]).includes(state ?? '')
    ? (state as S)
    : 'ready';
  return (
    <PreviewFrame
      title="Intake form"
      banner={cpCopy(locale)('preview.banner')}
      basePath="/showcase/client/intake"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <IntakeShowcase
        locale={locale}
        questions={questions}
        initialState={active}
        header={
          <QuestionnaireHeader
            locale={locale}
            workspaceName="Iron Temple Gym"
          />
        }
      />
    </PreviewFrame>
  );
}
