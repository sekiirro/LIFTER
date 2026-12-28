/** Dividing a price. Amounts are whole minor units and always add up to the price; nothing here can lose a piastre. */
import type { Installment } from '../../../lib/registration-links/validation';

export type Mode = 'full' | 'split' | 'custom';
export type Part = { amount: bigint; days: number };
export type Plan = { mode: Mode; parts: Part[] };
export const MAX_PARTS = 12;
export const MAX_DAYS = 3650;

/** As equal as whole currency units allow; the first payment takes what is left over. */
export function even(price: bigint, n: number, unit: bigint): bigint[] {
  const step = price >= BigInt(n) * unit ? unit : 1n;
  const each = (price / BigInt(n) / step) * step;
  return Array.from({ length: n }, (_, i) =>
    i ? each : price - each * BigInt(n - 1),
  );
}
const isEven = (parts: Part[], price: bigint, unit: bigint) => {
  const to = even(price, parts.length, unit);
  return parts.every((p, i) => p.amount === to[i]);
};
export const canDivide = (price: bigint) => price >= 2n;

export function planFor(
  mode: Mode,
  price: bigint,
  unit: bigint,
  from?: Plan,
): Plan {
  if (mode === 'full' || !canDivide(price))
    return { mode: 'full', parts: [{ amount: price, days: 0 }] };
  if (mode === 'split') {
    const [a, b] = even(price, 2, unit);
    /* Coming from a custom plan of two, the first amount is kept. */
    const first =
      from?.parts.length === 2 && total(from.parts) === price
        ? from.parts[0]!.amount
        : a!;
    return {
      mode,
      parts: [
        { amount: first, days: 0 },
        { amount: from ? price - first : b!, days: 30 },
      ],
    };
  }
  if (from && from.parts.length > 1 && total(from.parts) === price)
    return { mode, parts: from.parts };
  const n = price >= 3n ? 3 : 2;
  return {
    mode,
    parts: even(price, n, unit).map((amount, i) => ({ amount, days: i * 30 })),
  };
}
export const total = (parts: readonly Part[]) =>
  parts.reduce((sum, p) => sum + p.amount, 0n);

/** The same plan for another price: same payments, same days, the same proportions. */
export function rescale(
  plan: Plan,
  was: bigint,
  price: bigint,
  unitWas: bigint,
  unit: bigint,
): Plan {
  const n = plan.parts.length;
  if (n < 2 || price < BigInt(n)) return planFor('full', price, unit);
  if (isEven(plan.parts, was, unitWas)) {
    const to = even(price, n, unit);
    return {
      ...plan,
      parts: plan.parts.map((p, i) => ({ ...p, amount: to[i]! })),
    };
  }
  const step = price >= BigInt(n) * unit * 10n ? unit : 1n;
  let rest = price;
  const parts = plan.parts.map((p) => ({ ...p }));
  for (let i = n - 1; i > 0; i--) {
    let a = ((price * p(plan, i)) / was / step) * step;
    if (a < 1n) a = 1n;
    const room = rest - BigInt(i);
    if (a > room) a = room;
    parts[i]!.amount = a;
    rest -= a;
  }
  parts[0]!.amount = rest;
  return { ...plan, parts };
}
const p = (plan: Plan, i: number) => plan.parts[i]!.amount;

export const maxAmount = (parts: readonly Part[]) =>
  total(parts) - BigInt(parts.length - 1);
/** What one payment gains comes from the ones after it, then from the ones before. */
export function setAmount(parts: readonly Part[], i: number, to: bigint) {
  const max = maxAmount(parts);
  const value = to < 1n ? 1n : to > max ? max : to;
  const next = parts.map((x) => ({ ...x }));
  let delta = value - next[i]!.amount;
  next[i]!.amount = value;
  const order = [
    ...[...next.keys()].filter((k) => k > i),
    ...[...next.keys()].filter((k) => k < i).reverse(),
  ];
  for (const k of order) {
    if (!delta) break;
    if (delta < 0n) {
      next[k]!.amount -= delta;
      delta = 0n;
    } else {
      const give = next[k]!.amount - 1n;
      const take = give < delta ? give : delta;
      next[k]!.amount -= take;
      delta -= take;
    }
  }
  return next;
}
/** Only the two payments beside a joint change. `first` is the new amount of payment i. */
export function moveJoint(parts: readonly Part[], i: number, first: bigint) {
  const both = parts[i]!.amount + parts[i + 1]!.amount;
  const a = first < 1n ? 1n : first > both - 1n ? both - 1n : first;
  return parts.map((x, k) =>
    k === i
      ? { ...x, amount: a }
      : k === i + 1
        ? { ...x, amount: both - a }
        : x,
  );
}
/** There is room for one more: in number, in money and in days. */
export const canAdd = (parts: readonly Part[]) =>
  parts.length < MAX_PARTS &&
  total(parts) >= BigInt(parts.length + 1) &&
  parts.at(-1)!.days < MAX_DAYS;
export function addPart(parts: readonly Part[], unit: bigint): Part[] {
  const n = parts.length;
  const price = total(parts);
  const last = parts[n - 1]!;
  if (!canAdd(parts)) return [...parts];
  const days = Math.min(MAX_DAYS, last.days + 30);
  if (isEven([...parts], price, unit) || last.amount < 2n) {
    const to = even(price, n + 1, unit);
    return [
      ...parts.map((x, i) => ({ ...x, amount: to[i]! })),
      { amount: to[n]!, days },
    ];
  }
  const [a, b] = even(last.amount, 2, unit);
  return [...parts.slice(0, -1), { ...last, amount: a! }, { amount: b!, days }];
}
export function removePart(
  parts: readonly Part[],
  i: number,
  unit: bigint,
): Part[] {
  const n = parts.length;
  if (n < 2) return [...parts];
  const price = total(parts);
  const kept = parts.filter((_, k) => k !== i).map((x) => ({ ...x }));
  kept[0]!.days = 0;
  if (isEven([...parts], price, unit)) {
    const to = even(price, n - 1, unit);
    return kept.map((x, k) => ({ ...x, amount: to[k]! }));
  }
  kept[Math.max(0, i - 1)]!.amount += parts[i]!.amount;
  return kept;
}
/** Later payments move along with it when they would otherwise fall on the same day or before. */
export function setDays(parts: readonly Part[], i: number, to: number): Part[] {
  if (!i) return [...parts];
  const after = parts.length - 1 - i;
  const days = Math.min(
    MAX_DAYS - after,
    Math.max(parts[i - 1]!.days + 1, Math.round(to)),
  );
  const shift = days - parts[i]!.days;
  const clash = i + 1 < parts.length && parts[i + 1]!.days <= days;
  return parts.map((x, k) =>
    k === i
      ? { ...x, days }
      : k > i && clash
        ? {
            ...x,
            days: Math.min(MAX_DAYS - (parts.length - 1 - k), x.days + shift),
          }
        : x,
  );
}
/** A pleasant step for arrows and dragging: about a hundredth of the price in whole units. */
export function stepOf(price: bigint, unit: bigint): bigint {
  const units = Number(price / unit);
  if (units < 20) return units < 2 ? 1n : unit;
  const raw = units / 80;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const nice = [1, 2, 5, 10].map((m) => m * ten).find((m) => m >= raw)!;
  return BigInt(Math.max(1, Math.round(nice))) * unit;
}
export const toInstallments = (plan: Plan): Installment[] | null =>
  plan.parts.length < 2
    ? null
    : plan.parts.map((x, i) => ({
        seq: i + 1,
        amountMinor: String(x.amount),
        dueOffsetDays: x.days,
      }));
