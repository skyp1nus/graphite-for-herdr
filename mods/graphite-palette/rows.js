// What the palette can list, from Herdr's live data: agents, commands, places and past chats.
// A row: { id, kind, title, words, hint, icon, run } and, for an agent, { address, place, machine }.
import { agents, commands, layout, layouts, panes, settings, shared, spaces, themes, window as app } from "herdr";
import { agentState, agentTitle, base, find, folderName, hidden, homeDir, infoOf, letter, machineList, machineOf, placeOf, same, stateOf } from "./kit.js";
import { designed, others } from "./catalog.js";
import { ago } from "./chats.js";

const ORDER = ["needs", "done", "working", "idle"];
const SAID = { needs: "needs you waiting blocked approve", done: "finished done unread", working: "working running busy", idle: "idle", offline: "offline not connected lost last seen" };
// A lost machine's agent stays where it was: among the idle ones, as nothing is asked of you there.
const rankOf = (state) => ORDER.indexOf(state === "offline" ? "idle" : state);
const words = (...list) => list.flat().filter(Boolean).join(" ");

export const usageOpen = () => find(layout(), "pages")?.active === "usage-page";
// What designed() asks of the window now.
export function open() {
  const tree = layout(), panel = find(tree, "panel"), trail = shared("graphite.history");
  return {
    back: trail?.back === true, ahead: trail?.ahead === true, chats: shared("graphite.chats") ?? null, hidden: hidden(),
    sidebar: !find(tree, "sidebar")?.hidden, usage: usageOpen(),
    changes: Boolean(panel && !panel.hidden && find(tree, "panel-body")?.active === "changes" && !usageOpen()),
  };
}

// While names are hidden: the made-up ones the sidebar shows (graphite-side/groups.js numbers them
// in the order it lists them), so both say "Session 3" for the same agent.
function aliases(sp, ps) {
  const byPane = new Map(agents().map((a) => [a.pane, a])), away = new Set(sp.filter((s) => s.machine).flatMap((s) => s.tabs.map((t) => t.id)));
  const rows = ps.filter((p) => p.terminal && !away.has(p.tab)).map((p) => ({ agent: byPane.get(p.pane), dir: placeOf(p, sp) }));
  const state = (r) => (r.agent ? ORDER.indexOf(stateOf(r.agent.status)) : ORDER.length), atHome = (r) => same(r.dir, homeDir());
  if (shared("graphite.side")?.mode === "status") rows.sort((a, b) => state(a) - state(b));
  else rows.sort((a, b) => (atHome(a) ? (atHome(b) ? 0 : -1) : atHome(b) ? 1 : a.dir.localeCompare(b.dir, undefined, { sensitivity: "base" })));
  const project = new Map(), session = new Map();
  for (const r of rows) {
    const key = r.dir.toLowerCase();
    if (!project.has(key)) project.set(key, `Project ${letter(project.size)}`);
    if (r.agent) session.set(r.agent.address, `Session ${session.size + 1}`);
  }
  for (const a of agents()) if (!session.has(a.address)) session.set(a.address, `Session ${session.size + 1}`);
  return { project: (dir) => project.get((dir ?? "").toLowerCase()) ?? "Project", session: (address) => session.get(address) };
}

// While names are hidden: "Server A", as the sidebar counts them (graphite-side/groups.js, others()).
function machineName(name) {
  if (!name || !hidden()) return name;
  return `Server ${letter([...new Set([...machineList().map((m) => m.name), ...spaces().map((s) => s.machine).filter(Boolean)])].indexOf(name))}`;
}

// Those that need you, then finished, working, and the rest by when you last were there; the one
// you are in after its equals.
export function agentRows() {
  const sp = spaces(), ps = panes(), alias = hidden() ? aliases(sp, ps) : null, recent = shared("over9k.recentAgents") ?? [];
  const rank = (a) => { const i = recent.indexOf(a.address); return i < 0 ? recent.length : i; };
  return agents().map((a) => {
    const space = sp.find((s) => s.id === a.space), tab = space?.tabs?.find((t) => t.id === a.tab), pane = ps.find((p) => p.pane === a.pane);
    const machine = machineOf(a.address), state = agentState(a);
    const dir = machine ? null : placeOf(pane ?? { terminal: a.address, cwd: null }, sp);
    const place = dir ? folderName(dir) : space?.name ?? "", title = agentTitle(a, tab?.name, pane?.cwd);
    return {
      id: `agent:${a.address}`, kind: "agent", address: a.address, a, machine: machineName(machine), order: [rankOf(state), a.focused ? 1 : 0, rank(a), -a.seq],
      title: alias ? alias.session(a.address) : title, place: alias ? (machine ? "" : alias.project(dir)) : place,
      words: words(alias && title, place, pane?.cwd && base(pane.cwd), space?.name, machine, tab?.named && tab.name, pane?.branch, a.program?.name, SAID[state]),
    };
  }).sort((x, y) => x.order.reduce((d, v, i) => d || v - y.order[i], 0));
}

const ICONS = { Pane: "columns", Space: "folder", Spaces: "folder", Layout: "sidebar", Window: "square", App: "gear", Git: "branch", Files: "file", Search: "find", Usage: "gauge", Databases: "db" };
const command = (e) => ({ ...e, kind: "command", icon: e.icon ?? ICONS[e.group] ?? "command", hint: e.group, words: words(e.words, e.group, e.name) });
export const mainCommands = () => designed(open()).map(command);
// The mods with a copy on screen: in the layout, or in a pane of the shown tab.
function here() {
  const out = new Set(), tab = spaces().find((s) => s.active)?.tabs?.find((t) => t.active)?.id;
  const walk = (v) => { if (v && typeof v === "object") { if (typeof v.mod === "string") out.add(v.mod); Object.values(v).forEach(walk); } };
  walk(layout());
  for (const p of panes()) if (p.mod && p.tab === tab) out.add(p.mod);
  return out;
}
// `recent`: ids of those run lately, which go first among equals.
export function moreCommands(have, mods, recent) {
  const rank = (e) => { const i = recent.indexOf(e.id); return i < 0 ? recent.length : i; };
  return others(have, mods, {
    commands: commands(), layouts: layouts(), themes: themes(), dark: Boolean(settings()?.dark), layout: shared("layout"), mac: app()?.platform === "macos", here: here(), now: open(),
  }).map(command).sort((a, b) => rank(a) - rank(b));
}

// Spaces, and the tabs that have more than agents in them (an agent has a row of its own).
export function placeRows() {
  const ps = panes(), busy = new Set(agents().map((a) => a.pane)), secret = hidden(), out = [];
  for (const s of spaces()) {
    const name = secret ? `Space ${s.index}` : s.name;
    out.push({ id: `space:${s.id}`, kind: "go", icon: "folder", title: name, hint: "Space", words: words(s.folder && base(s.folder), s.branch, s.machine, "go to space"), run: [["space.select", { id: s.id }]] });
    for (const t of s.tabs ?? []) {
      const mine = ps.filter((p) => p.tab === t.id), other = mine.find((p) => !busy.has(p.pane));
      if (mine.length && !other) continue;
      const own = t.named ? t.name : other?.name || other?.program?.name || other?.title;
      out.push({ id: `tab:${t.id}`, kind: "go", icon: "command", title: secret || !own ? `Tab ${t.index}` : own, hint: `Tab in ${name}`,
        words: words(s.name, `tab ${t.index}`, mine.map((p) => [p.name, p.cwd && base(p.cwd), p.branch, p.program?.name]).flat(), "go to"), run: [["tab.select", { id: t.id }]] });
    }
  }
  return out;
}

// Not the chats that are open now: their agents are listed.
export function chatRows(chats) {
  const live = new Set(agents().map((a) => base(infoOf(a.address)?.transcript).replace(/\.jsonl$/, "")).filter(Boolean)), now = Date.now(), secret = hidden();
  return (chats ?? []).filter((c) => !live.has(c.id)).map((c, i) => ({
    id: `chat:${c.id}`, kind: "chat", icon: "history", chat: c, title: secret ? `Chat ${i + 1}` : c.title,
    hint: secret ? ago(c.when, now) : `${folderName(c.cwd)}, ${ago(c.when, now)}`, words: words(secret && c.title, c.cwd, "past chat session resume claude"),
  }));
}
