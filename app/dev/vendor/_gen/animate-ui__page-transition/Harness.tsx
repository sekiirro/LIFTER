// @ts-nocheck
'use client';
import { Tooltip } from 'radix-ui';
import * as Demo from './demos/animate-ui/page-transition';
const isComponent = (v) => typeof v === 'function' || (v && typeof v === 'object' && '$typeof' in v);
const pool = [Demo.default, ...Object.values(Demo.default && typeof Demo.default === 'object' && !('$typeof' in Demo.default) ? Demo.default : {}), ...Object.values(Demo)];
const Component = pool.find(isComponent);
// The site-level TooltipProvider the 21st demos assume is supplied by the harness.
export default function Harness() {
  return (
    <Tooltip.Provider>
      <Component />
    </Tooltip.Provider>
  );
}
