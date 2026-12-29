'use client';

/**
 * Request keys that outlive a reload. The same person, answer, day and amount is the same request, so an answer that got
 * lost is asked for again instead of being recorded a second time. One account in one workspace, in this tab only.
 */
const store = () => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

export class KeptKeys extends Map<string, string> {
  private readonly name: string;
  constructor(who: string, ws: string) {
    super();
    this.name = `approvals:${who}:${ws}`;
    try {
      const was: unknown = JSON.parse(store()?.getItem(this.name) ?? '{}');
      if (was && typeof was === 'object' && !Array.isArray(was))
        for (const [slot, key] of Object.entries(was))
          if (typeof key === 'string' && key) super.set(slot, key);
    } catch {
      /* Nothing that can be read: start empty. */
    }
  }
  private save() {
    try {
      store()?.setItem(this.name, JSON.stringify(Object.fromEntries(this)));
    } catch {
      /* Without storage a key still lives as long as the tab stays on the page. */
    }
  }
  override set(slot: string, key: string) {
    super.set(slot, key);
    if (this.name) this.save();
    return this;
  }
  override delete(slot: string) {
    const was = super.delete(slot);
    if (was) this.save();
    return was;
  }
}
