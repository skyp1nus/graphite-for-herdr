// "Search or run": agents, commands, places and past chats by name. Opened with
// run("mod.open", { name: "graphite-palette" }): a dialog without a frame over the whole window
// (Herdr dims it), so the card can sit where the design has it.
// The order is set when something is typed and stays while the list is open; only the states and
// times in it are live.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { exists, readdir, readFile } from "fs/promises";
import { agents, appHome, checking, closeOverlay, commands, exec, keys, openOverlay, props, run, shared, spaces } from "herdr";
import { agentState, glyph, hidden, icon, infoOf, pal, subline } from "./kit.js";
import { groupsBy } from "./match.js";
import { keyOf, keyTable } from "./catalog.js";
import { known, load, resume } from "./chats.js";
import { agentRows, chatRows, mainCommands, moreCommands, placeRows, usageOpen } from "./rows.js";

const WIDTH = 640, TOP = 112, EDGE = 16;
const HEAD_H = 34, ROW_H = 36, END_H = 7;
// As high as the design's list: 3 agents and 12 commands with their titles. More rows scroll.
const LIST_H = 2 * HEAD_H + 15 * ROW_H + END_H;
const RECENT = "recent";
const stop = (_e, cx) => cx.stop_propagation();
const leaveUsage = () => { if (usageOpen()) run("layout.select", { stack: "pages", child: "agents-page" }); };
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// The `palette` entries of every mod.json; one that opens a mod that is not there is left out.
async function modEntries() {
  const dir = `${appHome()}/mods`, found = [];
  const names = (await readdir(dir).catch(() => [])).filter((n) => !n.startsWith(".")).sort();
  for (const mod of names) {
    try {
      const list = JSON.parse(await readFile(`${dir}/${mod}/mod.json`, "utf8")).palette;
      for (const p of Array.isArray(list) ? list : []) {
        if (p?.command === "mod.open" && !(names.includes(p.args?.name) && await exists(`${dir}/${p.args.name}/main.js`))) continue;
        if (p) found.push({ ...p, mod });
      }
    } catch {}
  }
  return found;
}

export default class Palette extends View {
  init(_props, cx) {
    this.query = "";
    this.mods = [];
    this.chats = null;
    this.list = null; // titles { head } and rows, as shown
    this.at = null; // the picked row's id
    this.pointer = null;
    this.recent = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search agents or run a command" });
    this.input.on("change", (_e, cx) => this.typed(cx));
    this.input.on("submit", () => this.go(this.picked()));
    this.input.focus();
    if (checking()) return;
    // The app may still be giving the keyboard to what was under the dialog, as in Herdr's own palette.
    cx.timer.after(600, () => { if (!this.gone) this.input.focus(); });
    cx.spawn(async (cx) => {
      this.mods = await modEntries();
      if (this.query) { this.build(); cx.notify(); }
    });
  }

  typed(cx) {
    const query = this.input.value().trim();
    if (query === this.query) return;
    this.query = query;
    this.at = null;
    this.build();
    this.scroll.scroll_to_item(0);
    if (query && !this.reading) {
      this.reading = "now";
      this.chats = known();
      cx.spawn(async (cx) => {
        this.chats = await load(exec, `${appHome()}/mods/graphite-palette/chats.py`).catch(() => null) ?? this.chats;
        this.reading = "done";
        if (this.query) this.build();
        cx.notify();
      });
    }
    cx.notify();
  }

  build() {
    const main = mainCommands(), all = agentRows();
    this.hid = hidden();
    this.keys = keyTable(keys(), shared("layout"), commands());
    const groups = !this.query ? [{ name: "Agents", rows: all.slice(0, 3) }, { name: "Commands", rows: main }] : groupsBy(this.query, [
      { name: "Agents", items: all },
      { name: "Commands", items: [...main, ...moreCommands(main, this.mods, this.recent)], most: 40 },
      { name: "Go to", items: placeRows(), most: 20, under: "Agents" },
      { name: "Past chats", items: chatRows(this.chats), most: 15, last: true },
    ]).map((g) => ({ name: g.name, rows: g.rows.map((r) => ({ ...r.item, byPlace: r.tier < 3 && r.tier > 0 })) }));
    this.list = groups.filter((g) => g.rows.length).flatMap((g) => [{ head: g.name }, ...g.rows]);
    if (!this.list.some((r) => r.id && r.id === this.at)) this.at = this.list.find((r) => r.id)?.id ?? null;
  }

  picked() { return this.list?.find((r) => r.id && r.id === this.at); }
  close() { this.gone = true; closeOverlay(props()?.overlay); }

  // One step goes round; a page stops at the ends.
  move(step, cx) {
    const at = this.list.flatMap((r, i) => (r.id ? [i] : [])), was = at.findIndex((i) => this.list[i].id === this.at);
    if (!at.length) return;
    const next = Math.abs(step) === 1 ? (was + step + at.length) % at.length : Math.max(0, Math.min(at.length - 1, was + step));
    const i = at[next];
    this.at = this.list[i].id;
    // Upwards its group's title comes along; at the end, the space under the last row.
    this.scroll.scroll_to_item(next < was && this.list[i - 1]?.head ? i - 1 : i === this.list.length - 1 ? i + 1 : i);
    cx.notify();
  }

  key(e, cx) {
    const m = e.modifiers;
    if (m.control || m.alt || m.platform) return;
    const page = Math.max(1, Math.floor((this.scroll.viewport_size().height || LIST_H) / ROW_H) - 1);
    if (e.key === "escape") this.close();
    else if (e.key === "enter") this.go(this.picked());
    else if (e.key === "down") this.move(1, cx);
    else if (e.key === "up") this.move(-1, cx);
    else if (e.key === "pagedown") this.move(page, cx);
    else if (e.key === "pageup") this.move(-page, cx);
    else return;
    cx.stop_propagation();
  }

  go(r) {
    if (!r || this.gone) return;
    this.close();
    if (r.kind === "agent") {
      const a = agents().find((x) => x.address === r.address) ?? r.a, space = spaces().find((s) => s.id === a.space);
      leaveUsage();
      if (space && !space.active) run("space.select", { id: space.id });
      return void run("pane.focus", a.pane ? { pane: a.pane } : { terminal: a.address });
    }
    if (r.kind !== "command") {
      leaveUsage();
      for (const [name, args] of r.chat ? resume(r.chat, spaces()) : r.run) run(name, args);
      return;
    }
    this.recent = [r.id, ...this.recent.filter((x) => x !== r.id)].slice(0, 20);
    localStorage.setItem(RECENT, JSON.stringify(this.recent));
    if (r.act === "new-agent") openOverlay({ mod: "over9k-new-menu", kind: "popup", width: 340, height: 640, at: "top", offset: TOP });
    else if (r.act === "options") openOverlay({ mod: "over9k-options", kind: "dialog", width: 740, height: 600 });
    else if (r.name === "mod.clone") openOverlay({ mod: "prompt", kind: "dialog", width: 380, props: { title: "Duplicate mod", hint: "Mod to copy; creates <name>-copy", command: { name: "mod.clone", args: {} } } });
    else {
      if (/^(tab|pane|space|terminal|agent)\./.test(r.name)) leaveUsage();
      run(r.name, r.name === "layout.clone" ? { name: shared("layout") ?? "main" } : r.args);
    }
  }

  row(r, c, live, now) {
    const on = r.id === this.at, a = r.kind === "agent" ? live.get(r.address) ?? r.a : null;
    const info = a && infoOf(a.address), said = a && subline(a, this.hid ? { ...info, ask: null } : info, now);
    const where = a ? [r.machine, r.byPlace && r.place !== r.machine && r.place].filter(Boolean) : [];
    const hint = a ? (where.length ? [...where, lower(said)].join(", ") : said) : r.kind === "command" ? keyOf(r, this.keys) || r.note || (r.pri ? "" : r.hint) : r.hint;
    return h_flex().id(`row-${r.id}`).h(ROW_H).flex_none().px(10).gap(10).items_center().rounded(10).cursor_pointer()
      .when(on, (el) => el.bg(c.on)).hover((s) => s.bg(on ? c.on : c.hover))
      // Only a pointer that moves picks: rows also come under one that rests, when the list scrolls.
      .on_mouse_move((e, cx) => {
        const at = `${e.position.x},${e.position.y}`, moved = this.pointer !== null && this.pointer !== at;
        this.pointer = at;
        if (moved && this.at !== r.id) { this.at = r.id; cx.notify(); }
      })
      .on_click(() => this.go(r))
      .child(a ? glyph(agentState(a)) : r.icon === "command" ? svg("mods/graphite-palette/command.svg").size(16).flex_none().text_color(c.icon) : icon(r.icon, 16, c.icon))
      .child(div().flex_1().min_w(0).truncate().child(r.title))
      .when(Boolean(hint), (el) => el.child(div().flex_none().max_w(280).truncate().text_size(11).line_height("14px").text_color(c.muted).child(hint)));
  }

  render() {
    const c = pal(), live = new Map(agents().map((a) => [a.address, a])), now = Date.now();
    if (!this.list || this.hid !== hidden() || this.list.some((r) => r.address && !live.has(r.address))) this.build();
    const height = this.list.reduce((h, r) => h + (r.head ? HEAD_H : ROW_H), END_H);
    const card = v_flex().id("palette-card").w_full().max_w(WIDTH).min_h(0).overflow_hidden().rounded(18).bg(c.popover).border_1().border_color(c.button).shadow_2xl()
      .text_size(13).line_height("16px").text_color(c.fg)
      // A press on the card keeps the keyboard in the field and does not reach the backdrop.
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.input.focus(); })
      .on_mouse_down("right", stop)
      .child(h_flex().h(56).flex_none().px(17).gap(12).items_center().border_b(1).border_color(c.line)
        .child(icon("search", 20, c.muted))
        .child(Input.new(this.input).flex_1().min_w(0).h(40).text_size(17).line_height("22px").text_color(c.fg)))
      .child(this.list.length
        ? v_flex().id("palette-list").min_h(0).h(Math.min(height, LIST_H)).px(7).overflow_y_scrollbar().track_scroll(this.scroll)
          .children(this.list.map((r) => (r.head
            ? div().h(HEAD_H).flex_none().pt(14).px(10).text_size(11).line_height("14px").font_semibold().text_color(c.muted).child(r.head)
            : this.row(r, c, live, now))))
          .child(div().h(END_H).flex_none())
        : div().px(17).pt(20).pb(27).text_color(c.muted)
          .child(this.reading === "now" ? "Looking in past chats…" : "Nothing matches. Try an agent name or a command such as “split”."));
    return v_flex().id("graphite-palette").size_full().min_h(0).items_center().track_focus(this.handle)
      .pt(TOP).px(EDGE).pb(EDGE)
      .on_key_down((e, cx) => this.key(e, cx))
      .on_mouse_down("left", () => this.close())
      .on_mouse_down("right", () => this.close())
      .child(card);
  }
}
