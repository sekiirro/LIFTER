'use client';
/** A coach's food requests in the app. */
import { useState, type ComponentProps } from 'react';
import { tpClientHref } from '../../../lib/trainer-portal/navigation';
import { firstOf, useSummary } from './CheckinsLive';
import { Food } from './Food';
import { foodPageOf, liveFood } from './live-food';

export function FoodLive({
  ws,
  raw,
  start,
}: {
  ws: string;
  raw: unknown;
  start: ComponentProps<typeof Food>['start'];
}) {
  const hand = useSummary(),
    [port] = useState(() => liveFood(ws, hand)),
    [first] = useState(() =>
      firstOf(raw, (x) => foodPageOf([x as Record<string, unknown>])),
    );
  return (
    <Food
      port={port}
      first={first}
      start={start}
      file={(client) => tpClientHref(client, ws)}
      lab={(a) =>
        `${tpClientHref(a.client!, ws, false, 'nutrition')}&request=${a.id}&from=requests`
      }
    />
  );
}
