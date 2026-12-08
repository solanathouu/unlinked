// Writes the OPFS copy of a case in the background on a first visit, so the next visit reopens it
// instantly. The graph worker answers from memory meanwhile.
import { initWasm, isComplete, loadSnapshot, RelateDb } from "./load-snapshot.ts";

const ctx = self as unknown as {
  postMessage(msg: unknown): void;
  onmessage: ((ev: MessageEvent<{ key: string; base: string; builtAt: string }>) => void) | null;
};

ctx.onmessage = async (ev) => {
  const t0 = performance.now();
  const { key, base, builtAt } = ev.data;
  try {
    await initWasm();
    const db = await RelateDb.open(`opfs://${key}`);
    if (!isComplete(db, builtAt)) {
      db.reset();
      await loadSnapshot(db, base, builtAt);
    }
    db.free();
    ctx.postMessage({ ok: true, ms: Math.round(performance.now() - t0) });
  } catch (e) {
    ctx.postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
