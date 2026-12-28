# RC 2 • validation boundary

Tested with Node 24.24.0 on an extracted copy. Use npm test and npm run design:validate from the extracted package. No dependency installation is necessary. The static regression set includes deliberately invalid fixtures. Review [probes](../quality/probes.md) before claiming coverage.

- 54 Muse roles plus a sortable header, two languages and two profiles. 220 role combinations. No production font packaging.
- 31 proposed bindings across six scopes. Same-letter bindings are allowed only across mutually exclusive canvases. Real browser, OS, Arabic input, IME and assistive technology tests remain open.
- 30 state probes, 16 historical MCP entries, eight code anchors. No live MCP or browser session was exercised. Registry entries describe seeds and source pointers. They do not prove consumer completeness.
- Snapshot contrast example. White on light brand tint is 4.017 and on dark brand tint is 3.647. Neither reaches 4.5. The separate primary fills pass this opaque-pair calculation.
- A manual Lab pilot and cross-family blind review remain pending. This document records author checks only.

## Edition 2
Linux tests verify routing examples, negative fixtures, scoring helper, static contrast and the recovery decision helper. Windows separators are simulated. Live Windows, installation, provider discovery, MCP, browser measurements and human evaluation remain outside these checks. A manifest verifies original bytes, not the truth of a document. Repeated evidence must be refreshed for each changed snapshot.
