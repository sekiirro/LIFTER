import { Stage } from '../../../../../components/forms-studio/Stage';

export const dynamic = 'force-dynamic';

/** /showcase/trainer/forms: Forms Studio on sample data, inside the trainer's shell. Nothing here is saved or sent. */
export default function ShowcaseTrainerForms() {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
  }).format(new Date());
  return <Stage today={today} scene="day" />;
}
