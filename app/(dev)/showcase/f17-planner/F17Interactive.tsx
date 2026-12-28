'use client';

// F17 T052 design-gate interactive island (FR-024; SC-013).
//
// The global templates: their list and the wizard that hands them to workspaces.
// Callbacks are local only; nothing is saved or fetched. The rest of the first
// planner was replaced by the Exercise Lab (/showcase/exercise-lab).

import type { Locale } from '../../../../lib/design/preferences';
import { TemplateAssignWizard } from '../../../../components/workout-planner/TemplateAssignWizard';
import { TemplateManager } from '../../../../components/workout-planner/TemplateManager';
import {
  F17_RECEIPT,
  F17_TEMPLATES,
  F17_WIZARD_TEMPLATES,
  F17_WIZARD_WORKSPACES,
} from './fixtures';

export function F17Interactive({ locale }: { locale: Locale }) {
  return (
    <>
      <section data-section="manager-po">
        <TemplateManager
          locale={locale}
          role="PO"
          templates={F17_TEMPLATES}
          onLoad={() => {}}
          onCreate={() => {}}
          onEdit={() => {}}
        />
      </section>
      <section data-section="manager-trainer">
        <TemplateManager
          locale={locale}
          role="Trainer"
          templates={F17_TEMPLATES}
          onLoad={() => {}}
          onCreate={() => {}}
          onEdit={() => {}}
        />
      </section>
      <section data-section="manager-empty">
        <TemplateManager
          locale={locale}
          role="Trainer"
          templates={[]}
          onLoad={() => {}}
          onCreate={() => {}}
          onEdit={() => {}}
        />
      </section>
      <section data-section="wizard-step-1">
        <TemplateAssignWizard
          locale={locale}
          role="PO"
          templates={F17_WIZARD_TEMPLATES}
          workspaces={F17_WIZARD_WORKSPACES}
          receipt={null}
          initialStep={1}
        />
      </section>
      <section data-section="wizard-step-2">
        <TemplateAssignWizard
          locale={locale}
          role="PO"
          templates={F17_WIZARD_TEMPLATES}
          workspaces={F17_WIZARD_WORKSPACES}
          receipt={null}
          initialStep={2}
        />
      </section>
      <section data-section="wizard-step-3">
        <TemplateAssignWizard
          locale={locale}
          role="PO"
          templates={F17_WIZARD_TEMPLATES}
          workspaces={F17_WIZARD_WORKSPACES}
          receipt={F17_RECEIPT}
          initialStep={3}
        />
      </section>
    </>
  );
}
