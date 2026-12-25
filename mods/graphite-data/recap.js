// "Clear and recap": clears a Claude Code chat whose prompt cache has expired, then has Claude read
// the old transcript and say where the work stands. Steps and words from Over9k (MIT, see NOTICE).
import { hc, readTextFile, setShared, shared } from "herdr";
import { agentTitle } from "./kit.js";

const infoOf = (address) => (shared("graphite.info") ?? {})[address] ?? null;
const send = (address, text) => hc(["send", address, text]).catch(() => null);

// Claude's reply starts with 'Name: ...': the new chat's name.
function named(jsonl) {
  for (const line of (jsonl ?? "").split("\n")) {
    if (!line.includes('"assistant"')) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.type !== "assistant") continue;
    const text = (Array.isArray(m.message?.content) ? m.message.content : []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
    const got = text.match(/^\s*\**Name:\**\s*(.+)$/m)?.[1].replace(/[*`"]/g, "").trim().slice(0, 60);
    if (got) return got;
  }
  return null;
}

export function recap(cx, a, transcript) {
  const address = a.address, name = agentTitle(a, a.tab_name, null);
  setShared("graphite.recap", address);
  cx.spawn(async (cx) => {
    try {
      // The old chat keeps its name, marked, so /resume tells the two apart.
      if (name && name !== a.program?.name && !/transcript recap/i.test(name)) { await send(address, `/rename [Cleared] ${name}`); await cx.sleep(800); }
      await send(address, "/clear");
      // A prompt sent before /clear is done is lost: wait for the new chat's transcript.
      let fresh = null;
      for (let n = 0; n < 45 && !fresh; n++) {
        await cx.sleep(1000);
        const now = infoOf(address)?.transcript;
        if (now && now !== transcript) fresh = now;
      }
      await cx.sleep(1000);
      await send(address, `We just cleared the conversation because its prompt cache expired. For context, read the previous conversation's transcript at ${transcript} (JSONL; mostly its last part: what I asked, what was done, what's still open). Start your reply with one line "Name: <3 to 5 words naming what we're working on>" (it becomes this session's name), then tell me in a few lines where we left off, and wait for my next message.`);
      setShared("graphite.recap", null);
      for (let n = 0; fresh && n < 300; n++) {
        await cx.sleep(1000);
        const got = named(await readTextFile(fresh).catch(() => null));
        if (got) return void await send(address, `/rename ${got}`);
      }
    } finally {
      if (shared("graphite.recap") === address) setShared("graphite.recap", null);
    }
  });
}
