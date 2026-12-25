// The top bar: Back and Forward, what is open (title or tabs, and the machine they are on), quick
// actions, the side panel's buttons and the window's. With the sidebar hidden it also shows how many
// agents need you or work, and the week's limit.
// It also keeps the 8 px round split panes and the notice of a lost machine (margins()).
// Command: "quick" (Alt Q) opens and closes quick actions.
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, exec, layout, nextCommand, openOverlay, panes, run, settings, shared, spaces, window as app } from "herdr";
import { agentState, agentTitle, clock, DAYS, find, folderName, glyph, hidden, icon, iconButton, isOff, layered, letter, machineList, meter, pal, placeOf } from "./kit.js";
import { BOX, boxAt, isUp, MOD as QUICK } from "./quick.js";

const stop = (_e, cx) => cx.stop_propagation();
const CARDS = 8; // round and between split panes
const STALE = 6 * 3600000;
const LOOK = 400; // ms between looks whether quick actions are still open
const PANELS = [
  { id: "editor", tip: "Editor  Alt E", off: "pen", on: [["pen-fill", "fg"]] },
  { id: "files", tip: "Files", off: "folder", on: [["folder-fill", "fg"], ["folder-cut", "selected"]] },
  { id: "search", tip: "Search in files  Alt Shift F", off: "find", on: [["find", "fg"]] },
  { id: "changes", tip: "Git  Alt G", off: "branch", on: [["branch", "fg"]] },
  { id: "issues", tip: "Issues", off: "issue", on: [["issue-fill", "fg"], ["issue-cut", "selected"]] },
  { id: "database", tip: "Databases  Alt Shift D", off: "db", on: [["db-fill", "fg"], ["db-cut", "selected"]] },
];
const RANK = { needs: 3, done: 2, working: 1, offline: 1, idle: 0 };
// While names are hidden: "Server A", "Server B" ..., as the sidebar counts them (graphite-side/groups.js, others()).
const machineName = (name) => (hidden() ? `Server ${letter([...new Set([...machineList().map((m) => m.name), ...spaces().map((s) => s.machine).filter(Boolean)])].indexOf(name))}` : name);

// Asks as Ctrl Shift W does (graphite-data's close-plan.js).
function closeTab(id) {
  const its = agents().filter((a) => a.tab === id);
  if (!its.some((a) => a.status === "working" || a.status === "blocked" || shared("sidebar.options")?.askIdle)) return run("tab.close", { id });
  openOverlay({ mod: "over9k-close", kind: "dialog", width: 380, height: 150, props: { tabs: [id] } });
}

export default class Bar extends View {
  init(_props, cx) {
    this.widths = new Map();
    this.drag = null;
    this.hover = null;
    this.width = 0; // the bar's, and its right group's, in window px
    this.end = 0;
    this.quick = null; // the overlay of quick actions while it is open
    this.pressed = null;
    if (checking()) return;
    // Layout commands cannot run while drawing: the margins follow a moment later.
    cx.timer.every(250, () => this.margins());
    cx.spawn(async (cx) => { for (;;) if (await nextCommand() === "quick") this.toggleQuick(this.quick, cx); });
  }

  // `open`: the overlay to close, or null to open one.
  toggleQuick(open, cx) {
    if (open) { closeOverlay(open); this.quick = null; return cx.notify(); }
    const zoom = Number(settings()?.zoom) || 1, sidebar = find(layout(), "sidebar");
    const side = !sidebar || sidebar.hidden ? 0 : (sidebar.size?.px ?? 0) * zoom;
    const id = this.quick = openOverlay({ mod: QUICK, kind: "popup", frame: "none", ...BOX, props: { height: BOX.height }, at: boxAt({ side, bar: this.width, end: this.end, zoom }) });
    cx.notify();
    // It closes by itself too (Esc, a press beside it, an action): only the window's status says so.
    cx.spawn(async (cx) => {
      while (this.quick === id) {
        await cx.sleep(LOOK);
        if (this.quick !== id || app()?.visible === false) continue;
        const r = await exec("herdr-app", ["status"], { timeout: 5000 }).catch(() => null);
        if (this.quick === id && !isUp(r?.stdout)) { this.quick = null; cx.notify(); }
      }
    });
  }

  // The space round the panes: 8 px when they are cards, none round a lone terminal. Above them, the
  // notice while their machine is not connected.
  margins() {
    const tree = layout(), space = spaces().find((s) => s.active), tab = space?.tabs?.find((t) => t.active);
    const notice = find(tree, "notice"), off = isOff(space?.machine);
    if (notice && off === Boolean(notice.hidden)) run(off ? "layout.show" : "layout.hide", { id: "notice" });
    if (!tab) return;
    const px = panes().filter((p) => p.tab === tab.id).length > 1 ? CARDS : 0;
    for (const id of ["margin-left", "margin-right", "margin-bottom"]) {
      const node = find(tree, id);
      if (!node || px === (node.hidden ? 0 : node.size?.px ?? 0)) continue;
      if (px) run("layout.resize", { id, px });
      if (Boolean(px) === Boolean(node.hidden)) run(px ? "layout.show" : "layout.hide", { id });
    }
  }

  // The shown space's tabs: name, state, whether it is split.
  tabs() {
    const space = spaces().find((s) => s.active), all = panes(), live = agents(), sp = spaces();
    const tabs = (space?.tabs ?? []).filter((t) => !t.settled || t.active).map((t, i) => {
      const own = all.filter((p) => p.tab === t.id), its = live.filter((a) => a.tab === t.id);
      const lead = own.find((p) => p.focused) ?? own.find((p) => its.some((a) => a.pane === p.pane)) ?? own[0];
      const a = its.find((x) => x.pane === lead?.pane) ?? its[0] ?? null;
      const state = its.map(agentState).sort((x, y) => RANK[y] - RANK[x])[0] ?? null;
      const named = /^(\d+|tb?[0-9a-z]+)$/.test(t.name ?? "") ? null : t.name;
      const title = a ? agentTitle(a, t.name, lead?.cwd) : named ?? lead?.name ?? lead?.program?.name ?? lead?.title ?? "Terminal";
      return { id: t.id, index: space.tabs.indexOf(t), active: t.active, state, title: hidden() ? `Session ${i + 1}` : title, count: own.length,
        folder: lead?.terminal && !space.machine ? folderName(placeOf(lead, sp)) : space.name, program: (a ?? lead)?.program?.name ?? "" };
    });
    return { space, tabs };
  }

  render(cx) {
    const c = pal(), tree = layout();
    const usage = find(tree, "pages")?.active === "usage-page", shut = Boolean(find(tree, "sidebar")?.hidden);
    const { space, tabs } = this.tabs(), machine = usage ? null : space?.machine;
    const lone = !usage && tabs.length === 1;
    return h_flex().id("graphite-bar").size_full().bg(c.canvas).pl(12).pr(8).gap(12).items_center().text_size(13).line_height("16px").text_color(c.fg)
      .on_size_change((size) => { this.width = size.width; })
      .on_window_mouse_move((e, cx) => { if (this.drag && e.pressed_button !== "left") { this.drag = null; cx.notify(); } })
      .when(shut, (el) => el.child(this.status(c, usage)))
      .child(this.history(c))
      .when(usage, (el) => el.child(this.usageHead(c)))
      .when(Boolean(machine) && !lone, (el) => el.child(this.server(machine, c)))
      .when(lone, (el) => el.child(this.title(tabs[0], machine, c)))
      .when(!usage && tabs.length > 1, (el) => el.child(h_flex().id("bar-tabs").flex_initial().min_w(0).gap(2).items_center().overflow_x_scroll().children(tabs.map((t, i) => this.tab(t, i, tabs, c)))))
      .when(!usage, (el) => el.child(iconButton("bar-new", "plus", { color: c.muted, tip: "New tab  Ctrl Shift T", click: () => openOverlay({ mod: "over9k-new-menu", kind: "popup", width: 340, height: 640 }) }).ml(-8)))
      .child(div().flex_1().min_w(16))
      .child(h_flex().id("bar-end").flex_none().gap(12).items_center().on_size_change((size) => { this.end = size.width; })
        .child(this.quickButton(c))
        .child(this.panels(c, tree, usage, tabs.find((t) => t.active)?.id))
        .when(app()?.buttons !== false, (el) => el.child(this.window(c))));
  }

  history(c) {
    const can = shared("graphite.history") ?? {};
    const button = (id, name, on, tip) => h_flex().id(`bar-${id}`).w(28).h(30).items_center().justify_center().rounded(8).tooltip(tip).on_mouse_down("left", stop)
      .when(Boolean(on), (el) => el.cursor_pointer().hover((s) => s.bg(c.hover)).on_click(() => run(`graphite-data.${id}`)))
      .child(icon(name, 16, on ? c.fg : "#5e5e66"));
    return h_flex().flex_none().mr(-6).child(button("back", "left", can.back, "Back  Alt Shift ←")).child(button("forward", "right", can.ahead, "Forward  Alt Shift →"));
  }

  // The machine the shown space is on.
  server(machine, c) {
    const off = isOff(machine), name = machineName(machine);
    return h_flex().id("bar-server").flex_none().max_w(220).h(20).mr(-2).pl(4).pr(14).gap(7).items_center().border_r_1().border_color("#ffffff24")
      .text_size(12).font_medium().text_color(c.text2).tooltip(off ? `${name}, not connected` : `These agents run on ${name}`)
      .child(icon(off ? "unplug" : "server", 14, c.text2)).child(div().min_w(0).truncate().child(name));
  }

  quickButton(c) {
    const on = Boolean(this.quick);
    return h_flex().id("bar-quick").w(34).h(32).mr(-4).flex_none().items_center().justify_center().rounded(8).cursor_pointer().tooltip("Quick actions  Alt Q")
      .when(on, (el) => el.bg(c.selected)).hover((s) => s.bg(on ? c.selected : c.hover))
      // The press itself may close the popup: what the click does is decided before that.
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.pressed = this.quick; })
      .on_click((_e, cx) => this.toggleQuick(this.pressed, cx))
      .child(icon("terminal", 16, on ? c.fg : c.icon));
  }

  status(c, usage) {
    const count = {}, w = shared("graphite.week");
    for (const a of agents()) { const s = agentState(a); count[s] = (count[s] ?? 0) + 1; }
    const words = { needs: count.needs === 1 ? "needs you" : "need you", done: "finished", working: "working" };
    const color = !w || (w.at && Date.now() - w.at > STALE) ? c.muted : w.runsOutAt || w.level === "out" ? c.red : c.fg;
    return h_flex().h(36).p(2).gap(2).flex_none().items_center().rounded(10).bg(c.chrome).border_1().border_color(c.ring).on_mouse_down("left", stop)
      .child(iconButton("bar-sidebar", "sidebar", { radius: 7, tip: "Show sidebar  Ctrl Shift B", click: () => run("graphite-data.sidebar") }))
      .children(["needs", "done", "working"].filter((s) => count[s]).map((s) => h_flex().pl(6).pr(9).gap(6).items_center().text_size(12).font_medium().child(glyph(s, 14)).child(`${count[s]} ${words[s]}`)))
      .child(h_flex().id("bar-week").h(30).px(9).gap(8).items_center().rounded(7).cursor_pointer().text_size(12).font_medium().tooltip(w ? `Claude week, ${w.pct}% used` : "Claude week, no reading yet")
        .when(usage, (el) => el.bg(c.selected)).hover((s) => s.bg(usage ? c.selected : c.hover)).on_click(() => run("graphite-data.usage"))
        .child(meter(w?.pct ?? 0, w?.even ?? null, 36, 4, color)).child(w ? `${w.pct}%` : "–"));
  }

  usageHead(c) {
    const at = shared("graphite.week")?.at;
    const when = at ? `Claude, read ${DAYS[new Date(at).getDay()].slice(0, 3)} ${clock(at)}` : "Claude, not read yet";
    return h_flex().min_w(0).gap(8).items_center()
      .child(v_flex().min_w(0).gap(1).child(div().font_semibold().child("Usage")).child(div().truncate().text_size(11).line_height("14px").text_color(c.muted).child(when)))
      .child(iconButton("usage-read", "refresh", { icon: 14, color: c.text2, tip: "Read limits now", click: () => { run("graphite-data.limits"); run("graphite-usage.refresh"); } }));
  }

  title(t, machine, c) {
    const where = [machine && machineName(machine), hidden() ? null : t.folder, t.program];
    return v_flex().id("bar-title").min_w(0).gap(1)
      .child(div().truncate().font_semibold().child(t.title))
      .child(div().truncate().text_size(11).line_height("14px").text_color(c.muted).child(where.filter(Boolean).join(", ")));
  }

  tab(t, i, tabs, c) {
    const live = t.state && t.state !== "idle", over = this.hover === t.id;
    return h_flex().id(`bar-tab-${t.id}`).h(32).min_w((t.active ? 120 : 88) + (live ? 22 : 0) + (t.count > 1 ? 22 : 0)).max_w(288).flex_initial().flex_shrink(t.active ? 0.3 : 1).pl(12).pr(5).gap(8).items_center().rounded(8).cursor_pointer().font_medium()
      .text_color(t.active ? c.fg : c.muted).when(t.active, (el) => el.bg(c.selected)).hover((s) => s.bg(t.active ? c.selected : c.hover)).tooltip(t.title)
      .opacity(this.drag?.moved && this.drag.id === t.id ? 0.6 : 1)
      .on_size_change((size) => { this.widths.set(t.id, size.width); })
      .on_hover((on, cx) => { this.hover = on ? t.id : this.hover === t.id ? null : this.hover; cx.notify(); })
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        this.drag = { id: t.id, moved: false };
        if (e.click_count === 2) { this.drag = null; return void run("tab.rename", { id: t.id }); }
        if (!t.active) run("tab.select", { id: t.id });
      })
      .on_mouse_up("left", (_e, cx) => { this.drag = null; cx.notify(); })
      // A dragged tab takes the place of the one it passes the middle of.
      .on_mouse_move((e, cx) => {
        const d = this.drag;
        if (!d || d.id === t.id || e.pressed_button !== "left") return;
        const from = tabs.findIndex((x) => x.id === d.id), half = (this.widths.get(t.id) ?? 0) / 2;
        if (from < 0 || (from < i ? e.local_position.x < half : e.local_position.x > half)) return;
        d.moved = true;
        run("tab.move", { id: d.id, index: t.index });
        cx.notify();
      })
      .on_mouse_down("middle", (_e, cx) => { cx.stop_propagation(); run("tab.close", { id: t.id }); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "over9k-menu", kind: "popup", width: 220, height: 300, props: { tab: "tab", target: { id: t.id } } }); })
      .when(live, (el) => el.child(glyph(t.state, 14)))
      .child(div().flex_1().min_w(0).truncate().child(t.title))
      .when(t.count > 1, (el) => el.child(icon("columns", 14, c.muted)))
      // Always there, so the tab keeps its width when it shows.
      .child(iconButton(`bar-close-${t.id}`, "close", { size: 22, icon: 12, radius: 6, color: c.icon, tip: "Close tab  Ctrl Shift W", click: (_e, cx) => { cx.stop_propagation(); closeTab(t.id); } }).ml(-4).opacity(over || t.active ? 1 : 0));
  }

  // `tab`: the shown tab's id. The editor is a pane of it, the others open in the side panel.
  panels(c, tree, usage, tab) {
    const panel = find(tree, "panel"), body = find(tree, "panel-body"), own = panes().filter((p) => p.tab === tab);
    const branch = hidden() ? null : own.find((p) => p.focused)?.branch;
    return h_flex().h(36).p(2).gap(1).flex_none().items_center().rounded(10).bg(c.chrome).border_1().border_color(c.ring).on_mouse_down("left", stop)
      .children(PANELS.filter((p) => p.id === "editor" || find(tree, p.id)).map((p) => {
        const on = !usage && (p.id === "editor" ? own.some((x) => x.mod === "file-editor") : panel && !panel.hidden && body?.active === p.id);
        return h_flex().id(`bar-panel-${p.id}`).w(34).h(30).items_center().justify_center().rounded(7).cursor_pointer().tooltip(p.id === "changes" && branch ? `Git, branch ${branch}  Alt G` : p.tip)
          .when(on, (el) => el.bg(c.selected)).hover((s) => s.bg(on ? c.selected : c.hover)).on_click(() => run(`graphite-data.${p.id}`))
          .child(on ? layered(16, ...p.on.map(([n, role]) => [n, c[role]])) : icon(p.off, 16, c.icon));
      }));
  }

  window(c) {
    const max = Boolean(app()?.maximized);
    const button = (id, name, size, tip, close) => h_flex().id(`win-${id}`).w(36).h(32).items_center().justify_center().rounded(8).cursor_pointer().tooltip(tip)
      .text_color(c.muted).hover((s) => s.bg(close ? "#c42b1c" : c.hover).text_color("#ffffff")).on_mouse_down("left", stop).on_click(() => run(`window.${id}`)).child(icon(name, size));
    return h_flex().flex_none().child(button("minimize", "minimize", 14, "Minimize")).child(button("maximize", max ? "restore" : "square", max ? 14 : 12, max ? "Restore" : "Maximize")).child(button("close", "close", 14, "Close window", true));
  }
}
