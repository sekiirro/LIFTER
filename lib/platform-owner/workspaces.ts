/** How full a workspace is, per kind of seat. */
export type CapacityState =
  | { status: 'waiting_backend' }
  | {
      status: 'ready';
      /** Per seat kind: used vs limit; null limit = unlimited. */
      seats: CapacitySeat[];
    };

export type SeatKind = 'clients' | 'trainers' | 'sales';
export type CapacitySeat = {
  kind: SeatKind;
  used: number;
  limit: number | null;
};
