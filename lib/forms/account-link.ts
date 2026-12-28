/**
 * Questions answered from the client's registration instead of being asked again. The link is the question's type and
 * the field it names: never its words, its id or its place, so it survives translation, copies, reordering and versions.
 */
import type { FormQuestion } from './validation';

export type AccountField = 'fullName' | 'dateOfBirth';
type Linkable = Pick<
  FormQuestion,
  'type' | 'profileField' | 'dateOfBirthField'
>;

export function accountField(q: Linkable): AccountField | null {
  if (q.type === 'profileText' && q.profileField === 'fullName')
    return 'fullName';
  if (q.type === 'computedAge' && q.dateOfBirthField === 'dateOfBirth')
    return 'dateOfBirth';
  return null;
}

/**
 * Whether this client still owes their birth date: the form always asks for the age and registration has no date.
 * A name is never missing: the database holds no client without one. An age under a condition stays quiet.
 */
export function needsBirthDate(
  questions: readonly (Linkable & Pick<FormQuestion, 'when'>)[],
  dateOfBirth: string | null | undefined,
): boolean {
  return (
    !dateOfBirth &&
    questions.some((q) => accountField(q) === 'dateOfBirth' && !q.when)
  );
}
