import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import {
  DEFAULT_WIDTH,
  MAX_WIDTH,
  defaultLayout,
  fitColumns,
  gridTemplate,
  isDefaultLayout,
  layoutFromPreferences,
  layoutToPreferences,
  moveColumn,
  resolveColumns,
  setColumnVisible,
  setColumnWidth,
  stepColumn,
  tableMinWidth,
  visibleColumns,
} from '../../lib/client-directory/table-layout';
import { parseClientTablePreferenceInput } from '../../lib/client-directory/preferences';

const ids = (layout: ReturnType<typeof defaultLayout>) =>
  visibleColumns(layout).map((c) => c.id);

describe('table layout engine (CT-CTL-1, CT-CTL-2)', () => {
  it('defaults to the seven columns in order, all visible, fluid widths', () => {
    expect(ids(defaultLayout())).toEqual([
      'client',
      'status',
      'package',
      'trainer',
      'expiry',
      'urgency',
      'joined',
    ]);
    expect(isDefaultLayout(defaultLayout())).toBe(true);
  });

  it('hides and shows columns, never the pinned Client column', () => {
    let layout = setColumnVisible(defaultLayout(), 'trainer', false);
    expect(ids(layout)).not.toContain('trainer');
    layout = setColumnVisible(layout, 'client', false);
    expect(ids(layout)[0]).toBe('client');
    layout = setColumnVisible(layout, 'trainer', true);
    expect(ids(layout)).toContain('trainer');
    expect(isDefaultLayout(layout)).toBe(true);
  });

  it('reorders by drag position and keeps Client first', () => {
    const layout = moveColumn(defaultLayout(), 'urgency', 1);
    expect(ids(layout).slice(0, 3)).toEqual(['client', 'urgency', 'status']);
    expect(ids(moveColumn(defaultLayout(), 'status', 0))[0]).toBe('client');
    expect(ids(moveColumn(defaultLayout(), 'status', 7)).at(-1)).toBe('status');
    expect(ids(moveColumn(defaultLayout(), 'client', 4))[0]).toBe('client');
  });

  it('moves one step with the keyboard and stops at the edges', () => {
    const left = stepColumn(defaultLayout(), 'package', -1);
    expect(ids(left).slice(0, 3)).toEqual(['client', 'package', 'status']);
    const right = stepColumn(defaultLayout(), 'package', 1);
    expect(ids(right).slice(1, 4)).toEqual(['status', 'trainer', 'package']);
    expect(ids(stepColumn(defaultLayout(), 'status', -1))[1]).toBe('status');
    expect(ids(stepColumn(defaultLayout(), 'joined', 1)).at(-1)).toBe('joined');
  });

  it('keeps hidden columns in place when reordering visible ones', () => {
    let layout = setColumnVisible(defaultLayout(), 'package', false);
    layout = moveColumn(layout, 'expiry', 1);
    expect(ids(layout)).toEqual([
      'client',
      'expiry',
      'status',
      'trainer',
      'urgency',
      'joined',
    ]);
    layout = setColumnVisible(layout, 'package', true);
    expect(ids(layout)).toContain('package');
  });

  it('clamps widths, and a column at its default width stays fluid', () => {
    expect(
      visibleColumns(setColumnWidth(defaultLayout(), 'status', 5)).find(
        (c) => c.id === 'status',
      )!.width,
    ).toBeGreaterThanOrEqual(48);
    expect(
      visibleColumns(setColumnWidth(defaultLayout(), 'status', 9999)).find(
        (c) => c.id === 'status',
      )!.width,
    ).toBe(MAX_WIDTH);
    const resized = resolveColumns(
      setColumnWidth(defaultLayout(), 'status', 220),
    );
    expect(resized.find((c) => c.id === 'status')).toMatchObject({
      fluid: false,
      track: '220px',
    });
    expect(resized.find((c) => c.id === 'package')!.fluid).toBe(true);
  });

  it('adds a trailing spacer track only when no column is fluid', () => {
    expect(
      gridTemplate(resolveColumns(defaultLayout())).split(' minmax').length,
    ).toBeGreaterThan(1);
    let layout = defaultLayout();
    for (const id of Object.keys(
      DEFAULT_WIDTH,
    ) as (keyof typeof DEFAULT_WIDTH)[])
      layout = setColumnWidth(layout, id, DEFAULT_WIDTH[id] + 30);
    const template = gridTemplate(resolveColumns(layout));
    expect(template.endsWith('minmax(0, 1fr)')).toBe(true);
    expect(tableMinWidth(resolveColumns(layout))).toBeGreaterThan(
      tableMinWidth(resolveColumns(defaultLayout())),
    );
  });

  it('round-trips through the backend preference shape and passes its validator', () => {
    let layout = setColumnVisible(defaultLayout(), 'joined', false);
    layout = moveColumn(layout, 'urgency', 2);
    layout = setColumnWidth(layout, 'expiry', 260);
    const prefs = layoutToPreferences(layout);
    expect(prefs.columns).toHaveLength(7);
    expect(prefs.columns[0]).toMatchObject({ id: 'name', order: 0 });
    const parsed = parseClientTablePreferenceInput({
      workspaceId: '8c7b63e6-5cba-4948-b55e-cb76174b2f27',
      tableKey: 'clients',
      preferences: prefs,
    });
    expect(parsed?.preferences).toEqual(prefs);
    const restored = layoutFromPreferences(prefs);
    expect(ids(restored)).toEqual(ids(layout));
    expect(restored.find((c) => c.id === 'expiry')!.width).toBe(260);
    expect(restored.find((c) => c.id === 'joined')!.visible).toBe(false);
  });

  it('falls back to defaults for missing, partial or hostile stored preferences', () => {
    expect(isDefaultLayout(layoutFromPreferences(null))).toBe(true);
    expect(isDefaultLayout(layoutFromPreferences({ columns: [] }))).toBe(true);
    const partial = layoutFromPreferences({
      columns: [
        { id: 'status', visible: false, width: 9999, order: 3 },
        { id: 'bogus', visible: true, width: 100, order: 0 },
      ],
    });
    expect(ids(partial)).not.toContain('status');
    expect(partial.find((c) => c.id === 'status')!.width).toBe(MAX_WIDTH);
    expect(ids(partial)[0]).toBe('client');
  });
});

describe('fitColumns', () => {
  const first = {
    columns: [
      { id: 'name', visible: true, width: 306, order: 0 },
      { id: 'expiry', visible: true, width: 480, order: 1 },
    ],
  };
  it('lets untouched columns give way and keeps a sized one', () => {
    const untouched = fitColumns(
      resolveColumns(layoutFromPreferences(first)),
      first,
    );
    expect(untouched.find((c) => c.id === 'client')?.track).toBe(
      'minmax(var(--fit-client, 256px), 306px)',
    );
    const sized = fitColumns(
      resolveColumns(
        setColumnWidth(layoutFromPreferences(first), 'client', 320),
      ),
      first,
    );
    expect(sized.find((c) => c.id === 'client')?.track).toBe('320px');
    expect(sized.find((c) => c.id === 'expiry')?.min).toBe(270);
  });
});
