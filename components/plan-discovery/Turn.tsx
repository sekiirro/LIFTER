import { num, signed } from './copy';

/** A figure that is replaced by its new value. It never passes through values that are not true, so a difference can be read at any moment. */
export function Turn({ value, sign }: { value: number; sign?: boolean }) {
  return (
    <bdi key={value} className="d3-turn" dir="ltr">
      {sign ? signed(value) : num(value)}
    </bdi>
  );
}
