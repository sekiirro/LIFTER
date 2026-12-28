// F17 T052 design-gate fixtures: merged-UI samples only (FR-024; SC-013).
//
// Every string a component renders comes from PO-approved
// `lib/i18n/messages` via the component itself; this module holds only
// structural fixture data (ids, counts, synthetic names) and no UI copy.

import type { AssignReceiptItem } from '../../../../components/workout-planner/TemplateAssignWizard';
import type { TemplateSummary } from '../../../../components/workout-planner/TemplateManager';
import type { WorkoutExportPayload } from '../../../../lib/workout-planner/export-payload';

export const F17_TEMPLATES: TemplateSummary[] = [
  {
    id: 'gate-global-1',
    name: 'Global Strength',
    scope: 'global',
    version: 2,
    retired: false,
  },
  {
    id: 'gate-own-1',
    name: 'Kendo Power',
    scope: 'own',
    version: 1,
    retired: false,
  },
  {
    id: 'gate-assigned-1',
    name: 'Kendo Copy of Global Strength',
    scope: 'assigned',
    version: 1,
    retired: false,
    originName: 'Global Strength',
    originVersion: 2,
  },
  {
    id: 'gate-assigned-2',
    name: 'Old Assigned Copy',
    scope: 'assigned',
    version: 3,
    retired: true,
    originName: 'Global Strength',
    originVersion: 1,
  },
];

export const F17_WIZARD_TEMPLATES = [
  { id: 'gate-global-1', name: 'Global Strength', retired: false },
  { id: 'gate-global-2', name: 'Old Global Base', retired: true },
];

export const F17_WIZARD_WORKSPACES = [
  { id: 'ws-kendo', name: 'Kendo' },
  { id: 'ws-alpha', name: 'Alpha' },
  { id: 'ws-beta', name: 'Beta' },
];

export const F17_RECEIPT: AssignReceiptItem[] = [
  {
    workspaceId: 'ws-kendo',
    workspaceName: 'Kendo',
    outcome: 'assigned',
    copiedTemplateIds: ['gate-global-1'],
    skippedTemplateIds: [],
  },
  {
    workspaceId: 'ws-alpha',
    workspaceName: 'Alpha',
    outcome: 'skipped_already_assigned',
    copiedTemplateIds: [],
    skippedTemplateIds: ['gate-global-1'],
  },
  {
    workspaceId: 'ws-beta',
    workspaceName: 'Beta',
    outcome: 'no_copies',
    copiedTemplateIds: [],
    skippedTemplateIds: [],
  },
];

export const F17_PRINT_PAYLOAD: WorkoutExportPayload = {
  planTitle: 'Hypertrophy Block A',
  planIdentity: 'LFT-0042 · Revision 2',
  planNotes: 'Plan note: keep progressive overload steady.',
  documentNotes: 'Document note: log every working set.',
  days: [
    {
      kind: 'session',
      title: 'Upper Body Push',
      notes: 'Day 1 note: warm up shoulders well.',
      items: [
        {
          name: 'Incline Dumbbell Press',
          description: '30-degree bench, controlled eccentric',
          reps: { min: 8, max: 10 },
          restSec: 120,
          rir: 2,
          notes: 'Pause 1s at the bottom',
          alternatives: [{ name: 'Barbell Incline Press' }],
          videoUrl: 'https://video.example.com/incline-db-press',
          sets: [
            { type: 'warmup', load: { mode: 'bodyweight' } },
            {
              type: 'working',
              load: { mode: 'added_weight', value: '32.5', unit: 'kg' },
            },
          ],
        },
        {
          name: 'Plank Hold',
          reps: { value: 45 },
          restSec: 60,
          rir: 0,
          notes: 'Zero-set entry still renders prescriptions',
          alternatives: [],
          sets: [],
        },
      ],
    },
    {
      kind: 'rest',
      title: 'Recovery',
      notes: 'Walk 20 minutes.',
      items: [],
    },
  ],
};
