// Three blocks around the terminals of the "Herdr Graphite" layout, by props (the header is changed from Herdr's
// sheet-pane, Apache-2.0, see NOTICE):
//   { pane, terminal }   the header of a pane (the tab block's pane.header, 40 px): its agent's
//                        state and name, close (on hover) and zoom. Click: focus the pane. When
//                        its agent has the focus and its cache has expired: "Clear and recap".
//   { role: "banner" }   floating over the tab block: the same for a tab of one pane, in words.
//                        Over split panes it would cover their headers, so there it is not drawn.
//   { role: "offline" }  the layout's block "notice" above the panes (56 px): the shown space's machine
//                        has no connection, or wants a login. Nothing while it is connected.
//
// The header started from Herdr's `sheet-pane` mod (Apache-2.0), see NOTICE.
import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, checking, keys, openOverlay, panes, props, run, settings, shared, spaces, window as app } from "herdr";
import { agentState, agentTitle, glyph, hidden, icon, iconButton, infoOf, isCold, isOff, letter, machineInfo, machineList, machineOf, pal, stateOf, tokens } from "./kit.js";
import { lost } from "./lost.js";

const LEAST = 5; // % of context below which reading it again costs little
const WIDTH = 620; // the sentence on one line, with both buttons

// ---- Header

// "ctrl-shift-z" -> "Ctrl Shift Z", as tooltips show keys.
function keyOf(action) {
  const k = keys().find((b) => b.action === action && !b.section?.startsWith("mod:"))?.keys;
  return k ? "  " + k.split(/-(?=.)/).map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(" ") : "";
}

const words = (s) => { const w = (s ?? "").replace(/[-_]+/g, " ").trim(); return w.charAt(0).toUpperCase() + w.slice(1); };

// A tab's name says which agent it is only while the tab has one agent.
function nameOf(p, a) {
  if (p.mod) return (!hidden() && p.name) || words(p.title && !hidden() ? p.title : p.mod);
  const program = p.program?.name;
  if (hidden()) return program || "Terminal";
  if (!a) return p.name || program || (p.title !== p.terminal && p.title) || "Terminal";
  const alone = agents().filter((x) => x.tab === p.tab).length === 1;
  const tab = alone ? spaces().flatMap((s) => s.tabs ?? []).find((t) => t.id === p.tab)?.name : null;
  return agentTitle(a, tab, p.cwd);
}

function programIcon(p, c) {
  const it = p.program;
  if (!it?.icon) return svg("mods/graphite-pane/terminal.svg").size(14).flex_none().text_color(p.focused ? c.fg : c.muted);
  return it.tint ? svg(it.icon).size(14).flex_none().text_color(p.focused ? c.fg : c.muted)
    : image(it.icon).w(14).h(14).flex_none().opacity(p.focused ? 1 : 0.6);
}

function close(pane) {
  // Asks as Ctrl Shift X does (graphite-data's close-plan.js).
  const st = agents().find((a) => a.pane === pane)?.status;
  if (!st || (st !== "working" && st !== "blocked" && !shared("sidebar.options")?.askIdle)) return run("pane.close", { pane });
  openOverlay({ mod: "over9k-close", kind: "dialog", width: 380, height: 150, props: { panes: [pane] } });
}

// ---- Banner

const chatOf = (a, info) => info?.transcript ?? a.address;
const again = (info) => `Cache expired. The next message reads all ${info.tokens ? `${tokens(info.tokens)} of` : "its"} context again.`;
const RECAP = "Clears the chat, then Claude reads the old one and says where you left off";

// ---- Offline

const NARROW = 480; // under this the strip leaves its first sentence the room of the rest
// While names are hidden: "Server A", in the order of graphite.machines.
function machineName(name) {
  if (!hidden()) return name;
  const i = machineList().findIndex((m) => m.name === name);
  return i < 0 ? "Server" : `Server ${letter(i)}`;
}
const shownSpace = () => spaces().find((s) => s.active);

export default class Pane extends View {
  init(_props, cx) {
    this.role = props()?.role ?? null;
    this.width = 0;
    this.copied = null; // the command copied a moment ago
    this.hovered = false;
    this.put = {}; // chat -> the cacheUntil its banner was closed at
    this.drawn = null;
    if (checking()) return;
    // A cache expires by the clock, and a machine stays away longer, with nothing else changing.
    cx.timer.every(15000, (cx) => { if (app()?.visible !== false && (this.role === "offline" ? this.lost()?.say ?? null : this.says()) !== this.drawn) cx.notify(); });
  }

  render() { return this.role === "offline" ? this.strip() : this.role === "banner" ? this.banner() : this.header(); }

  header() {
    const c = pal(), { pane, terminal } = props() ?? {};
    const p = panes().find((x) => x.pane === pane);
    if (!p) return div().size_full().bg(c.pane);
    const a = agents().find((x) => x.pane === pane) ?? null, says = this.drawn = this.says();
    return h_flex().id(`gp-${pane}`).size_full().pl(14).pr(6).gap(8).items_center().bg(c.pane)
      .on_hover((on, cx) => { this.hovered = on; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        openOverlay({ mod: "over9k-menu", kind: "popup", width: 220, height: 300, props: { tab: "pane", target: { pane, terminal: p.terminal ?? terminal ?? null } } });
      })
      .when(!p.mod, (el) => el.child(p.status ? glyph(isOff(machineOf(p.terminal)) ? "offline" : stateOf(p.status), 14) : programIcon(p, c)))
      .child(div().flex_1().min_w_0().truncate().text_size(12).line_height("16px").font_medium().text_color(p.focused ? c.fg : c.muted).child(nameOf(p, a)))
      .when(says === "recap", (el) => el.child(div().flex_none().text_size(12).text_color(c.muted).child("Reading the recap...")))
      .when(says === "cold", (el) => el.child(this.recap(`gp-recap-${pane}`, 24, 10, `${again(infoOf(a.address))} ${RECAP}`)))
      // Left of zoom, so zoom stays under the pointer when this one appears.
      .when(this.hovered, (el) => el.child(this.small(`gp-x-${pane}`, "close", { color: c.muted, tip: "Close pane" + keyOf("pane.close"), click: () => close(pane) })))
      .child(this.small(`gp-z-${pane}`, "zoom", { color: p.zoomed ? c.fg : c.muted, on: p.zoomed, tip: (p.zoomed ? "Show all panes" : "Zoom pane") + keyOf("pane.zoom"), click: () => run("pane.zoom", { pane }) }));
  }

  // The click stays with the button: the header's own would focus the pane.
  small(id, name, { click, ...rest }) {
    return iconButton(id, name, { size: 28, icon: 14, radius: 7, ...rest, click: (_e, cx) => { cx.stop_propagation(); click(cx); } });
  }

  recap(id, height, px, tip) {
    const c = pal();
    return h_flex().id(id).h(height).px(px).flex_none().items_center().rounded(7).bg(c.button).cursor_pointer()
      .text_size(12).font_medium().text_color(c.fg).hover((s) => s.bg(c.hover)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); run("graphite-data.recap"); })
      .child("Clear and recap");
  }

  // What this block says of the cache now: the focused pane's header in a split tab, else the banner.
  says() {
    const pane = agents().find((x) => x.focused)?.pane, tab = panes().find((x) => x.pane === pane)?.tab;
    if (!tab) return null;
    const split = panes().filter((x) => x.tab === tab).length > 1, banner = this.role === "banner";
    return (banner ? !split : split && props()?.pane === pane) ? this.what() : null;
  }

  // Of the focused agent: "recap", "cold" or null.
  what() {
    const a = agents().find((x) => x.focused);
    // Of a lost machine only the last screen is here: nothing can be cleared.
    if (!a || agentState(a) === "offline") return null;
    if (shared("graphite.recap") === a.address) return "recap";
    const info = infoOf(a.address), st = stateOf(a.status);
    if ((st !== "idle" && st !== "done") || !isCold(info) || info.context < LEAST) return null;
    return this.put[chatOf(a, info)] === info.cacheUntil ? null : "cold";
  }

  banner() {
    const c = pal(), what = this.drawn = this.says();
    if (!what) return div();
    // Herdr's frame adds 5 px above and below.
    const row = h_flex().id("gp-banner").items_center().gap(10).py(3).pl(12).text_size(13).line_height("16px");
    const say = (text) => div().text_color("#c9c9cf").child(text);
    if (what === "recap") return row.pr(16).min_h(34).child(glyph("working")).child(say("Clearing and reading the recap...").flex_none());
    const a = agents().find((x) => x.focused), info = infoOf(a.address);
    return row.w(WIDTH).max_w_full().pr(8).child(icon("history", 16, c.muted))
      .child(say(again(info)).flex_1().min_w_0())
      .child(h_flex().flex_none().items_center().gap(4)
        .child(this.recap("gp-recap", 28, 12, RECAP))
        .child(this.small("gp-hide", "close", { color: c.muted, tip: "Hide until this chat's cache expires again",
          click: (cx) => { this.put[chatOf(a, info)] = info.cacheUntil; cx.notify(); } })));
  }

  lost() { const name = shownSpace()?.machine; return name ? lost(machineInfo(name), machineName(name), Date.now()) : null; }

  strip() {
    const c = pal(), it = this.lost(), tab = shownSpace()?.tabs?.find((t) => t.active)?.id;
    this.drawn = it?.say ?? null;
    if (!it) return div();
    // In line with the cards of a split tab, whose margins are 8 px (graphite-bar).
    const split = panes().filter((p) => p.tab === tab).length > 1, narrow = this.width > 0 && this.width / (Number(settings()?.zoom) || 1) < NARROW;
    const card = h_flex().id("gp-offline").w_full().h(40).pl(11).gap(10).items_center().overflow_hidden().rounded(10).bg(c.chrome).border_1().border_color(c.ring)
      .text_size(13).line_height("16px")
      .on_size_change((size, cx) => { if (size.width !== this.width) { this.width = size.width; cx.notify(); } })
      .child(icon("unplug", 16, c.fg));
    const say = div().flex_initial().min_w(0).truncate().font_semibold().text_color(c.fg).child(it.say);
    return h_flex().size_full().px(split ? 8 : 16).items_center().child(it.command ? this.login(card, say, it, narrow, c)
      // The rest gives way first: it has only the room the sentence leaves.
      : card.pr(13)
        .child(h_flex().flex_1().min_w(0).gap(4).child(say).child(div().flex_1().min_w(0).truncate().text_color("#c9c9cf").child(it.more)))
        .child(h_flex().id("gp-again").flex_none().gap(8).items_center().text_size(12).text_color(c.text2)
          .when(narrow, (el) => el.tooltip("Reconnecting")).child(glyph("working", 14)).when(!narrow, (el) => el.child("Reconnecting"))));
  }

  login(card, say, it, narrow, c) {
    const done = this.copied === it.command;
    return card.pr(5).child(say)
      .when(!narrow, (el) => el.child(div().flex_initial().flex_shrink(100).min_w(0).truncate().px(10).py(6).rounded(7).bg(c.canvas)
        .font_family(settings()?.font_family ?? "JetBrains Mono").text_size(12).line_height("16px").text_color(c.fg).child(it.shown)))
      .child(div().flex_1())
      .child(h_flex().id("gp-copy").h(28).min_w(64).px(12).flex_none().items_center().justify_center().rounded(7).bg(c.button).cursor_pointer()
        .text_size(12).font_medium().text_color(c.fg).hover((s) => s.bg(c.hover)).tooltip(`Copy ${it.shown}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.write_to_clipboard(it.command);
          this.copied = it.command;
          cx.timer.after(2000, (cx) => { this.copied = null; cx.notify(); });
          cx.notify();
        })
        .child(done ? "Copied" : "Copy"));
  }
}
