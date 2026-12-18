# Provenance — dhxwhy Expiring Badge

- Source URL: https://21st.dev/@dhxwhy/components/expiring-badge
- Retrieved: 2026-12-04 from `C:/Users/NEW LAP/.lifter/p9/s88/components-src-po7/dhxwhy__expiring-badge/`
- Registry component id/version: 44855 (componentId 25906; Default demo)
- Author: dhxwhy
- Licence: registry response does not state a licence. Obtain explicit licence confirmation before external redistribution; this local product integration is not a licence grant.
- Attribution: dhxwhy / 21st.dev
- Runtime dependencies: React (project version), lucide-react (already present; registry dependency list is empty)
- `expiring-badge.tsx` and `demo.tsx.txt` are extracted verbatim from `get.json`'s `componentCode` and `demoCode` strings. The original response is retained as `get.json`.
- SHA-256 `expiring-badge.tsx`: `d007e6be27cf1a3300fc54236e791fa0173084d695c7f27813704021db348720`
- SHA-256 `demo.tsx.txt`: `7ffc0c1b811479549a52c42bfccc429f69b77e499a53dbf75deb990545099bb9`

## T-S-PO9 production use (D7)

`expiring-badge.tsx` is imported byte-identical (0 percent delta). Composition ported from the registry "Account overview" demo into `components/dashboard/expiring/ExpiringCard.tsx`: section classes, header (title + date right), `ul.divide-y`, rows `flex items-center justify-between gap-4 py-3`, badge on the start side and the name on the opposite side (mirrors in RTL).

| Property       | Upstream demo                       | LIFTER                                                                                                                                                                                            | Reason |
| -------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Title/subtitle | "Account overview" + workspace line | "Expiring"; subtitle removed; date = today in Africa/Cairo                                                                                                                                        | PO D7  |
| Rows           | plan/offer descriptions             | client names (link to client)                                                                                                                                                                     | PO D7  |
| Badges         | fixed demo clocks                   | `expiresAt` = real F13 effective expiry (spec 028 projection), `startedAt = expiry - 72h`, `live`; expiry in the past renders the badge's expired treatment ("Expired", struck circle, rim fades) | PO D7  |
| Tooltip        | default "Expires Nov 11, 10:30"     | localized `Expires {date}` / `Expired {date}`, Cairo time                                                                                                                                         | PO D7  |
| Wrapper        | `max-w-[480px] ... ring-1`          | `Surface`, full column width                                                                                                                                                                      | D10    |
