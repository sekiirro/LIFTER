import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import {
  DEFAULT_REPO_ROOT,
  evaluatePreflight,
  extractEdits,
  loadLock,
  scanPiBranchEvidence,
} from '../../scripts/design-preflight.mjs';

export default function designPreflight(pi: ExtensionAPI) {
  pi.on('tool_call', async (event, ctx) => {
    try {
      const toolName = String(event.toolName || '');
      if (toolName !== 'edit' && toolName !== 'write') return;
      const toolInput = (event.input || {}) as Record<string, unknown>;
      if (extractEdits(toolName, toolInput, DEFAULT_REPO_ROOT).length === 0) {
        return;
      }

      const lock = loadLock(DEFAULT_REPO_ROOT);
      const approvedNames = lock.skills.map((s: { name: string }) => s.name);
      const branch = ctx.sessionManager.getBranch();
      const evidence = scanPiBranchEvidence(branch, approvedNames);
      const res = await evaluatePreflight({
        provider: 'pi',
        toolName,
        toolInput,
        evidence,
        repoRoot: DEFAULT_REPO_ROOT,
      });

      if (res.decision === 'deny') {
        return { block: true, reason: res.reason };
      }
      if (res.note && ctx.hasUI) {
        ctx.ui.notify(res.note, 'warning');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        block: true,
        reason: `[design-preflight error] ${message}`,
      };
    }
  });
}
