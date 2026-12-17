# S93 Clients Directory UI Contract

Authority: S93-PO-7; requirements CT-PAGE-1, CT-SRCH-1 and CT-ENG-1.

- Default to 15 clients per page. Keep pagination server-side and pass the page size through the existing RPC `p_limit`/offset contract; no RPC/signature change.
- Keep the approved C42 Morphing Page Dots pager unchanged. Page count and current-page state reflect the server-provided result count and 15-row page size.
- Selection is independent of the visible page and persists across page 1 → 2 → 1 and across search/filter changes. The selection bar count reflects the full selected set across pages.
- The separate multi-client export cap remains 50 unique client IDs per request; it is not a table page-size setting.
- No other visual, layout, or component changes are authorized by this page-size change.
