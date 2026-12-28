import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tint } from '../../design-system/tokens.source.mjs';
import { lookup } from '../../scripts/design-value.mjs';

const { roles } = JSON.parse(
  readFileSync('docs/lifter-design/foundations/typography.json', 'utf8'),
);

describe('design-value lookup', () => {
  it('prints every type role exactly as the source file has it', async () => {
    for (const id of Object.keys(roles)) {
      const { text, missing } = await lookup([id]);
      expect(missing).toEqual([]);
      expect(text).toContain(`type role ${id} (`);
      for (const profile of ['desktop', 'mobile']) {
        for (const lang of ['en', 'ar']) {
          const v = roles[id][profile][lang];
          expect(text).toContain(
            `${profile} ${lang}: size ${v.size}px, line height ${v.leading}px, weight ${v.weight}, tracking ${v.tracking}px`,
          );
        }
      }
    }
  });

  it('does not mix up roles whose names start the same', async () => {
    const { text } = await lookup(['tableHeader']);
    expect(text).toContain('type role tableHeader (');
    expect(text).toContain(
      'different role, similar name: type role tableHeaderSortable (',
    );
  });

  it.each([
    ['sortable-table-header', 'type role tableHeaderSortable ('],
    ['sortable table header mobile Arabic', 'type role tableHeaderSortable ('],
    ['fieldLabel', 'type role formLabel ('],
    ['form-field-label', 'type role formLabel ('],
    ['primary button label', 'type role buttonPrimary ('],
    ['toolbar button', 'type role buttonSmall ('],
    ['primary button fill', 'tint.dark.tint-fill = '],
    ['link', 'tint.dark.tint-text = '],
    [tint.light['tint-fill'], 'tint.light.tint-fill = '],
    ['spacing', 'space.4 = 16'],
    [
      'close target',
      'controls.Close target = {"finePointer":"32–40","touch":"44–48"}',
    ],
    [
      'main field',
      'controls.Main field = {"finePointer":"40–44","touch":"48–52"}',
    ],
    [
      'button compact',
      'controls.Button compact / default / large / prominent = {"finePointer":"32 / 40 / 48 / 52","touch":"44 / 48 / 52 / 56"}',
    ],
  ])('finds the right value for "%s"', async (term, expected) => {
    const { text, missing } = await lookup([term]);
    expect(missing).toEqual([]);
    expect(text).toContain(expected);
  });

  it('marks single-surface colours', async () => {
    const { text } = await lookup(['forms-studio-link']);
    expect(text).toContain('Forms Studio only');
  });

  it('reads shipped colours and reports unknown names', async () => {
    const { text, missing } = await lookup(['tint-fill', 'no-such-token']);
    expect(text).toContain(
      `tint.light.tint-fill = "${tint.light['tint-fill']}"`,
    );
    expect(text).toContain(`tint.dark.tint-fill = "${tint.dark['tint-fill']}"`);
    expect(missing).toEqual(['no-such-token']);
  });

  it('stays short enough not to be cut off', async () => {
    const { text } = await lookup(['button', 'table', 'label', 'light']);
    expect(text.length).toBeLessThan(16_000);
  });
});
