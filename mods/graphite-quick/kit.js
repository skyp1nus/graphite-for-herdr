// The design's shared pieces: colours, icons, agent states, small controls, names and times.
// One source, kit/kit.js: tools/sync-kit.sh copies it into every graphite-* mod that draws,
// because Herdr mods cannot import from each other. Edit it there, never in a copy.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, home, shared } from "herdr";

// The theme's colours by role, plus the few the design adds to them.
export function pal() {
  const t = theme();
  return {
    canvas: t.canvas, chrome: t.chrome, popover: t.popover, selected: t.selected, border: t.border,
    fg: t.foreground, muted: t.muted, dim: t.dim, needs: t.blocked, done: t.done,
    text2: "#c0c0c7", icon: "#b4b4bb", hover: "#ffffff12", on: "#ffffff1f", field: "#ffffff0f", seg: "#3a3a3e",
    ring: "#ffffff12", line: "#ffffff14", track: "#ffffff2e", needsText: "#ffb46e", red: "#ff4245", mark: "#1f1000",
    panel: "#101012", pane: "#111113", button: "#ffffff1a",
    add: "#5fd78a", addText: "#b5f0c6", addBg: "#30d15821", del: "#ff8a84", delText: "#ffb3ae", delBg: "#ff453a24",
    project: ["#00a888", "#9887ef", "#e24d8b"], other: "#66666e",
  };
}

export const KIT = "mods/graphite-kit";
// An icon of the design in one colour. Names: the files of mods/graphite-kit.
export const icon = (name, size = 16, color) => {
  const el = svg(`${KIT}/${name}.svg`).size(size).flex_none();
  return color ? el.text_color(color) : el;
};
// Icons drawn over each other (a mark cut into a filled shape). layers: [[name, color], ...]
export const layered = (size, ...layers) => div().relative().size(size).flex_none()
  .children(layers.filter(Boolean).map(([name, color]) => div().absolute().top_0().left_0().child(icon(name, size, color))));

// ---- Other machines. Their ids carry the machine: "vps/t3". graphite-data keeps
// shared graphite.machines: [{ name, state, off, login, since (ms, when off), linger (the user to run enable-linger for, or null) }].
export const machineOf = (id) => { const s = String(id ?? ""), i = s.indexOf("/"); return i > 0 ? s.slice(0, i) : null; };
export const machineList = () => shared("graphite.machines") ?? [];
export const machineInfo = (name) => (name ? machineList().find((m) => m.name === name) ?? null : null);
// No connection: what Herdr still lists of that machine is as last seen.
export const isOff = (name) => machineInfo(name)?.off === true;

// ---- Agent states: "needs" (waits for you), "done" (finished, not seen), "working", "idle",
// and "offline" (its machine is not connected, so the state is not known).
export const stateOf = (status) => (status === "blocked" ? "needs" : status === "done" || status === "working" ? status : "idle");
export const agentState = (a) => (isOff(machineOf(a.address)) ? "offline" : stateOf(a.status));
export const STATE_WORDS = { needs: "Needs you", done: "Finished", working: "Working", idle: "Idle", offline: "Not connected" };
export function glyph(state, size = 16) {
  const c = pal();
  if (state === "needs") return layered(size, ["needs", c.needs], ["needs-mark", c.mark]);
  if (state === "done") return icon("done", size, c.done);
  if (state === "working") return div().relative().size(size).flex_none()
    .child(div().absolute().top_0().left_0().child(icon("track", size, "#ffffff33")))
    .child(div().absolute().top_0().left_0().child(icon("arc", size, c.fg).spin(1000)));
  return icon(state === "offline" ? "offline" : "idle", size, c.dim);
}

// The context ring: pct 1..100, drawn in 5% steps.
export function ctxRing(pct, size = 14) {
  const step = Math.min(100, Math.max(5, Math.round(pct / 5) * 5));
  return layered(size, ["ctx/track", "#ffffff2e"], [`ctx/${step}`, "#c9c9cf"]);
}

// A thin meter with a tick where an even pace would be. used, even: 0..100.
export function meter(used, even, width, height = 4, color = null, track = "#ffffff2e") {
  const c = pal(), r = height / 2;
  const x = (v) => Math.round(Math.max(0, Math.min(100, v)) / 100 * width);
  return div().relative().w(width).h(height + 6).flex_none()
    .child(div().absolute().left_0().top(3).w(width).h(height).rounded(r).bg(track))
    .child(div().absolute().left_0().top(3).w(x(used)).h(height).rounded(r).bg(color ?? c.fg))
    .when(even != null, (el) => el.child(div().absolute().left(Math.min(width - 2, x(even))).top_0().w(2).h(height + 6).rounded(1).bg(c.muted)));
}

// A square button with an icon. The press stays with it, so it never drags the window.
export function iconButton(id, name, { size = 30, icon: px = 16, radius = 8, color, tip, on = false, click }) {
  const c = pal();
  return h_flex().id(id).size(size).flex_none().items_center().justify_center().rounded(radius).cursor_pointer()
    .when(on, (el) => el.bg(c.on)).hover((s) => s.bg(on ? c.on : c.hover))
    .when(Boolean(tip), (el) => el.tooltip(tip))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => click?.(e, cx))
    .child(icon(name, px, color ?? c.fg));
}

// ---- Paths: Windows paths come with either slash; everything here uses "/".
export const norm = (p) => (p == null ? null : String(p).replace(/\\/g, "/").replace(/(.)\/+$/, "$1"));
export const homeDir = () => norm(home());
export const base = (p) => (norm(p) ?? "").split("/").filter(Boolean).pop() ?? "";
export const same = (a, b) => (norm(a) ?? "").toLowerCase() === (norm(b) ?? "").toLowerCase();
export const inside = (p, dir) => { const a = (norm(p) ?? "").toLowerCase(), d = (norm(dir) ?? "").toLowerCase(); return a === d || a.startsWith(d.endsWith("/") ? d : d + "/"); };
export const folderName = (p) => (same(p, homeDir()) ? "Home" : base(p));

// ---- Names. While shared `names.hidden` is on (screen sharing), names are made-up ones.
export const hidden = () => shared("names.hidden") === true;
export const letter = (n) => String.fromCharCode(65 + (n % 26));
// The agent's name: its pane's or tab's given name, else the task its program puts in the title.
const NOT_A_NAME = /^(\d+|tb?[0-9a-z]+)$/;
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}[(]+/u, "").trim();
export function agentTitle(a, tabName, cwd) {
  if (a.pane_name) return a.pane_name;
  if (tabName && tabName !== a.program?.name && !NOT_A_NAME.test(tabName)) return tabName;
  let live = clean(a.title);
  const parts = live.split(" - "), app = parts[0]?.toLowerCase();
  if (parts.length >= 2 && (parts[0].length <= 3 || app === a.program?.name?.toLowerCase() || app === a.program?.key))
    live = parts.length >= 3 ? parts.slice(1, -1).join(" - ") : "";
  if (!live || live === a.address || live === a.address?.split("/").pop() || (cwd && live === base(cwd))) live = "";
  if (/^([~/]|[A-Za-z]:[\\/])/.test(live) || live.includes("@") || live.toLowerCase() === a.program?.key) live = "";
  return live || a.program?.name || a.address;
}

// ---- Times. ms -> "20m", "6h", "3d"; under a minute "".
export function span(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h` : `${Math.floor(h / 24)}d`;
}
const pad = (n) => String(n).padStart(2, "0");
export const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// What graphite-data knows of an agent: { context (%), tokens, window, cacheUntil (s), lastAt (s),
// transcript, model, effort, ask } or null.
export const infoOf = (address) => (shared("graphite.info") ?? {})[address] ?? null;
export const isCold = (info, now = Date.now()) => Boolean(info?.cacheUntil && info.context > 0 && now / 1000 > info.cacheUntil);
// The second line of an agent's row: what it waits for, how long it works or is idle, and
// whether its prompt cache has expired.
export function subline(a, info, now = Date.now()) {
  const st = stateOf(a.status);
  if (agentState(a) === "offline") return `Last seen ${{ needs: "waiting for you", done: "finished", working: "working", idle: "idle" }[st]}`;
  if (st === "needs") return info?.ask || "Needs your answer";
  if (st === "done") return "Finished";
  const from = st === "idle" && info?.lastAt ? info.lastAt * 1000 : a.since;
  const long = from ? span(now - from) : "";
  if (st === "working") return long ? `Working ${long}` : "Working";
  return `Idle${long ? ` ${long}` : ""}${isCold(info, now) ? ", cache expired" : ""}`;
}

// 1M, 290K, 850
export const tokens = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(Math.round(n ?? 0)));

// A node of the layout by id, and whether it shows.
export function find(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) { const f = find(child, id); if (f) return f; }
  return null;
}

// The folder a terminal's work belongs to, as the list groups it: the linked worktree its Claude
// session moved to, else the closest space folder around it, else its repository, else its folder.
export function placeOf(p, sp) {
  const home = homeDir(), tops = shared("graphite.tops") ?? {};
  const said = norm(infoOf(p.terminal)?.cwd), cwd = norm(p.cwd) ?? home;
  if (said && tops[said]?.worktree) return tops[said].top;
  const spaces = sp.filter((s) => !s.machine && s.folder && !same(s.folder, home)).map((s) => norm(s.folder));
  const best = spaces.filter((d) => inside(cwd, d)).sort((a, b) => b.length - a.length)[0];
  return best ?? tops[cwd]?.top ?? cwd;
}
