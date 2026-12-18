# Animate UI Base UI Sidebar provenance

- Upstream page: https://animate-ui.com/docs/primitives/base-ui/sidebar
- Repository: https://github.com/imskyleen/animate-ui
- Revision: `a8782891b34d92d9fdfbbecfb5f3ae735d84644b`
- Retrieved: 2026-12-04 from that exact git commit
- Upstream demo path: `apps/v2/demos/base-ui/sidebar.tsx` (1,107 lines)
- Upstream component layer: lines 1–671 of the demo; copied as `upstream/sidebar.tsx`
- Upstream demo app: lines 1–1,107; copied as `upstream/demo.tsx`
- License: MIT with Commons Clause; attribution to Animate UI / Elliot Sutton. See `LICENSE.md`.
- Runtime pins already installed: `@animate-ui/react@2.4.6`, `@base-ui/react@1.9.0`, `class-variance-authority@0.7.1`, `motion@14.14.0`, `@hugeicons/core-free-icons@4.4.0`, `@hugeicons/react@1.1.10`.

## Upstream files

Every listed source was extracted from revision `a8782891b34d92d9fdfbbecfb5f3ae735d84644b` and changed only at import specifiers for local resolution.

| Local file                      | Upstream file                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| `upstream/demo.tsx`             | `apps/v2/demos/base-ui/sidebar.tsx` (full original demo; component layer + AppSidebar) |
| `upstream/sidebar.tsx`          | `apps/v2/demos/base-ui/sidebar.tsx` (lines 1–671, component exports)                   |
| `upstream/cn.ts`                | `apps/v2/lib/cn.ts`                                                                    |
| `upstream/ui/button.tsx`        | `apps/v2/components/ui/base-ui/button.tsx`                                             |
| `upstream/ui/input.tsx`         | `apps/v2/components/ui/base-ui/input.tsx`                                              |
| `upstream/ui/separator.tsx`     | `apps/v2/components/ui/base-ui/separator.tsx`                                          |
| `upstream/ui/skeleton.tsx`      | `apps/v2/components/ui/base-ui/skeleton.tsx`                                           |
| `upstream/ui/tooltip.tsx`       | `apps/v2/components/ui/base-ui/tooltip.tsx`                                            |
| `upstream/ui/collapsible.tsx`   | `apps/v2/components/ui/base-ui/collapsible.tsx`                                        |
| `upstream/ui/sheet.tsx`         | `apps/v2/components/ui/base-ui/sheet.tsx`                                              |
| `upstream/ui/dropdown-menu.tsx` | `apps/v2/components/ui/base-ui/dropdown-menu.tsx`                                      |
| `upstream/ui/avatar.tsx`        | `apps/v2/components/ui/base-ui/avatar.tsx`                                             |
| `upstream/icons/panel-left.tsx` | `apps/v2/registry/hugeicons/panel-left/index.tsx`                                      |

## Import rewrites

| File(s)                   | Original specifier                                                                                         | Replacement             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------- |
| `demo.tsx`, `sidebar.tsx` | `cn`                                                                                                       | `./cn`                  |
| `cn.ts`                   | `cn`                                                                                                       | `../../../../lib/utils` |
| `demo.tsx`, `sidebar.tsx` | `@/components/ui/base-ui/{button,input,separator,sheet,skeleton,tooltip,avatar,collapsible,dropdown-menu}` | `./ui/{same}`           |
| `demo.tsx`, `sidebar.tsx` | `@/registry/hugeicons/panel-left`                                                                          | `./icons/panel-left`    |
| `ui/*.tsx`                | `cn`                                                                                                       | `../cn`                 |
| `ui/sheet.tsx`            | `@/components/ui/base-ui/button`                                                                           | `./button`              |

No dependency versions were added or changed for this vendor snapshot. The original complete demo remains archived at `demo.tsx.source`; only the upstream/** runnable copies carry the import rewrites above.
