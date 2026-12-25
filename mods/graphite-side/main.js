// The sidebar card: which agents there are, what each one needs, and the week's limit.
// Roles by props: none, the card; "week", the limit's popover; "computers", the computer menu.
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, layout, nextCommand, openOverlay, props, run, setAgentOrder, setShared, settings, shared, window as app } from "herdr";
import { ctxRing, DAYS, clock, find, glyph, hidden, homeDir, icon, iconButton, letter, meter, pal, same, span } from "./kit.js";
import { grouped, machineFacts, machineName, others, rows } from "./groups.js";
import { chatsRow, machineRows, resolve } from "./words.js";

const MOD = "graphite-side";
const PREFS = "graphite.side"; // { mode: "spaces" | "status", parked: open or not, show: "all" | "local" | a machine's name }
const prefs = () => { const { machine: _old, ...kept } = shared(PREFS) ?? {}; return { mode: "spaces", parked: false, show: "all", ...kept }; };
const save = (patch) => setShared(PREFS, { ...prefs(), ...patch });
const STALE = 6 * 3600000;
const stop = (_e, cx) => cx.stop_propagation();
const newMenu = (p) => openOverlay({ mod: "over9k-new-menu", kind: "popup", width: 340, height: 640, ...(p ? { props: p } : {}) });
const usageOpen = () => find(layout(), "pages")?.active === "usage-page";
const leaveUsage = () => { if (usageOpen()) run("layout.select", { stack: "pages", child: "agents-page" }); };
// A press beside a popup closes it before the button under the pointer gets its click: that click
// is the second one on the button, so it must not open the popup again.
const SHUT = "graphite.side.shut";
const justShut = (role) => { const s = shared(SHUT); return s?.role === role && Date.now() - s.at < 500; };
// The machine menu: 6 around, 44 a machine, a line of 13 and two rows of 34.
const MENU = { x: 16, y: 52, width: 288, row: 44, rest: 93 };

export default class Side extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.role = p.role ?? null;
    this.overlay = p.overlay ?? null;
    this.hover = null;
    this.height = 0;
    if (this.role || checking()) return;
    // The times in the rows ("Idle 20m").
    cx.timer.every(20000, (cx) => { if (app()?.visible) cx.notify(); });
    // graphite-side.week and graphite-side.computers open the two popovers from the keyboard.
    cx.spawn(async () => {
      for (;;) {
        const name = await nextCommand();
        if (name === "week") this.openWeek();
        if (name === "computers") this.openComputers();
      }
    });
  }

  // Herdr calls it when the popup goes.
  close() { if (this.role) setShared(SHUT, { role: this.role, at: Date.now() }); }

  openWeek() {
    if (justShut("week")) return;
    const z = Number(settings()?.zoom) || 1;
    openOverlay({ mod: MOD, kind: "popup", frame: "none", width: 272, height: 176, props: { role: "week" }, at: { x: 16 * z, y: Math.max(8, this.height - (130 + 166) * z) } });
  }

  openComputers() {
    if (justShut("computers")) return;
    run("graphite-data.machines");
    const z = Number(settings()?.zoom) || 1, n = others().length, room = (this.height || Infinity) / z - MENU.y - 18;
    const height = Math.min(MENU.rest + MENU.row * (n ? n + 2 : 1), Math.max(MENU.rest + MENU.row * 2, Math.floor(room)));
    openOverlay({ mod: MOD, kind: "popup", frame: "none", width: MENU.width, height: height + 10, props: { role: "computers", height }, at: { x: MENU.x * z, y: MENU.y * z } });
  }

  render(cx) {
    if (this.role === "week") return this.weekCard(cx);
    if (this.role === "computers") return this.computers();
    const c = pal(), pref = prefs(), show = resolve(pref.show, others());
    const list = rows(Date.now()), groups = grouped(list, pref.mode, show);
    setAgentOrder(groups.flatMap((g) => g.rows).filter((r) => r.agent).map((r) => r.agent.address));
    return div().id("graphite-side").size_full().bg(c.canvas).pt(8).pb(8).pl(8)
      .on_size_change((size) => { this.height = size.height; })
      .child(v_flex().size_full().rounded(16).overflow_hidden().bg(c.chrome).border_1().border_color(c.ring).text_size(13).line_height("16px").text_color(c.fg)
        .child(this.head(c, show))
        .child(this.tools(c, pref))
        .child(v_flex().id("side-list").flex_1().min_h(0).overflow_y_scroll().px(7).pb(8).on_mouse_down("left", stop)
          .children(groups.map((g) => this.group(g, c)))
          .children(this.rest(c, pref, show, list)))
        .child(this.foot(c)));
  }

  head(c, show) {
    return h_flex().h(44).flex_none().px(7).gap(2).items_center()
      .child(iconButton("side-hide", "sidebar", { tip: "Hide sidebar  Ctrl Shift B", click: () => run("graphite-data.sidebar") }))
      .child(h_flex().id("side-computer").h(30).min_w(0).px(8).gap(6).items_center().rounded(8).cursor_pointer().hover((s) => s.bg(c.hover)).tooltip("Switch computer")
        .on_mouse_down("left", stop).on_click(() => this.openComputers())
        .child(div().min_w(0).truncate().font_semibold().child(show === "all" ? "All machines" : show === "local" ? "This computer" : machineName(show))).child(icon("updown", 14, c.muted)))
      .child(div().flex_1())
      .child(iconButton("side-new", "plus", { tip: "New agent, or resume a past chat", click: () => newMenu() }));
  }

  tools(c, pref) {
    const seg = (id, label) => h_flex().id(`side-by-${id}`).flex_1().h(24).items_center().justify_center().rounded(6).cursor_pointer().text_size(12).font_medium()
      .text_color(pref.mode === id ? c.fg : c.muted).when(pref.mode === id, (el) => el.bg(c.seg)).when(pref.mode !== id, (el) => el.hover((s) => s.text_color(c.fg)))
      .on_click(() => save({ mode: id })).child(label);
    return v_flex().flex_none().px(7).pt(4).pb(8).gap(8).on_mouse_down("left", stop)
      .child(h_flex().id("side-search").h(32).px(8).gap(8).items_center().rounded(8).bg(c.field).text_color(c.muted).cursor_pointer().hover((s) => s.bg(c.button))
        .on_click(() => run("mod.open", { name: "graphite-palette" }))
        .child(icon("search", 16, c.muted)).child(div().flex_1().child("Search or run")).child(div().text_size(11).child("Ctrl Shift P")))
      .child(h_flex().h(28).p(2).gap(2).rounded(8).bg(c.field).child(seg("spaces", "Spaces")).child(seg("status", "By status")));
  }

  group(g, c) {
    const over = this.hover === g.key, r = g.repo;
    const count = (id, name, n, path) => h_flex().id(`side-${id}-${g.key}`).gap(4).items_center().rounded(4).cursor_pointer().hover((s) => s.text_color(c.fg))
      .tooltip(id === "prs" ? "Open pull requests" : "Open issues").on_click((_e, cx) => cx.open_url(`https://github.com/${r.slug}/${path}`))
      .child(icon(name, 12, c.muted)).child(String(n));
    return v_flex().id(`side-group-${g.key}`).flex_none().pt(8)
      .on_hover((on, cx) => { this.hover = on ? g.key : this.hover === g.key ? null : this.hover; cx.notify(); })
      .child(h_flex().h(28).px(8).gap(10).items_center().text_size(11).line_height("14px").text_color(c.muted)
        .child(div().flex_1().min_w(0).truncate().font_semibold().child(g.name))
        .when(Boolean(over && g.add), (el) => el.child(iconButton(`side-add-${g.key}`, "plus", { size: 20, icon: 12, radius: 6, color: c.muted, tip: "New agent here",
          click: () => newMenu(g.add) })))
        .when(r?.prs != null, (el) => el.child(count("prs", "pr", r.prs, "pulls")).child(count("issues", "issue", r.issues, "issues")))
        .when(Boolean(g.tag), (el) => el.child(h_flex().id(`side-tag-${g.key}`).min_w(0).max_w(140).gap(5).items_center().tooltip(g.tag.tip)
          .child(icon(g.tag.icon, 13, c.muted)).child(div().min_w(0).truncate().child(g.tag.name)))))
      .child(v_flex().gap(2).children(g.rows.map((row) => this.row(row, c))));
  }

  row(r, c) {
    const on = r.focused && !usageOpen(), loud = on || r.state === "needs" || r.state === "done";
    return h_flex().id(`side-row-${r.pane}`).flex_none().px(8).py(7).gap(8).items_start().rounded(8).cursor_pointer()
      .when(on, (el) => el.bg(c.on)).hover((s) => s.bg(on ? c.on : c.hover))
      .on_click(() => {
        leaveUsage();
        if (!r.space.active) run("space.select", { id: r.space.id });
        run("pane.focus", { pane: r.pane });
      })
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        openOverlay({ mod: "over9k-menu", kind: "popup", width: 220, height: 300, props: { tab: "pane", target: { pane: r.pane, terminal: r.terminal } } });
      })
      .child(r.agent ? glyph(r.state) : icon("right", 16, c.dim))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().font_weight(loud ? 600 : 500).child(r.title))
        .child(div().truncate().text_size(11).line_height("14px").text_color(r.state === "needs" ? c.needsText : on ? c.text2 : c.muted).child(r.sub)))
      .when(r.info?.context > 0, (el) => el.child(h_flex().id(`side-ctx-${r.pane}`).flex_none().gap(5).items_center().text_size(11).text_color(c.muted).tooltip("Context used")
        .child(ctxRing(r.info.context)).child(`${r.info.context}%`)));
  }

  // Under the groups: the home folder when nothing works in it, and the repositories with nothing open.
  rest(c, pref, show, list) {
    if ((show !== "all" && show !== "local") || pref.mode !== "spaces") return [];
    const out = [], home = homeDir();
    if (!list.some((r) => same(r.dir, home))) out.push(h_flex().id("side-home").h(30).mt(12).px(8).gap(8).flex_none().items_center().rounded(8).cursor_pointer().text_color(c.text2).font_medium()
      .hover((s) => s.bg(c.hover)).tooltip("Start something in your home folder").on_click(() => newMenu({ folder: home, name: "Home" }))
      .child(icon("home", 16, c.dim)).child("Home"));
    const parked = (shared("graphite.projects") ?? []).filter((d) => !list.some((r) => same(r.dir, d)));
    if (!parked.length) return out;
    out.push(h_flex().id("side-parked").h(28).mt(8).px(8).gap(6).flex_none().items_center().rounded(8).cursor_pointer().text_size(11).font_semibold().text_color(c.muted)
      .hover((s) => s.bg(c.hover)).on_click(() => save({ parked: !pref.parked }))
      .child(icon(pref.parked ? "down" : "right", 12, c.muted)).child("Parked"));
    if (pref.parked) out.push(...parked.map((d, i) => {
      const name = hidden() ? `Project ${letter(i)}` : d.split("/").pop();
      return h_flex().id(`side-parked-${d}`).h(28).pl(26).pr(8).flex_none().items_center().rounded(8).cursor_pointer().text_color(c.text2)
        .hover((s) => s.bg(c.hover)).on_click(() => newMenu({ folder: d, name })).child(div().min_w(0).truncate().child(name));
    }));
    return out;
  }

  foot(c) {
    const w = shared("graphite.week"), on = usageOpen(), chats = chatsRow(shared("graphite.chats"));
    const color = !w || (w.at && Date.now() - w.at > STALE) ? c.muted : w.runsOutAt || w.level === "out" ? c.red : c.fg;
    const line = (id) => h_flex().id(id).h(32).px(8).gap(8).items_center().rounded(8).font_medium().cursor_pointer();
    return v_flex().flex_none().p(7).gap(2).border_t(1).border_color(c.line).on_mouse_down("left", stop)
      .child(line("side-week").when(on, (el) => el.bg(c.selected)).hover((s) => s.bg(on ? c.selected : c.hover))
        .on_click(() => (on ? run("graphite-data.agents") : this.openWeek()))
        .child(icon("gauge", 16, c.fg)).child(div().flex_1().child("Claude week"))
        .child(meter(w?.pct ?? 0, w?.even ?? null, 72, 4, color))
        .child(div().text_size(11).text_color(c.text2).child(w ? `${w.pct}%` : "–")))
      .child(line("side-chats").hover((s) => s.bg(c.hover)).tooltip(chats.tip).on_click(() => { if (!chats.busy) run("graphite-data.resume"); })
        .child(chats.busy ? icon(chats.icon, 16, c.fg).spin(1000) : icon(chats.icon, 16, c.fg)).child(div().flex_1().min_w(0).truncate().child(chats.label))
        .child(div().text_size(11).font_normal().text_color(c.text2).child(chats.value)))
      .child(h_flex().gap(2)
        .child(line("side-settings").flex_1().min_w(0).hover((s) => s.bg(c.hover)).on_click(() => run("app.settings"))
          .child(icon("gear", 16, c.fg)).child(div().flex_1().child("Settings")).child(div().text_size(11).font_normal().text_color(c.muted).child("Ctrl ,")))
        .child(iconButton("side-help", "help", { size: 32, color: c.text2, tip: "Over9k help and options",
          click: () => openOverlay({ mod: "over9k-options", kind: "dialog", width: 740, height: 600 }) })));
  }

  weekCard() {
    const c = pal(), w = shared("graphite.week");
    const day = (ms) => `${DAYS[new Date(ms).getDay()]} ${clock(ms)}`;
    const words = !w && shared("graphite.nolimits") ? "No reading yet. It needs a small set-up: see this layout's README."
      : !w ? "No reading yet. Claude reports the limit while it works."
      : w.at && Date.now() - w.at > STALE ? `Last read ${span(Date.now() - w.at)} ago. It resets ${day(w.resets)}.`
      : w.level === "out" ? `The week is used up. It resets ${day(w.resets)}.`
      : w.runsOutAt ? `${Math.round(w.even)}% of the week has passed. At this pace it runs out ${day(w.runsOutAt)}.`
      : `${Math.round(w.even)}% of the week has passed. At this pace you reach ${w.projected ?? w.pct}%.`;
    const low = w && (w.runsOutAt || w.level === "out");
    const button = (id) => h_flex().id(id).h(30).items_center().justify_center().rounded(7).bg(c.button).cursor_pointer().hover((s) => s.bg("#ffffff2b"));
    return v_flex().w(272).p(16).gap(12).rounded(14).bg(c.popover).border_1().border_color(c.button).shadow_lg().text_color(c.fg).text_size(13).line_height("16px")
      .child(h_flex().items_end().justify_between().child(div().font_semibold().child("Claude week")).child(div().text_size(17).line_height("22px").font_semibold().child(w ? `${w.pct}%` : "–")))
      .child(meter(w?.pct ?? 0, w?.even ?? null, 238, 6, low ? c.red : c.fg, "#ffffff1f"))
      .child(div().text_size(12).text_color(c.muted).child(words))
      .child(h_flex().gap(8)
        .child(button("week-all").flex_1().text_size(12).font_medium()
          .on_click(() => { closeOverlay(this.overlay); run("layout.select", { stack: "pages", child: "usage-page" }); }).child("Show all usage"))
        .child(button("week-read").w(34).flex_none().tooltip("Read limits now").on_click(() => run("graphite-data.limits")).child(icon("refresh", 14, c.fg))));
  }

  computers() {
    const c = pal(), names = others(), agents = rows(Date.now()).filter((r) => r.agent);
    const list = machineRows(agents, machineFacts(), resolve(prefs().show, names), Date.now());
    const line = (id) => h_flex().id(id).flex_none().px(10).gap(10).items_center().rounded(8).cursor_pointer().hover((s) => s.bg(c.hover));
    // Alone, "This computer" is no choice: kept, it would hide the first machine added later.
    const show = (id) => { if (names.length) save({ show: id }); };
    const pick = (el, fn) => el.on_click(() => { closeOverlay(this.overlay); fn(); });
    return v_flex().w(MENU.width).max_h(props()?.height ?? 500).p(5).rounded(14).bg(c.popover).border_1().border_color(c.button).shadow_lg().text_color(c.fg).text_size(13).line_height("16px")
      .child(v_flex().id("computers-list").min_h(0).overflow_y_scroll().children(list.map((m) => pick(line(`computer-${m.id}`), () => show(m.id)).min_h(MENU.row).py(6)
        .child(icon(m.icon, 16, m.off ? c.dim : "#c9c9cf"))
        .child(v_flex().flex_1().min_w(0).gap(2).child(div().truncate().font_medium().child(m.name))
          .child(div().truncate().text_size(11).line_height("14px").text_color(m.needs ? c.needsText : c.muted).child(m.sub)))
        .child(m.on ? icon("check", 16, c.fg) : div().size(16).flex_none()))))
      .child(div().h(1).mx(10).my(6).flex_none().bg(c.button))
      .child(pick(line("computers-add"), () => run("mod.open", { name: "graphite-machines" })).h(34).child(icon("plus", 16, c.icon)).child("Add machine…"))
      .child(pick(line("computers-manage"), () => run("app.settings", { section: "machines" })).h(34).child(icon("gear", 16, c.icon)).child("Manage machines"));
  }
}
