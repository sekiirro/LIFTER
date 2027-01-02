/** One form as the studio holds it. */
import type { StaffFormDraft } from '../forms/staff-contracts';
import type { Day } from './dates';
import type { Moment, Rule } from './delivery';

export type StudioForm = {
  draft: StaffFormDraft;
  /** The last published version; null until first published. */
  live: StaffFormDraft | null;
  publishedOn: Day | null;
  editedOn: Day;
  rule: Rule | null;
  role?: 'onboarding' | 'checkin';
  archived?: boolean;
  /** Sending still uses the version before the last published one. */
  behind?: boolean;
  /** What is published cannot be shown to a client. The studio never publishes such a form; one written another way can be. */
  shut?: boolean;
  /** How many of its published questions stand in no section. */
  lost?: number;
  /** The published version that is sent now. */
  sends?: number;
  /** False when publishing should not change what is sent. */
  follows?: boolean;
  /** How it was sent before its sending was switched off. Its history is told by that. */
  before?: Moment;
  /** A draft that never went live and that nothing depends on. */
  removable?: boolean;
};
