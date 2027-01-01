# LIFTER data-loading standard (all portals)

**Binding** for new and changed work in every portal: owner's decision, 2026-12-28. Written by W03; this copy governs, `wo-redesign/W03/DATA-LOADING-STANDARD.md` is its evidence. Existing pages are brought in line when their stream touches them.
**Principle:** fetch only what the person needs now, without losing correctness, permissions, separation between gyms, or freshness.
**Exceptions:** written down with reason, measurement and owner of the fix. Never silent.

## 1. Non-Negotiable Architecture Rules

1. **Zero Full-Dataset Loops in App Loaders or Client Stores**
   - Never drain cursor pages in a loop (`while (cursor && items.length < 2000)`) on mount, focus, or route transition.
   - Never scan the full client directory (`loadClientDirectoryV2` × 30 pages) to enrich a small list of items; pass the exact visible `client_ids uuid[]` to a targeted batch RPC (`<= 200` IDs).
2. **Closed Chrome Fetches Counts Only (`O(1)` Payload)**
   - Closed notification bells, sidebar badges, and summary cards MUST call a lightweight summary RPC (e.g., `read_priorities_summary`, `<300 B`, `<12 ms`) instead of subscribing to full item lists.
   - Load item lists only when the panel is opened or the user navigates to the full page.
3. **Server-Side Pagination, Filtering, Searching, and Sorting**
   - Any table or queue that can exceed 50 rows across a workspace (Home `PaymentsList`, WO `PaymentsBoard`, Client Directory, PO Finance lines) MUST push search, filter, sort, and pagination to an indexed SQL RPC.
   - Initial SSR hydrates page 1 (bounded `8–50` rows) + exact server-aggregated totals/facets (`total_count`, `matched_count`, `summary`, `timeline`) so initial paint requires **0 extra client fetches**.
   - Keep local client-side fallback ONLY when `totalCount <= initialItems.length` (small workspaces, previews, or unit tests).
4. **Global Filtered Position & Cross-Page Detail Navigation**
   - Detail drawers/panels over paginated lists MUST compute position from `(page - 1) * pageSize + localIndex + 1` of `totalMatched` (never `view.length`), and `step(+1)` / `step(-1)` across page boundaries MUST fetch `page + 1` / `page - 1` and select the first/last item on arrival.
5. **Debounced Search, Pure State Updaters & Stale-Response Protection**
   - Debounce free-text search inputs by `250 ms`; execute discrete filter/tab/sort/page changes immediately.
   - **Never** trigger network fetches inside React state updater functions (`setState(prev => { fetch(...); return next; })`). Drive fetches from `useEffect` with a deterministic `requestKey`.
   - Guard every async response with a monotonic sequence counter (`const id = ++reqSeq.current; if (reqSeq.current !== id) return;`).
   - On failure (`result === null` or rejection), surface an explicit `role="alert"` error state with a Retry button and **never** render stale rows from the previous filter as matching the newly selected filter.
6. **Bounded Server Aggregation for Large Financial Datasets**
   - Never return >2 MiB JSON from SSR or Server Actions.
   - For financial views with large line counts (`> 2,000` lines/month), pair a server-aggregated summary RPC (`po_finance_month_summary`, `<15 KiB`, exact monetary parity) with on-demand paged detail lines (`po_finance_month_lines`, `<45 KiB`/page).
   - Load only the active month on initial SSR; never eagerly prefetch `-2` historical months or re-download 4–6 months on `refresh()`.
7. **Direct Count Contracts (No Synthetic Arrays)**
   - Never materialize synthetic arrays (`Array.from({ length: count })`) solely to pass a count to a child component. Pass explicit numeric count props (`followUpsCount?: number | null`).
8. **Dynamic `server-only` Imports in `'use server'` Action Bridges**
   - When a Client Component imports a `'use server'` action that calls a `'server-only'` service module, use dynamic `await import(...)` inside the action body so JSDOM unit tests never trip on top-level `server-only` guards while Next.js preserves full server-only isolation.

---

## 2. Budgets

| Measure                                   | 1,200 clients                                     | 10,000 clients   |
| ----------------------------------------- | ------------------------------------------------- | ---------------- |
| Page document, uncompressed               | 300 KiB (Workspace Owner), 2 MiB (Platform Owner) | 300 KiB (both)   |
| Server calls on load with the bell closed | 1, under 1 KiB                                    | 1, under 1 KiB   |
| First byte, warm                          | 200 ms                                            | 250 ms           |
| Main content visible (LCP), warm          | 1,000 ms                                          | 1,200 ms         |
| Calls per search                          | 1, after a pause                                  | 1, after a pause |
| Database read, p95                        | 100 ms                                            | 300 ms           |

**Known misses at 10,000 clients** (W03 `PERF-HANDOFF.md`, final run, main content visible): owner Clients 2,380 ms (cold); Platform Owner Payments 1,928 ms. The new Home meets it (356 ms on a copy, measured by its own stream, 2026-12-29). Clients belongs to W02-B-list; Payments to W02-D-money. The other pages measured there are inside it.

## 3. Anti-Pattern Checklist (Reject in Design/PR Review)

- [ ] Does any closed dropdown/bell/popover subscribe to a full item list instead of a count summary?
- [ ] Does any `useEffect` or server loader loop through paginated RPCs to collect all records?
- [ ] Does any search input fire a server action on every keystroke without `>= 250 ms` debounce?
- [ ] Does any React `setState(prev => ...)` callback initiate a fetch?
- [ ] On a failed filter/page request, do stale rows stay visible under the new filter label?
- [ ] Does any SQL RPC use correlated subqueries or `NOT EXISTS` over large event tables where a materialized CTE + `LEFT JOIN` / Hash Anti Join is `O(N)`?
- [ ] Does any new `SECURITY DEFINER` RPC omit `SET search_path TO ''`, `SET jit = off`, explicit `REVOKE ALL` / `GRANT EXECUTE TO authenticated`, or role/workspace authorization checks?
