/**
 * The key of a send, made on the device (docs/infra/envio-una-vez.md). The same message keeps its key until it is known that it
 * arrived: another tap, a retry after losing the signal, or the page opened again with its draft. Another text, another file or
 * another conversation is another message, with another key.
 */
type Pending = { key: string; what: string; at: number };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const PREFIX = "ccr:chat:sending:";
/** The database remembers the keys for two days; a day later the history already shows whether it arrived. */
const LIFE = 86_400_000;

/** Two 32-bit halves: it only tells one text from another on this device. The text itself is not kept here. */
function digest(text: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

/** `where` is the other person or the conversation: one message at a time is on its way to each. */
export function sendKeys(userId: string, store: Store | null, now: () => number = Date.now) {
  const name = PREFIX + userId;
  let memory: Record<string, Pending> = {};
  const load = () => {
    try { const kept = JSON.parse(store?.getItem(name) || "null") as Record<string, Pending> | null; if (kept && typeof kept === "object") memory = { ...memory, ...kept }; } catch { /* the memory of the page */ }
    const t = now();
    memory = Object.fromEntries(Object.entries(memory).filter(([, p]) => typeof p?.key === "string" && p.at <= t && t - p.at < LIFE));
  };
  const save = () => {
    try { if (Object.keys(memory).length) store?.setItem(name, JSON.stringify(memory)); else store?.removeItem(name); } catch { /* the memory of the page is enough for its own retries */ }
  };
  return {
    take(where: string, content: unknown[]): string {
      load();
      const what = digest(JSON.stringify(content));
      if (memory[where]?.what !== what) memory[where] = { key: crypto.randomUUID(), what, at: now() };
      save();
      return memory[where].key;
    },
    /** It arrived, or the person erased it: what is written next is another message, also with the same words. */
    forget(where: string) { load(); if (!memory[where]) return; delete memory[where]; save(); },
  };
}
