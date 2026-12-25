// The sidebar's counting and wording. No imports, so node can try it: words.test.mjs.
const many = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

// Whose agents show: "all", "local" or a machine's name. `names`: the other machines.
export const resolve = (show, names) => (!names.length ? "local" : show === "local" || names.includes(show) ? show : "all");

// "3 agents, 1 needs you". states: one for each agent.
export function tell(states) {
  const count = (st) => states.filter((s) => s === st).length, needs = count("needs"), working = count("working");
  return many(states.length, "agent") + (needs ? `, ${needs} ${needs === 1 ? "needs" : "need"} you` : working ? `, ${working} working` : "");
}

// What a machine without a connection says.
export function lost(m, now) {
  if (m.login) return "Needs a login";
  const min = m.since ? Math.floor((now - m.since) / 60000) : 0;
  const long = min < 1 ? "" : min < 60 ? many(min, "minute") : min < 48 * 60 ? many(Math.floor(min / 60), "hour") : many(Math.floor(min / 1440), "day");
  return `Not connected${long && ` for ${long}`}`;
}

// The machine menu. agents: [{ machine (null: this computer), state }]; machines: [{ name, label, state, off, login, since }].
export function machineRows(agents, machines, show, now) {
  const row = (id, name, kind, m) => {
    const states = agents.filter((a) => id === "all" || (a.machine ?? "local") === id).map((a) => a.state);
    const wait = m?.off ? lost(m, now) : m?.state === "connecting" ? "Connecting" : null;
    return { id, name, icon: m?.off ? "unplug" : kind, off: Boolean(m?.off), sub: wait ?? tell(states), needs: !wait && states.includes("needs"), on: id === show };
  };
  return [...(machines.length ? [row("all", "All machines", "layers")] : []), row("local", "This computer", "monitor"), ...machines.map((m) => row(m.name, m.label, "server", m))];
}

// The foot's row about the chats that come back. chats: shared graphite.chats.
export function chatsRow(chats) {
  if (chats?.busy) return { busy: true, icon: "refresh", label: "Resuming chats", value: "", tip: "Typing claude --resume into panes at a bare shell" };
  const row = { busy: false, icon: "history", label: "Back after restart" };
  if (!chats) return { ...row, value: "–", tip: "Claude chats that come back after a restart" };
  if (chats.hook === false) return { ...row, value: "Set up", tip: "Chats are not being saved: the hook of the mod claude-resume is missing from ~/.claude/settings.json" };
  const n = chats.saved ?? 0;
  return { ...row, value: many(n, "chat"), tip: `${n} Claude ${n === 1 ? "chat comes" : "chats come"} back after a restart. Click to resume any that sit at a bare shell now.` };
}
