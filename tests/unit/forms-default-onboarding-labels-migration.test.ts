import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import starter from '../../lib/forms/s14-starter-content.json';

const embeddedIn = (file: string) =>
  [
    ...readFileSync(`supabase/migrations/${file}`, 'utf8').matchAll(
      /decode\('([A-Za-z0-9+/=]+)'/g,
    ),
  ].map((match) =>
    JSON.parse(Buffer.from(match[1]!, 'base64').toString('utf8')),
  );
// TP-PO-1 shipped the English-labels starter; W7 (S96-PO-4, N01 five cards)
// re-embeds the current starter. The latest provisioner must carry it.
const tpPo1 = embeddedIn('20270119210000_tp_po1_first_step_english_labels.sql');
const embedded = embeddedIn('20270128103000_w7_n01_choice_descriptions.sql');

describe('TP-PO-1 default onboarding English labels migration', () => {
  it('embeds the current starter definition in the backfill and the provisioner', () => {
    expect(tpPo1).toHaveLength(2);
    expect(tpPo1[0]).toEqual(tpPo1[1]);
    expect(embedded.slice(-2)).toEqual([starter, starter]);
    // W7 only replaces an exact untouched TP-PO-1 draft.
    expect(embedded[0]).toEqual(tpPo1[0]);
  });

  it('ships no empty English option label', () => {
    const labels = starter.questions.flatMap((question) =>
      'optionLabels' in question ? (question.optionLabels ?? []) : [],
    );
    expect(labels.length).toBeGreaterThanOrEqual(21);
    expect(labels.filter((label) => !label.en.trim())).toEqual([]);
  });
});
