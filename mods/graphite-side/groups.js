// The rows of the list: agents and terminals of every computer, grouped by where they work or by status.
import { agents, panes, shared, spaces } from "herdr";
import { agentState, agentTitle, base, folderName, hidden, homeDir, infoOf, isOff, letter, machineInfo, machineList, norm, placeOf, same, subline } from "./kit.js";

const ORDER = ["needs", "done", "working", "idle", "offline"];
const NAMES = { needs: "Needs you", done: "Finished", working: "Working", idle: "Idle", offline: "Not connected" };
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// The other machines, in order: those graphite-data knows, then one just added that has spaces already.
export const others = () => [...new Set([...machineList().map((m) => m.name), ...spaces().map((s) => s.machine).filter(Boolean)])];
export const machineName = (name) => (hidden() ? `Server ${letter(others().indexOf(name))}` : name);
export const machineFacts = () => others().map((name) => ({ ...machineInfo(name), name, label: machineName(name) }));

// Every pane with a terminal, as a row. machine: whose (null: this computer).
export function rows(now) {
  const sp = spaces(), byPane = new Map(agents().map((a) => [a.pane, a])), out = [];
  const spaceOf = new Map(), tabOf = new Map();
  for (const s of sp) for (const t of s.tabs ?? []) { spaceOf.set(t.id, s); tabOf.set(t.id, t); }
  for (const p of panes()) {
    const s = spaceOf.get(p.tab), tab = tabOf.get(p.tab);
    if (!p.terminal || !s) continue;
    const a = byPane.get(p.pane) ?? null, info = a ? infoOf(a.address) : null, machine = s.machine ?? null;
    const dir = machine ? `${machine}:${s.id}` : placeOf(p, sp), program = p.program?.name || "Terminal";
    out.push({
      pane: p.pane, terminal: p.terminal, space: s, tab: p.tab, machine, dir, key: dir.toLowerCase(), agent: a, info, program,
      place: machine ? s.name : folderName(dir),
      state: a ? agentState(a) : null, focused: Boolean(s.active && p.focused),
      title: a ? agentTitle(a, tab?.name, p.cwd) : p.name || p.program?.name || p.title || "Terminal",
      sub: a ? subline(a, info, now) : machine ? base(p.cwd) || "Home" : folderName(p.cwd ?? homeDir()),
    });
  }
  return out;
}

// This computer's folders by name, home first; then each machine's spaces in their order.
function byPlace(a, b) {
  if (a.machine || b.machine) {
    const order = others(), at = (g) => (g.machine ? order.indexOf(g.machine) : -1);
    return at(a) - at(b) || (a.space.index ?? 0) - (b.space.index ?? 0);
  }
  return same(a.dir, homeDir()) ? -1 : same(b.dir, homeDir()) ? 1 : a.dir.localeCompare(b.dir, undefined, { sensitivity: "base" });
}

function split(list, mode) {
  if (mode === "status") return ORDER.map((st) => ({ key: st, name: NAMES[st], rows: list.filter((r) => r.state === st) }))
    .concat({ key: "terminals", name: "Terminals", rows: list.filter((r) => !r.agent) }).filter((g) => g.rows.length);
  const at = new Map();
  for (const r of list) {
    if (!at.has(r.key)) at.set(r.key, { key: r.key, dir: r.dir, machine: r.machine, space: r.space, name: r.place, rows: [] });
    at.get(r.key).rows.push(r);
  }
  return [...at.values()].sort(byPlace);
}

// Made-up names, the same whatever part of the list shows: this computer's rows in the list's order,
// then the other machines'. graphite-palette/rows.js counts the same way.
function masks(all, mode) {
  const place = new Map(), session = new Map();
  for (const r of [...split(all.filter((r) => !r.machine), mode).flatMap((g) => g.rows), ...all.filter((r) => r.machine)]) {
    if (!place.has(r.key)) place.set(r.key, `Project ${letter(place.size)}`);
    if (r.agent && !r.machine) session.set(r.agent.address, `Session ${session.size + 1}`);
  }
  for (const a of agents()) if (!session.has(a.address)) session.set(a.address, `Session ${session.size + 1}`);
  return { place, session };
}

// What the menu of the plus takes to start something in a group's place, or null. That menu finds a
// remote space by its folder: a space without one, or a second one with the same, it would miss.
function plus(g, name) {
  if (!g.machine) return { folder: g.dir, name };
  const { folder } = g.space, first = spaces().find((s) => s.machine === g.machine && norm(s.folder) === norm(folder));
  return folder && first?.id === g.space.id && !isOff(g.machine) ? { folder, name, machine: g.machine } : null;
}

// show: "all", "local" or a machine's name.
export function grouped(all, mode, show) {
  const mask = hidden() ? masks(all, mode) : null, status = mode === "status";
  const repos = shared("graphite.repos") ?? {}, tops = shared("graphite.tops") ?? {};
  const dress = (r) => {
    const place = mask ? mask.place.get(r.key) : r.place, where = r.machine ? machineName(r.machine) : place;
    if (!r.agent) return { ...r, title: mask ? r.program : r.title, sub: mask ? (status ? where : "Terminal") : status && r.machine ? `${where}, ${r.sub}` : r.sub };
    const sub = mask && r.state === "needs" ? "Needs your answer" : r.sub;
    return { ...r, title: mask ? mask.session.get(r.agent.address) : r.title, sub: status ? `${where}, ${lower(sub)}` : sub };
  };
  return split(all.filter((r) => show === "all" || (r.machine ?? "local") === show), mode).map((g) => {
    if (status) return { ...g, rows: g.rows.map(dress) };
    const name = mask ? mask.place.get(g.key) : g.name, off = isOff(g.machine), label = g.machine && machineName(g.machine);
    return {
      ...g, name, rows: g.rows.map(dress), add: plus(g, name),
      repo: !g.machine && tops[g.dir]?.top === g.dir ? repos[g.dir] ?? null : null,
      tag: g.machine && show === "all" ? { name: label, icon: off ? "unplug" : "server", tip: off ? `${label}, not connected` : label } : null,
    };
  });
}
