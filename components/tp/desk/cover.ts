/** One line after a review done for a colleague. The server alone decides whether it counts; this only says it, in the words of
 *  the client's file. */
import type { Cover } from '../../../lib/trainer-portal/coach-today';
import type { Say } from './say';

const NOT_COUNTED: Record<string, [ar: string, en: string]> = {
  was_clients_coach: [
    'العميل كان معاك بعد ما بعتها',
    'the client was yours after sending it',
  ],
  no_responsible_coach: [
    'ماكانش فيه مدرب مسؤول عنها',
    'no coach was responsible for it',
  ],
  not_client_submitted: [
    'العميل ما بعتهاش بنفسه، أو الفريق صحّح فيها',
    'the client did not send it alone, or the team corrected it',
  ],
  answers_not_opened: [
    'ما اتسجلش إنك فتحتها الأول',
    'opening it first was not recorded',
  ],
};
/** Named, because the next client's answers are on the screen already while this is read. */
export function coverLine(got: Cover | null, name: string, { t }: Say): string {
  if (!got)
    return t(
      `متابعة ${name} اتسجلت. الرد على التغطية ما وصلش، هتلاقيه في شغلي.`,
      `${name}’s check-in is recorded. Whether this cover counts did not come back. You will find it in My work.`,
    );
  if (got.status === 'earned' || got.status === 'confirmed')
    return t(
      `متابعة ${name} اتسجلت. التغطية اتحسبت: ${got.points} نقطة ليك.`,
      `${name}’s check-in is recorded. The cover counted: ${got.points} point for you.`,
    );
  if (got.status === 'held')
    return t(
      `متابعة ${name} اتسجلت. التغطية مستنية تتراجع قبل ما تتحسب.`,
      `${name}’s check-in is recorded. The cover is waiting to be checked before it counts.`,
    );
  const why = NOT_COUNTED[got.reason ?? ''];
  return why
    ? t(
        `متابعة ${name} اتسجلت. ما اتحسبتش تغطية: ${why[0]}.`,
        `${name}’s check-in is recorded. It did not count as cover: ${why[1]}.`,
      )
    : t(
        `متابعة ${name} اتسجلت. ما اتحسبتش تغطية.`,
        `${name}’s check-in is recorded. It did not count as cover.`,
      );
}
