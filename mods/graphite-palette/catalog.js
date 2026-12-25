// What can be run: the design's commands, then this layout's other ones and all that Herdr's own
// palette offers (names, hidden commands and mod entries as in frame/palette/main.js), each with its key.
// Live data comes in as arguments, so match.test.mjs runs this under node. Changed from that palette (Apache-2.0), see NOTICE.

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const sorted = (v) => (isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
export const idOf = (name, args = {}) => `${name}:${JSON.stringify(sorted(args))}`;

// "6 chats": how many Claude chats come back (graphite.chats).
export function chatsNote(chats) {
  if (!chats) return "";
  if (chats.busy) return "Resuming";
  return chats.hook === false ? "Not being saved" : `${chats.saved ?? 0} ${chats.saved === 1 ? "chat" : "chats"}`;
}

// `keys`: other commands that do the same, whose key is shown too; `note`: what stands there without
// a key. `now`: { sidebar, changes, usage: open or not, back, ahead: whether they lead anywhere,
// chats, hidden: names are }. `act`: main.js runs it its own way.
export function designed(now) {
  const list = [
    { title: "New agent", icon: "plus", name: "mod.open", args: { name: "over9k-new-menu" }, act: "new-agent", words: "start chat session claude codex terminal tab project" },
    { title: "Quick actions", icon: "terminal", name: "graphite-bar.quick", words: "scripts commands macros run launch" },
    { title: "Resume chats", icon: "history", name: "graphite-data.resume", note: chatsNote(now.chats), words: "claude back after restart session continue" },
    now.back && { title: "Go back", icon: "left", name: "graphite-data.back", words: "previous last history navigate" },
    { title: "Split right", icon: "columns", name: "pane.split", args: { direction: "right" }, words: "pane vertical" },
    { title: "Zoom pane", icon: "zoom", name: "pane.zoom", words: "maximize fullscreen" },
    { title: now.sidebar ? "Hide sidebar" : "Show sidebar", icon: "sidebar", name: "graphite-data.sidebar", words: "toggle show hide agents spaces", keys: [["layout.toggle", { id: "sidebar" }]] },
    { title: now.changes ? "Hide Git" : "Show Git", icon: "branch", name: "graphite-data.changes", words: "show hide changes diff panel files commit branch" },
    { title: now.usage ? "Close usage" : "Usage", icon: "gauge", name: "graphite-data.usage", words: "limits week tokens cost pace" },
    { title: "Add machine", icon: "server", name: "mod.open", args: { name: "graphite-machines" }, words: "computer ssh server remote" },
    { title: "Settings", icon: "gear", name: "app.settings", words: "preferences options config look font theme sound" },
    { title: "Over9k help and options", icon: "help", name: "mod.open", args: { name: "over9k-options" }, act: "options", words: "preferences agent rows folders to-do usage logo" },
  ];
  return list.filter(Boolean).map((e) => ({ args: {}, keys: [], pri: 1, group: "", ...e, id: idOf(e.name, e.args) }));
}

// This layout's commands that only a search finds.
const searched = (now) => [
  now.ahead && { title: "Go forward", icon: "right", name: "graphite-data.forward", group: "Navigation", words: "next history navigate" },
  { title: now.hidden ? "Show names" : "Hide names", icon: "eye", name: "graphite-data.names", group: "View", words: "show hide names screenshot privacy share" },
].filter(Boolean).map((e) => ({ args: {}, ...e }));

// [command, args, group, title, words]
const each = (list, f) => list.map(f);
const SIDES = ["left", "right", "up", "down"];
const NAMED = [
  ["tab.new", {}, "Tab", "New tab", "tab agent new task"],
  ["mod.open", { name: "picker" }, "Tab", "Go to space or tab…", "switch jump find"],
  ["tab.rename", {}, "Tab", "Rename tab", "tab"],
  ["tab.close", {}, "Tab", "Close tab", "tab kill"],
  ["tab.next", {}, "Tab", "Next tab", "tab"],
  ["tab.prev", {}, "Tab", "Previous tab", "tab"],
  ["pane.split", { direction: "down" }, "Pane", "Split down", "horizontal"],
  ["pane.close", {}, "Pane", "Close pane", "kill"],
  ...each(SIDES, (d) => ["pane.go", { direction: d }, "Pane", `Focus pane ${d}`, "move go"]),
  ...each(SIDES, (d) => ["pane.swap", { direction: d }, "Pane", `Swap pane ${d}`, "move"]),
  ["space.new", {}, "Space", "New space", "workspace"],
  ["space.rename", {}, "Space", "Rename space", "workspace"],
  ["space.close", {}, "Space", "Close space", "workspace kill"],
  ["space.next", {}, "Space", "Next space", "workspace"],
  ["space.prev", {}, "Space", "Previous space", "workspace"],
  ["layout.switch", {}, "Layout", "Next layout", "look switch"],
  ["layout.reset", {}, "Layout", "Reset layout", "new version default restore herdr's"],
  ["layout.clone", {}, "Layout", "Duplicate layout", "clone copy customize"],
  ["mod.clone", {}, "Layout", "Duplicate mod", "clone copy customize"],
  ["terminal.open", {}, "Terminal", "New terminal", "shell"],
  ["terminal.copy", {}, "Terminal", "Copy", "clipboard"],
  ["terminal.paste", {}, "Terminal", "Paste", "clipboard"],
  ["agent.next", {}, "Agent", "Next agent", ""],
  ["agent.prev", {}, "Agent", "Previous agent", ""],
  ["window.minimize", {}, "Window", "Minimize window", ""],
  ["window.maximize", {}, "Window", "Maximize window", "restore"],
  ["window.close", {}, "Window", "Close window", "quit"],
  ["app.help", {}, "App", "Keys", "keybindings shortcuts help"],
  ["app.welcome", {}, "App", "Welcome", "intro start onboarding"],
  ["app.whats_new", {}, "App", "What's new", "release changes news update"],
  ["app.reset", {}, "App", "Reset to the default screen", "escape hatch broken restore"],
  ["app.zoom_in", {}, "App", "Zoom in", "bigger font size"],
  ["app.zoom_out", {}, "App", "Zoom out", "smaller font size"],
  ["app.zoom_reset", {}, "App", "Reset zoom", "font size"],
  ["app.quit", {}, "App", "Quit Herdr", "exit"],
];

// They act on something you point at, or are here already under another name.
const HIDDEN = new Set([
  "space.move", "tab.move", "space.select", "tab.select", "pane.focus", "terminal.keep", "terminal.park", "terminal.kill",
  "terminal.show", "agent.focus", "layout.set", "layout.toggle", "layout.show", "layout.hide", "layout.resize", "layout.select",
  "mod.open", "overlay.close", "tab.settle", "tab.unsettle", "app.palette", "app.hide", "app.hide_others", "app.show_all",
  "app.theme", "app.settings", "pane.zoom", "pane.split",
]);
const LAYOUT_NAMES = { main: "Herdr", terminals: "Terminals", win98: "Herdr 98" };
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Other mods' dialogs that this layout has its own of, listed above.
const REPLACED = [idOf("mod.open", { name: "quick-actions" }), idOf("mod.open", { name: "machine-add" })];

const TARGETS = new Set(["id", "pane", "space", "terminal", "target"]);
// An entry of some mod.json's `palette`, or null when it is malformed; the command checks the rest.
// A mod's own command reaches only a copy that shows: without one (`here`) it does nothing.
function modEntry(p, known, here) {
  if (typeof p.title !== "string" || !p.title.trim() || typeof p.command !== "string") return null;
  const args = p.args ?? {}, c = known.get(p.command);
  if (!isObject(args)) return null;
  if (c) {
    const names = c.args.map((a) => a.name);
    if (Object.entries(args).some(([k, v]) => !names.includes(k) || (TARGETS.has(k) && v != null && typeof v !== "string"))) return null;
    const lacks = ({ name, required }) => required && !(name === "name" && p.command.endsWith(".rename")) && (args[name] == null || (typeof args[name] === "string" && !args[name].trim()));
    if (c.args.some(lacks)) return null;
  } else {
    const at = p.command.indexOf(".");
    if (at < 1 || p.command.slice(0, at) !== p.mod || !here.has(p.mod) || !p.command.slice(at + 1).trim() || Object.keys(args).length) return null;
  }
  const group = typeof p.group === "string" ? p.group.trim() : "";
  return { name: p.command, args, group: group || "Mod", title: p.title.trim(), words: `${typeof p.words === "string" ? p.words : ""} ${p.mod}` };
}

// `have`: what is listed already. `app`: { commands, layouts, themes, dark, layout, mac, here (the
// names of the mods that show), now (as for designed()) }.
export function others(have, mods, app) {
  const known = new Map(app.commands.map((c) => [c.name, c])), named = new Set(NAMED.map(([n]) => n));
  const list = [...searched(app.now), ...NAMED.filter(([n]) => known.has(n) && !(app.mac && n.startsWith("window.")) && !(!app.mac && n === "app.quit"))
    .map(([name, args, group, title, words]) => ({ name, args, group, title, words }))];
  for (const l of app.layouts) list.push({ name: "layout.switch", args: { name: l }, group: "Layout", title: `Layout: ${LAYOUT_NAMES[l] ?? capital(l)}`, words: "look switch" });
  // Only the themes of the lightness shown now; one named like a layout belongs to that layout.
  for (const { name, light } of app.themes) {
    if (Boolean(light) === app.dark || (name !== app.layout && app.layouts.includes(name))) continue;
    list.push({ name: "app.theme", args: { name }, group: "App", title: `Theme: ${name.replace(/-/g, " ")}`, words: "colors look" });
  }
  // What is new in the app shows up too, until it has a better name here.
  for (const c of known.values()) {
    if (named.has(c.name) || HIDDEN.has(c.name) || c.args.some((a) => a.required && a.name !== "name")) continue;
    const [noun, verb] = c.name.split(".");
    list.push({ name: c.name, args: {}, group: capital(noun), title: capital(`${verb.replace(/_/g, " ")} ${noun}`), words: c.about });
  }
  for (const p of mods) list.push(modEntry(p, known, app.here));
  const seen = new Set([...have.map((e) => e.id), ...REPLACED, idOf("mod.open", { name: "graphite-palette" })]), out = [];
  for (const e of list) {
    const id = e && idOf(e.name, e.args);
    if (!e || seen.has(id)) continue;
    seen.add(id);
    out.push({ keys: [], ...e, id });
  }
  return out;
}

// ---- Keys

const MODIFIERS = { ctrl: "Ctrl", control: "Ctrl", secondary: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Win", super: "Win", win: "Win", fn: "Fn" };
const ORDER = ["Ctrl", "Alt", "Shift", "Win", "Fn"];
const LABELS = { escape: "Esc", pageup: "Page Up", pagedown: "Page Down", left: "←", right: "→", up: "↑", down: "↓" };

// "ctrl-shift-p" -> "Ctrl Shift P"; "ctrl--" is Ctrl and the minus.
export function keyLabel(keys) {
  return String(keys ?? "").trim().split(/\s+/).filter(Boolean).map((stroke) => {
    const parts = stroke.split("-");
    let key = parts.pop();
    if (key === "") { key = "-"; parts.pop(); }
    const held = new Set(parts.map((p) => MODIFIERS[p.toLowerCase()] ?? p));
    if (/^[A-Z]$/.test(key)) held.add("Shift");
    return [...ORDER.filter((m) => held.has(m)), LABELS[key.toLowerCase()] ?? capital(key)].join(" ");
  }).join(", ");
}

// A binding's action as the id of an entry: "pane.split:right", "mod.open:x", or an object.
function actionId(action, known) {
  if (action.startsWith("{")) {
    try { const { command, args = {} } = JSON.parse(action); return idOf(command, args); } catch { return null; }
  }
  const at = action.indexOf(":");
  if (at < 0) return idOf(action);
  const name = action.slice(0, at), value = action.slice(at + 1), args = known.get(name)?.args ?? [];
  if (/^\d+$/.test(value) && args.some((a) => a.name === "index")) return idOf(name, { index: Number(value) });
  return args[0] ? idOf(name, { [args[0].name]: value }) : null;
}

// Entry id -> its key's label. What the layout or a focused terminal does with a key goes before
// the same key in `global`, so a key that does something else here is not shown.
export function keyTable(bindings, layout, commands) {
  const known = new Map(commands.map((c) => [c.name, c])), taken = new Set(), out = new Map();
  for (const section of ["terminal", `layout:${layout}`, "global"]) {
    const mine = bindings.filter((b) => b.section === section && b.keys);
    for (const b of mine) {
      const label = keyLabel(b.keys), id = taken.has(label) ? null : actionId(b.action, known);
      if (id && !out.has(id)) out.set(id, label);
    }
    for (const b of mine) taken.add(keyLabel(b.keys));
  }
  return out;
}
export const keyOf = (e, table) => table.get(e.id) ?? e.keys.map(([name, args]) => table.get(idOf(name, args))).find(Boolean) ?? "";
