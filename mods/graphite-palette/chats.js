// Past Claude Code chats of this computer: what chats.py found, and how one comes back
// (Over9k's way, MIT, see NOTICE: in the folder it ran in, in that folder's space).
import { same, base, homeDir } from "./kit.js";

// Read at most once a minute. A read under way is not shared: when its palette closes first, its
// promise may stay open for good.
let kept = null;
export const known = () => kept?.list ?? null;
export async function load(exec, script) {
  if (kept && Date.now() - kept.at < 60000) return kept.list;
  // Windows has a `python3` that only opens the Store: it answers with an error.
  let r = null;
  for (const python of ["python3", "python"]) {
    r = await exec(python, ["-X", "utf8", script], { timeout: 60000 }).catch(() => null);
    if (r?.code === 0) break;
  }
  const list = r?.code === 0 ? JSON.parse(r.stdout || "[]").map((c) => ({ ...c, when: c.when * 1000 })) : [];
  kept = { at: Date.now(), list };
  return list;
}

// The commands that bring one back: a tab in the space of its folder, else a space for it. The tab
// gets no name: Claude titles it with the chat's.
export function resume(chat, spaces) {
  const argv = ["claude", "--resume", chat.id], space = spaces.find((s) => !s.machine && same(s.folder, chat.cwd));
  if (!space) return [["space.new", { machine: "", folder: chat.cwd, argv, ...(same(chat.cwd, homeDir()) ? {} : { name: base(chat.cwd) }) }]];
  return [...(space.active ? [] : [["space.select", { id: space.id }]]), ["tab.new", { space: space.id, folder: chat.cwd, argv }]];
}

// "3h ago"
export function ago(ms, now = Date.now()) {
  const m = Math.floor((now - ms) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}
