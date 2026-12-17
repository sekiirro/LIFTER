import type { Messages } from '../../../lib/i18n';
import type { WorkoutLabels } from './WorkoutReader';

/** Approved F17 workout labels (S58-PO-5) for the client reader. */
export function workoutLabels(m: Messages): WorkoutLabels {
  return {
    restDay: m['workout.export.restDay'],
    warmUp: m['workout.export.warmUp'],
    working: m['workout.export.working'],
    bodyweight: m['workout.export.bodyweight'],
    addedWeight: m['workout.export.addedWeight'],
    assisted: m['workout.export.assisted'],
    load: m['workout.export.load'],
    setType: m['workout.export.setType'],
    description: m['workout.export.description'],
    notes: m['workout.export.notes'],
    alternatives: m['workout.export.alternatives'],
  };
}
