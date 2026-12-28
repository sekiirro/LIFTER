// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequestBanner } from '../../components/plans/nutrition/nx/request/RequestBanner';
import { getMessages } from '../../lib/i18n';
import type { NutritionSnapshotEntry } from '../../lib/plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';
import {
  approvalOutcome,
  parseLabRequestId,
} from '../../lib/progress-coaching/food-replacement/lab-request';

const approve = vi.hoisted(() => vi.fn());
vi.mock('../../lib/progress-coaching/food-replacement/lab-actions', () => ({
  approveLabRequestAction: approve,
}));
vi.mock('../../components/plans/nutrition/nx/request/FoodPicker', () => ({
  FoodPicker: ({ onPick }: { onPick: (food: unknown) => boolean }) => (
    <button
      type="button"
      data-testid="pick"
      onClick={() =>
        onPick({
          foodId: FOOD,
          foodVersion: 1,
          quantity: { value: '120', unit: { kind: 'basis', value: 'g' } },
        })
      }
    />
  ),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const FOOD = '22222222-2222-4222-8222-222222222222';
const quantity = { value: '100', unit: { kind: 'basis', value: 'g' } };
const alternative = (id: string) => ({
  id,
  foodId: FOOD,
  foodVersion: 1,
  quantity,
});

const documentWith = (alternatives: unknown[]) =>
  ({
    schemaVersion: 1,
    structure: 'single_day',
    implicitDayTypeId: 'dt',
    dayTypes: [{ id: 'dt', name: { en: 'Day', ar: 'يوم' } }],
    meals: [
      {
        id: 'meal',
        name: { en: 'Lunch', ar: 'الغدا' },
        items: [
          { id: ID, foodId: FOOD, foodVersion: 1, quantity, alternatives },
        ],
      },
    ],
  }) as unknown as NutritionDocumentV1;

const foods = [
  {
    kind: 'basis',
    basis: 'g',
    foodId: FOOD,
    version: 1,
    names: { en: 'Rice', ar: 'رز' },
  },
] as unknown as NutritionSnapshotEntry[];

let host: HTMLDivElement;
let root: Root;
const onApproved = vi.fn();

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  approve.mockReset();
  onApproved.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render({
  locale = 'en' as 'en' | 'ar',
  alternatives = [] as unknown[],
  draftPrepared = false,
  itemId = ID,
  dirty = false,
} = {}) {
  await act(async () =>
    root.render(
      <RequestBanner
        locale={locale}
        m={getMessages(locale)}
        workspaceId="ws"
        planId="plan"
        clientName="Mona"
        request={{ id: ID, itemId, text: 'no rice', draftPrepared }}
        document={documentWith(alternatives)}
        foods={foods}
        draftVersion={4}
        dirty={dirty}
        busy={false}
        onFoods={() => {}}
        onApproved={onApproved}
      />,
    ),
  );
}
const find = (id: string) =>
  host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
const click = (id: string) => act(async () => find(id)!.click());
const choose = async () => {
  await click('request-choose');
  await click('pick');
};

describe('parseLabRequestId', () => {
  it('accepts only a well-formed request id', () => {
    expect(parseLabRequestId(`?tab=nutrition&request=${ID}`)).toBe(ID);
    expect(parseLabRequestId('?request=abc')).toBeNull();
    expect(parseLabRequestId(`?request=${ID}%27`)).toBeNull();
    expect(parseLabRequestId('?tab=nutrition')).toBeNull();
  });

  it('maps every closed status to a banner state', () => {
    expect(approvalOutcome('prepared')).toBe('approved');
    expect(approvalOutcome('stale_version')).toBe('conflict');
    expect(approvalOutcome('denied')).toBe('denied');
    expect(approvalOutcome('cap_reached')).toBe('cap');
    expect(approvalOutcome('unavailable')).toBe('failed');
    expect(approvalOutcome('key_conflict')).toBe('failed');
  });
});

describe('RequestBanner', () => {
  it('is a focused region naming the client, food and meal', async () => {
    await render();
    const region = find('request-banner') as unknown as HTMLElement;
    expect(region.tagName).toBe('SECTION');
    expect(document.activeElement).toBe(region);
    expect(
      document.getElementById(region.getAttribute('aria-labelledby')!)
        ?.textContent,
    ).toBe('Resolving Mona’s request');
    expect(region.textContent).toContain('Replace ⁨Rice⁩ in ⁨Lunch · Day⁩.');
    expect(find('request-approve')).toBeNull();
  });

  it('writes Egyptian Arabic with Western digits', async () => {
    await render({ locale: 'ar' });
    await choose();
    expect(host.textContent).toContain('بدّل');
    expect(host.textContent).toContain('120');
    expect(host.textContent).not.toMatch(/[٠-٩]/);
  });

  it('sends the chosen food with the held draft version and shows approval', async () => {
    const draft = { document: documentWith([]), version: 5 };
    approve.mockResolvedValue({ status: 'prepared', draft });
    await render();
    await choose();
    await click('request-approve');
    expect(approve).toHaveBeenCalledWith(
      { workspaceId: 'ws', planId: 'plan' },
      expect.objectContaining({
        requestId: ID,
        foodId: FOOD,
        foodVersion: 1,
        replaceAlternativeId: null,
        expectedDraftVersion: 4,
        operationKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      }),
    );
    expect(onApproved).toHaveBeenCalledWith(draft);
    expect(host.textContent).toContain('stays a draft until you use');
    expect(find('request-approve')).toBeNull();
  });

  it('asks for a reload when the draft changed', async () => {
    approve.mockResolvedValue({ status: 'stale_version' });
    await render();
    await choose();
    await click('request-approve');
    expect(host.textContent).toContain('Reload, then approve again');
    expect(host.textContent).toContain('Reload');
    expect(onApproved).not.toHaveBeenCalled();
  });

  it('retries a failed call with the same operation key', async () => {
    approve.mockRejectedValueOnce(new Error('offline'));
    approve.mockResolvedValueOnce({ status: 'denied' });
    await render();
    await choose();
    await click('request-approve');
    await click('request-approve');
    const keys = approve.mock.calls.map((call) => call[1].operationKey);
    expect(keys[0]).toBe(keys[1]);
    expect(host.textContent).toContain('don’t have access');
  });

  it('needs an alternative to replace when the food already has three', async () => {
    await render({
      alternatives: ['a', 'b', 'c'].map((id) => alternative(id)),
    });
    await choose();
    expect(find('request-approve')!.disabled).toBe(true);
    const select = host.querySelector('select')!;
    await act(async () => {
      select.value = 'b';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(find('request-approve')!.disabled).toBe(false);
  });

  it('waits for autosave and offers nothing once prepared or gone', async () => {
    await render({ dirty: true });
    await choose();
    expect(find('request-approve')!.disabled).toBe(true);
    await act(async () => root.render(null));
    await render({ draftPrepared: true });
    expect(find('request-choose')).toBeNull();
    expect(host.textContent).toContain('already in the draft');
    await act(async () => root.render(null));
    await render({ itemId: 'gone' });
    expect(find('request-choose')).toBeNull();
    expect(host.textContent).toContain('no longer in the draft');
  });
});
